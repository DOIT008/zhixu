// 知序 Tauri 版：从 Electron 主进程迁移的扩展能力
use crate::{app_data, build_tree, current_workspace, is_markdown, normalize, relative_string};
use base64::Engine as _;
use serde_json::{json, Map, Value};
use sha1::{Digest as _, Sha1};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

const API_HOST: &str = "https://api.github.com";

fn friendly_message(raw: &str, status: u16) -> String {
    if raw.to_ascii_lowercase().contains("rate limit") { return "GitHub API 请求频率超限，请稍后再试。".into(); }
    if raw.to_ascii_lowercase().contains("bad credentials") { return "Token 无效或已过期，请在设置里重新填写。".into(); }
    if raw.to_ascii_lowercase().contains("not accessible by personal access token") {
        return "Token 没有该仓库的写入权限，请检查 Token 的 repo 授权或细粒度权限。".into();
    }
    if status == 409 || raw.to_ascii_lowercase().contains("conflict") {
        return "线上文件已被别人改动，提交冲突（409）。请重新扫描变更、查看线上内容后再发布。".into();
    }
    if status == 403 { return format!("GitHub 拒绝了该操作（HTTP 403）：{}", raw); }
    if status == 404 || raw.to_ascii_lowercase().contains("not found") {
        return "找不到仓库或分支（404），请检查 Owner、仓库名和分支是否正确。".into();
    }
    raw.to_string()
}

// GitHub API 请求；返回 (status, json)；非 2xx 返回 Err(友好消息)
fn gh_request(method: &str, api_path: &str, token: &str, body: Option<&Value>) -> Result<(u32, Value), String> {
    let url = format!("{}{}", API_HOST, api_path);
    // 关键：显式设置短超时。ureq 默认连接超时可达 20 秒，网络不通时会同步阻塞
    // 整个 IPC 通道，表现为界面卡死。这里限制为连接 3 秒 / 读取 6 秒。
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(3))
        .timeout_read(std::time::Duration::from_secs(6))
        .build();
    let mut req = agent.request(method, &url)
        .set("Accept", "application/vnd.github+json")
        .set("User-Agent", "zhixu-desktop/1.1.0")
        .set("X-GitHub-Api-Version", "2022-11-28")
        .set("Authorization", &format!("Bearer {}", token));
    let payload = body.map(|b| serde_json::to_string(b).unwrap_or_default());
    if payload.is_some() { req = req.set("Content-Type", "application/json"); }

    let (status, text) = match req.send_string(payload.as_deref().unwrap_or("")) {
        Ok(resp) => (resp.status(), resp.into_string().unwrap_or_default()),
        Err(ureq::Error::Status(code, resp)) => {
            let text = resp.into_string().unwrap_or_default();
            let msg = serde_json::from_str::<Value>(&text).ok()
                .and_then(|v| v.get("message").and_then(Value::as_str).map(String::from))
                .unwrap_or_else(|| format!("GitHub API 返回 HTTP {}", code));
            return Err(friendly_message(&msg, code));
        }
        Err(e) => return Err(format!("连接 GitHub 失败：{}", e)),
    };
    let data = if text.is_empty() { Value::Null } else {
        serde_json::from_str(&text).unwrap_or(Value::String(text))
    };
    Ok((status as u32, data))
}

fn gh_config(cfg: &Value) -> Result<Value, String> {
    let ws = current_workspace(cfg).unwrap_or_default();
    let by_ws = cfg.get("githubByWorkspace").and_then(Value::as_object);
    // 优先取当前文件夹（工作区）专属的仓库配置。
    if let Some(gh) = by_ws.and_then(|m| m.get(&ws)) {
        return Ok(gh.clone());
    }
    // 只有当没有任何按文件夹配置时才回退到全局 github（兼容老版本单仓库配置）。
    // 若已有按文件夹配置、但当前文件夹没有对应键，绝不能回退——否则会把当前文件夹
    // 的发布指向别的文件夹的仓库，把那个仓库的文件全误报成"删除"。
    let has_per_workspace = by_ws.map(|m| !m.is_empty()).unwrap_or(false);
    if !has_per_workspace {
        if let Some(gh) = cfg.get("github") {
            return Ok(gh.clone());
        }
    }
    Err("当前文件夹尚未配置 GitHub 仓库，请在设置里为这个文件夹单独配置。".into())
}

fn gh_field<'a>(gh: &'a Value, key: &str) -> &'a str {
    gh.get(key).and_then(Value::as_str).unwrap_or("")
}

fn validate_gh(gh: &Value) -> Result<(), String> {
    if gh_field(gh, "owner").is_empty() || gh_field(gh, "repo").is_empty() {
        return Err("请填写 GitHub 仓库 Owner 和 Repository Name。".into());
    }
    if gh_field(gh, "token").is_empty() { return Err("请填写 GitHub Access Token。".into()); }
    if gh_field(gh, "branch").is_empty() { return Err("请填写目标分支。".into()); }
    Ok(())
}

fn encode_path(repo_path: &str) -> String {
    repo_path.split('/').filter(|s| !s.is_empty())
        .map(|s| {
            let mut out = String::new();
            for b in s.bytes() {
                if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { out.push(b as char); }
                else { out.push_str(&format!("%{:02X}", b)); }
            }
            out
        }).collect::<Vec<_>>().join("/")
}

fn normalize_prefix(p: &str) -> String {
    p.trim().trim_matches('/').to_string()
}

fn git_blob_sha(content: &[u8]) -> String {
    let mut h = Sha1::new();
    h.update(format!("blob {}\0", content.len()).as_bytes());
    h.update(content);
    format!("{:x}", h.finalize())
}

fn repo_paths(workspace: &Path, file: &Path, prefix: &str) -> (String, String) {
    let relative = relative_string(file, workspace);
    let repo_path = if prefix.is_empty() { relative.clone() } else { format!("{}/{}", prefix, relative) };
    (relative, repo_path)
}

fn is_asset(p: &str) -> bool {
    let l = p.to_ascii_lowercase();
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif", ".ico", ".svg"].iter().any(|e| l.ends_with(e))
}

// 编辑器扩展语法 → VitePress 兼容 HTML（对齐 vitepress.js）
fn to_vitepress(source: &str) -> (String, bool) {
    let lines: Vec<&str> = source.split('\n').collect();
    let mut fm_end: i64 = -1;
    if lines.first().map(|l| l.trim() == "---").unwrap_or(false) {
        for (i, line) in lines.iter().enumerate().take(80).skip(1) {
            let t = line.trim();
            if t == "---" || t == "..." { fm_end = i as i64; break; }
        }
    }
    let mut fence: Option<char> = None;
    let mut math_block = false;
    let mut changed = false;
    let mut out = Vec::new();
    for (i, line) in lines.iter().enumerate() {
        if fm_end >= 0 && (i as i64) <= fm_end { out.push((*line).to_string()); continue; }
        if math_block {
            if line.trim() == "$$" { math_block = false; }
            out.push((*line).to_string()); continue;
        }
        if line.trim() == "$$" { math_block = true; out.push((*line).to_string()); continue; }
        if line.trim().starts_with("$$") && line.trim().ends_with("$$") { out.push((*line).to_string()); continue; }
        let trimmed = line.trim_start();
        if let Some(f) = fence {
            if trimmed.starts_with(f) { fence = None; }
            out.push((*line).to_string()); continue;
        }
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fence = trimmed.chars().next(); out.push((*line).to_string()); continue;
        }
        let converted = convert_inline(line);
        if converted != *line { changed = true; }
        out.push(converted);
    }
    (out.join("\n"), changed)
}

fn escape_html(s: &str) -> String { s.replace('<', "&lt;").replace('>', "&gt;") }

fn convert_inline(line: &str) -> String {
    // 简化实现：保留核心扩展语法转换（颜色/高亮/上下标），跳过极复杂的组合
    let mut out = line.to_string();
    // {color:#xxx|text}
    out = replace_token(&out, "{color:", '|', '}', |color, text| format!("<span style=\"color:{}\">{}</span>", color, escape_html(text)));
    out = replace_token(&out, "{bg:", '|', '}', |color, text| format!("<mark style=\"background-color:{}\">{}</mark>", color, escape_html(text)));
    out = replace_token(&out, "{align:", '|', '}', |align, text| format!("<div style=\"text-align:{}\">{}</div>", align, escape_html(text)));
    // 上标 ^text^
    out = replace_pair(&out, '^', '^', |t| format!("<sup>{}</sup>", escape_html(t)));
    out
}

fn replace_token<F: Fn(&str, &str) -> String>(s: &str, prefix: &str, sep: char, end: char, f: F) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(start) = rest.find(prefix) {
        out.push_str(&rest[..start]);
        let after = &rest[start + prefix.len()..];
        if let Some(mid) = after.find(sep) {
            let key = &after[..mid];
            let tail = &after[mid + sep.len_utf8()..];
            if let Some(e) = tail.find(end) {
                let text = &tail[..e];
                if !text.contains('\n') && !key.is_empty() {
                    out.push_str(&f(key, text));
                    rest = &tail[e + end.len_utf8()..];
                    continue;
                }
            }
        }
        out.push_str(prefix);
        rest = after;
    }
    out.push_str(rest);
    out
}

fn replace_pair<F: Fn(&str) -> String>(s: &str, open: char, close: char, f: F) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == open {
            if let Some(rel) = chars[i + 1..].iter().position(|c| *c == close) {
                let end = i + 1 + rel;
                let inner: String = chars[i + 1..end].iter().collect();
                if !inner.is_empty() && !inner.contains('\n') {
                    out.push_str(&f(&inner));
                    i = end + 1;
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

// 检查链接：扫描工作区 md 文件里的本地链接/图片引用
pub fn check_links(cfg: &Value) -> Result<Value, String> {
    let ws = current_workspace(cfg).ok_or_else(|| "请先选择工作区文件夹。".to_string())?;
    let root = normalize(&ws);
    let excluded = crate::read_excluded(cfg);
    let mut counter = 0usize;
    let files = build_tree(&root, &root, 0, &excluded, &mut counter);
    let mut paths = Vec::new();
    collect_files(&files, &mut paths);
    let skip = |s: &str| {
        let l = s.to_ascii_lowercase();
        l.starts_with("http:") || l.starts_with("https:") || l.starts_with("mailto:")
            || l.starts_with("tel:") || l.starts_with("data:") || l.starts_with('#') || l.starts_with("//")
    };
    let mut issues = Vec::new();
    for file in &paths {
        let text = match fs::read_to_string(file) { Ok(t) => t, Err(_) => continue };
        let mut in_fence = false;
        for (idx, line) in text.lines().enumerate() {
            if line.trim_start().starts_with("```") { in_fence = !in_fence; continue; }
            if in_fence { continue; }
            for target in extract_links(line) {
                let raw = parse_link_target(&target);
                if raw.is_empty() || skip(&raw) { continue; }
                let clean = raw.split('#').next().unwrap_or("").split('?').next().unwrap_or("");
                if clean.is_empty() { continue; }
                let candidates = link_candidates(&root, file, clean);
                let exists = candidates.iter().any(|p| p.is_file());
                if !exists {
                    issues.push(json!({
                        "file": file.to_string_lossy(),
                        "relative": relative_string(file, &root),
                        "line": idx + 1,
                        "target": raw,
                        "image": line[line.find(&raw).unwrap_or(0)..].starts_with('!')
                    }));
                }
            }
        }
    }
    Ok(json!({ "issues": issues, "scanned": paths.len() }))
}

fn collect_files(nodes: &[Value], out: &mut Vec<PathBuf>) {
    for n in nodes {
        match n.get("type").and_then(Value::as_str) {
            Some("dir") => { if let Some(c) = n.get("children").and_then(Value::as_array) { collect_files(c, out); } }
            _ => { if let Some(p) = n.get("path").and_then(Value::as_str) { out.push(PathBuf::from(p)); } }
        }
    }
}

fn extract_links(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == ']' && i + 1 < chars.len() && chars[i + 1] == '(' {
            let mut j = i + 2;
            let mut buf = String::new();
            while j < chars.len() && chars[j] != ')' { buf.push(chars[j]); j += 1; }
            out.push(buf); i = j + 1;
        } else { i += 1; }
    }
    out
}

// 从 markdown 链接目标里提取真实路径。
// VitePress 允许目标含空格并用尖括号包裹，如 `](</01-基础入门/01 · 三件套>)`，
// 此时不能按空白切分（会把中文标题截断），要优先取 <...> 整体。
// 无尖括号时才按空白切分，去掉可选的 "标题"。
fn parse_link_target(raw: &str) -> String {
    let t = raw.trim();
    if t.starts_with('<') {
        if let Some(end) = t.find('>') {
            return t[1..end].trim().to_string();
        }
    }
    t.split_whitespace().next().unwrap_or("").to_string()
}

fn link_candidates(root: &Path, source: &Path, target: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(stripped) = target.strip_prefix('/') {
        for base in [root.to_path_buf(), root.join("public")] {
            let b = base.join(stripped);
            out.extend(base_candidates(&b));
        }
    } else {
        let base = source.parent().unwrap_or(root).join(target);
        out.extend(base_candidates(&base));
    }
    out
}

fn base_candidates(base: &Path) -> Vec<PathBuf> {
    vec![
        base.to_path_buf(),
        PathBuf::from(format!("{}.md", base.to_string_lossy())),
        PathBuf::from(format!("{}.html", base.to_string_lossy())),
        base.join("index.md"),
        base.join("README.md"),
    ]
}

pub fn list_templates() -> Value {
    let mut items: Vec<Value> = vec![
        builtin_template("meeting", "会议纪要", "背景、结论、待办三件事，适合项目例会。",
            "---\ntitle: 会议纪要\ndate: \n---\n\n# 会议纪要\n\n## 基本信息\n\n- 时间：\n- 参与人：\n- 主题：\n\n## 背景与目标\n\n\n## 讨论要点\n\n- \n\n## 结论\n\n- \n\n## 待办事项\n\n- [ ] 负责人 / 事项 / 截止时间\n"),
        builtin_template("weekly", "周报", "本周进展、问题、下周计划。",
            "---\ntitle: 周报\ndate: \n---\n\n# 周报\n\n## 本周完成\n\n- \n\n## 进行中\n\n- \n\n## 遇到的问题\n\n- \n\n## 下周计划\n\n- [ ] \n"),
        builtin_template("tech-design", "技术设计", "目标、方案、风险与验收标准。",
            "---\ntitle: 技术设计\ndate: \n---\n\n# 技术设计\n\n## 背景与问题\n\n\n## 目标\n\n- \n\n## 方案设计\n\n### 核心思路\n\n\n### 关键流程\n\n\n### 数据结构 / 接口\n\n```ts\n\n```\n\n## 备选方案\n\n- \n\n## 风险与限制\n\n- \n\n## 验收标准\n\n- [ ] \n"),
        builtin_template("reading", "读书笔记", "摘录、观点、行动清单。",
            "---\ntitle: 读书笔记\ndate: \n---\n\n# 读书笔记\n\n- 书名：\n- 作者：\n- 阅读时间：\n\n## 一句话概括\n\n\n## 关键摘录\n\n> \n\n## 我的理解\n\n\n## 可以立刻做的事\n\n- [ ] \n"),
    ];
    let dir = templates_dir();
    let _ = fs::create_dir_all(&dir);
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.to_ascii_lowercase().ends_with(".md") { continue; }
            if let Ok(content) = fs::read_to_string(entry.path()) {
                let first = content.lines().find(|l| l.trim_start().starts_with("# "))
                    .map(|l| l.trim_start().trim_start_matches("# ").trim().to_string()).unwrap_or_default();
                let display = if first.is_empty() { name.trim_end_matches(".md").to_string() } else { first };
                items.push(json!({ "id": format!("custom:{}", name), "name": display,
                    "description": format!("自定义模板 · {}", name), "content": content, "builtin": false }));
            }
        }
    }
    json!(items)
}

fn builtin_template(id: &str, name: &str, desc: &str, content: &str) -> Value {
    json!({ "id": id, "name": name, "description": desc, "content": content, "builtin": true })
}

fn templates_dir() -> PathBuf { app_data().join("templates") }

pub fn open_template_folder() -> Value { let _ = fs::create_dir_all(templates_dir()); json!(templates_dir().to_string_lossy()) }

// 更新检查
pub fn check_update(cfg: &Value) -> Value {
    let current = "1.1.0";
    let update = cfg.get("update").cloned().unwrap_or(json!({}));
    let repo_raw = update.get("repo").and_then(Value::as_str).unwrap_or("").trim();
    let repo = repo_raw.trim_start_matches("https://github.com/").trim_end_matches(".git").trim_end_matches('/');
    if repo.is_empty() { return json!({ "configured": false, "current": current, "latest": "", "hasUpdate": false, "url": "", "notes": "" }); }
    match gh_request("GET", &format!("/repos/{}/releases/latest", encode_path(repo)), "", None) {
        Ok((_, data)) => {
            let latest = data.get("tag_name").and_then(Value::as_str).unwrap_or("");
            let latest_num = latest.trim_start_matches('v');
            json!({ "configured": true, "current": current, "latest": latest,
                "hasUpdate": compare_ver(latest_num, current) > 0,
                "url": data.get("html_url").and_then(Value::as_str).unwrap_or(""),
                "notes": data.get("body").and_then(Value::as_str).unwrap_or("").chars().take(1200).collect::<String>(),
                "publishedAt": data.get("published_at").cloned().unwrap_or(Value::Null) })
        }
        Err(e) => json!({ "configured": true, "current": current, "latest": "", "hasUpdate": false,
            "url": format!("https://github.com/{}/releases", repo), "notes": format!("检查失败：{}", e) })
    }
}

fn compare_ver(a: &str, b: &str) -> i32 {
    let pa: Vec<u64> = a.split(|c| c == '.' || c == '-').map(|s| s.parse().unwrap_or(0)).collect();
    let pb: Vec<u64> = b.split(|c| c == '.' || c == '-').map(|s| s.parse().unwrap_or(0)).collect();
    for i in 0..pa.len().max(pb.len()) {
        let x = *pa.get(i).unwrap_or(&0); let y = *pb.get(i).unwrap_or(&0);
        if x != y { return if x > y { 1 } else { -1 }; }
    }
    0
}

// 发布前体检：复用链接检查 + 基础统计
pub fn check_publish(cfg: &Value) -> Value {
    let mut checks = Vec::new();
    let links = check_links(cfg).unwrap_or(json!({ "issues": [], "scanned": 0 }));
    let issue_count = links.get("issues").and_then(Value::as_array).map(|a| a.len()).unwrap_or(0);
    checks.push(json!({ "label": "内部链接与图片引用", "ok": issue_count == 0,
        "detail": format!("扫描 {} 个文档，发现 {} 处失效引用", links.get("scanned").and_then(Value::as_u64).unwrap_or(0), issue_count) }));
    let gh = gh_config(cfg);
    match gh {
        Ok(ref g) => {
            let ok = !gh_field(g, "owner").is_empty() && !gh_field(g, "repo").is_empty() && !gh_field(g, "token").is_empty();
            checks.push(json!({ "label": "GitHub 发布配置", "ok": ok,
                "detail": if ok { format!("{}/{}@{}", gh_field(g, "owner"), gh_field(g, "repo"), gh_field(g, "branch")) } else { "缺少 Owner / 仓库名 / Token".into() } }));
        }
        Err(_) => checks.push(json!({ "label": "GitHub 发布配置", "ok": false, "detail": "尚未配置" })),
    }
    let ok = checks.iter().all(|c| c.get("ok").and_then(Value::as_bool).unwrap_or(false));
    json!({ "ok": ok, "checks": checks })
}

// GitHub 权限自检
pub fn check_github_access(gh_arg: &Value) -> Result<Value, String> {
    let gh = gh_arg.get("github").unwrap_or(gh_arg);
    if gh_field(gh, "owner").is_empty() || gh_field(gh, "repo").is_empty() {
        return Err("请先填写 GitHub 仓库 Owner 和 Repository Name。".into());
    }
    if gh_field(gh, "token").is_empty() { return Err("请先填写 GitHub Access Token。".into()); }
    let token = gh_field(gh, "token");
    let owner = gh_field(gh, "owner"); let repo = gh_field(gh, "repo");
    let branch = if gh_field(gh, "branch").is_empty() { "main" } else { gh_field(gh, "branch") };
    let mut checks = Vec::new();
    let (_, me) = gh_request("GET", "/user", token, None)?;
    let login = me.get("login").and_then(Value::as_str).unwrap_or("");
    checks.push(json!({ "label": "Token 有效性", "ok": true, "detail": format!("已登录为 {}", login) }));
    let (_, repo_data) = gh_request("GET", &format!("/repos/{}/{}", encode_path(owner), encode_path(repo)), token, None)?;
    let perms = repo_data.get("permissions").cloned().unwrap_or(json!({}));
    let can_push = perms.get("push").and_then(Value::as_bool).unwrap_or(false);
    checks.push(json!({ "label": "仓库访问权限", "ok": true, "detail": repo_data.get("full_name").and_then(Value::as_str).unwrap_or("").to_string() }));
    checks.push(json!({ "label": "写入权限", "ok": can_push, "detail": if can_push { "具备推送权限" } else { "Token 可能只有读取权限" } }));
    let (_, _) = gh_request("GET", &format!("/repos/{}/{}/branches/{}", encode_path(owner), encode_path(repo), encode_path(branch)), token, None)?;
    checks.push(json!({ "label": "目标分支", "ok": true, "detail": branch.to_string() }));
    let ok = checks.iter().all(|c| c.get("ok").and_then(Value::as_bool).unwrap_or(false));
    Ok(json!({ "ok": ok, "checks": checks }))
}

// ============================================================
// GitHub 发布链路
// ============================================================

fn b64_encode(bytes: &[u8]) -> String { base64::engine::general_purpose::STANDARD.encode(bytes) }
fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    base64::engine::general_purpose::STANDARD.decode(s.replace(|c: char| c.is_whitespace(), "").as_bytes())
        .map_err(|e| format!("base64 解码失败：{}", e))
}

fn convert_for_publish(content: &str, gh: &Value, repo_path: &str) -> (String, bool) {
    if gh.get("convertSyntax").and_then(Value::as_bool) == Some(false) || !is_markdown(repo_path) {
        return (content.to_string(), false);
    }
    to_vitepress(content)
}

fn read_remote_blob(gh: &Value, sha: &str) -> Result<Vec<u8>, String> {
    let token = gh_field(gh, "token");
    let (_, data) = gh_request("GET", &format!("/repos/{}/{}/git/blobs/{}",
        encode_path(gh_field(gh, "owner")), encode_path(gh_field(gh, "repo")), sha), token, None)?;
    let content = data.get("content").and_then(Value::as_str).unwrap_or("");
    let encoding = data.get("encoding").and_then(Value::as_str).unwrap_or("");
    if encoding == "base64" { b64_decode(content) } else { Ok(content.as_bytes().to_vec()) }
}

// LCS 行级 diff，带上下文
fn build_line_diff(old_text: &str, new_text: &str, context: usize) -> Value {
    let a: Vec<&str> = old_text.split('\n').collect();
    let b: Vec<&str> = new_text.split('\n').collect();
    let n = a.len(); let m = b.len();
    if n * m > 1_400_000 {
        return json!({ "lines": [
            json!({ "type": "del", "text": format!("原文 {} 行（内容过大，省略逐行对比）", n) }),
            json!({ "type": "add", "text": format!("新文 {} 行", m) })
        ], "additions": m, "deletions": n, "truncated": true });
    }
    let mut dp = vec![vec![0usize; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if a[i] == b[j] { dp[i+1][j+1] + 1 } else { dp[i+1][j].max(dp[i][j+1]) };
        }
    }
    enum Op { Del, Add, Same }
    let mut ops: Vec<(Op, String)> = Vec::new();
    let (mut i, mut j) = (0usize, 0usize);
    while i < n && j < m {
        if a[i] == b[j] { ops.push((Op::Same, a[i].to_string())); i += 1; j += 1; }
        else if dp[i+1][j] >= dp[i][j+1] { ops.push((Op::Del, a[i].to_string())); i += 1; }
        else { ops.push((Op::Add, b[j].to_string())); j += 1; }
    }
    while i < n { ops.push((Op::Del, a[i].to_string())); i += 1; }
    while j < m { ops.push((Op::Add, b[j].to_string())); j += 1; }

    let additions = ops.iter().filter(|(o, _)| matches!(o, Op::Add)).count();
    let deletions = ops.iter().filter(|(o, _)| matches!(o, Op::Del)).count();
    let keep: Vec<bool> = ops.iter().map(|(o, _)| !matches!(o, Op::Same)).collect();
    for k in 0..keep.len() {
        if keep[k] {
            let lo = k.saturating_sub(context); let hi = (k + context + 1).min(ops.len());
            for x in lo..hi { /* mark via side table below */ let _ = x; }
        }
    }
    let mut show = vec![false; ops.len()];
    for k in 0..ops.len() {
        if !keep[k] {
            let lo = k.saturating_sub(context); let hi = (k + context + 1).min(ops.len());
            for x in lo..hi { show[x] = true; }
        }
    }
    let mut lines = Vec::new();
    let mut last_shown = false;
    for (k, (op, text)) in ops.iter().enumerate() {
        if show[k] {
            let typ = match op { Op::Del => "del", Op::Add => "add", Op::Same => "same" };
            lines.push(json!({ "type": typ, "text": text }));
            last_shown = true;
        } else if last_shown {
            lines.push(json!({ "type": "gap", "text": "⋯" }));
            last_shown = false;
        }
    }
    json!({ "lines": lines, "additions": additions, "deletions": deletions, "truncated": false })
}

// 合并本地/远程文件清单，产出变更列表。
// 关键：遍历 local_md 时必须用不可变借用（&），不能 remove 消费——
// 后面判断"远程有、本地无"还依赖 local_md.contains_key，消费掉会把所有远程 md 误报为删除。
fn merge_changes(
    local_md: &HashMap<String, Value>,
    local_extra: Vec<Value>,
    local_assets: Vec<Value>,
    remote_files: &HashMap<String, String>,
    prefix: &str,
) -> Vec<Value> {
    let mut changes: Vec<Value> = Vec::new();
    for (rp, item) in local_md {
        let mut item = item.clone();
        match remote_files.get(rp) {
            None => { item["status"] = json!("added"); changes.push(item); }
            Some(sha) if sha != item.get("localSha").and_then(Value::as_str).unwrap_or("") => {
                item["status"] = json!("modified"); item["remoteSha"] = json!(sha); changes.push(item);
            }
            _ => {}
        }
    }
    changes.extend(local_extra);
    changes.extend(local_assets);
    // 远程有、本地无 → 删除
    for (rp, sha) in remote_files {
        if !is_markdown(rp) || !rp.to_ascii_lowercase().ends_with(".md") { continue; }
        if prefix.is_empty() || rp == prefix || rp.starts_with(&format!("{}/", prefix)) {
            if local_md.contains_key(rp) { continue; }
            let relative = if !prefix.is_empty() && rp.starts_with(&format!("{}/", prefix)) { rp[prefix.len()+1..].to_string() } else { rp.clone() };
            changes.push(json!({
                "repoPath": rp, "relative": relative,
                "name": Path::new(rp).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "filePath": Value::Null, "status": "deleted", "localSha": Value::Null,
                "remoteSha": sha, "size": 0
            }));
        }
    }
    let rank = |s: &str| match s { "modified" => 0, "added" => 1, _ => 2 };
    changes.sort_by(|a, b| {
        let ra = rank(a.get("status").and_then(Value::as_str).unwrap_or(""));
        let rb = rank(b.get("status").and_then(Value::as_str).unwrap_or(""));
        ra.cmp(&rb).then_with(|| a.get("repoPath").and_then(Value::as_str).unwrap_or("").cmp(b.get("repoPath").and_then(Value::as_str).unwrap_or("")))
    });
    changes
}

// 发布前扫描变更
pub fn scan_changes(cfg: &Value, sync_sidebar: bool) -> Result<Value, String> {
    let gh = gh_config(cfg)?;
    validate_gh(&gh)?;
    let ws = current_workspace(cfg).ok_or_else(|| "当前没有工作区，无法扫描发布变更。".to_string())?;
    let root = normalize(&ws);
    let branch = if gh_field(&gh, "branch").is_empty() { "main" } else { gh_field(&gh, "branch") };
    let prefix = normalize_prefix(gh_field(&gh, "pathPrefix"));
    let token = gh_field(&gh, "token");
    let owner = encode_path(gh_field(&gh, "owner"));
    let repo = encode_path(gh_field(&gh, "repo"));

    // 远程树
    let tree_api = format!("/repos/{}/{}/git/trees/{}?recursive=1", owner, repo, encode_path(branch));
    let (_, tree_data) = match gh_request("GET", &tree_api, token, None) {
        Ok(r) => r,
        Err(e) if e.contains("404") => (200, json!({ "tree": [] })),
        Err(e) => return Err(format!("读取远程文件树失败：{}", e)),
    };
    let truncated = tree_data.get("truncated").and_then(Value::as_bool).unwrap_or(false);
    let mut remote_files: HashMap<String, String> = HashMap::new();
    if let Some(tree) = tree_data.get("tree").and_then(Value::as_array) {
        for item in tree {
            if item.get("type").and_then(Value::as_str) == Some("blob") {
                if let (Some(p), Some(s)) = (item.get("path").and_then(Value::as_str), item.get("sha").and_then(Value::as_str)) {
                    remote_files.insert(p.to_string(), s.to_string());
                }
            }
        }
    }

    // 本地文件
    let excluded = crate::read_excluded(cfg);
    let mut counter = 0usize;
    let tree = build_tree(&root, &root, 0, &excluded, &mut counter);
    let mut paths = Vec::new();
    collect_files(&tree, &mut paths);

    let mut local_md: HashMap<String, Value> = HashMap::new();
    let mut local_extra: Vec<Value> = Vec::new();
    let mut local_assets: Vec<Value> = Vec::new();
    for p in &paths {
        let rel = relative_string(p, &root);
        let (rel_path, repo_path) = repo_paths(&root, p, &prefix);
        if is_markdown(&rel) {
            let content = match fs::read_to_string(p) { Ok(c) => c, Err(_) => continue };
            let (converted, _) = convert_for_publish(&content, &gh, &repo_path);
            local_md.insert(repo_path.clone(), json!({
                "repoPath": repo_path, "relative": rel_path,
                "name": p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "filePath": p.to_string_lossy(), "status": "unchanged",
                "localSha": git_blob_sha(converted.as_bytes()), "remoteSha": Value::Null,
                "size": converted.len()
            }));
        } else if is_asset(&rel) {
            let bytes = match fs::read(p) { Ok(b) => b, Err(_) => continue };
            let sha = git_blob_sha(&bytes);
            if remote_files.get(&repo_path).map(|s| s == &sha).unwrap_or(false) { continue; }
            local_assets.push(json!({
                "repoPath": repo_path, "relative": rel_path,
                "name": p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "filePath": p.to_string_lossy(), "status": if remote_files.contains_key(&repo_path) { "modified" } else { "added" },
                "localSha": sha, "remoteSha": remote_files.get(&repo_path).map(|s| json!(s)).unwrap_or(Value::Null),
                "size": bytes.len(), "asset": true
            }));
        }
    }

    // VitePress sidebar 同步（可选）
    if sync_sidebar && !prefix.is_empty() {
        if let Ok(sidebar_path) = sync_vitepress_sidebar(&root, &paths, &prefix) {
            let (rel, rp) = repo_paths(&root, &sidebar_path, &prefix);
            if let Ok(bytes) = fs::read(&sidebar_path) {
                let sha = git_blob_sha(&bytes);
                if remote_files.get(&rp).map(|s| s != &sha).unwrap_or(true) {
                    local_extra.push(json!({
                        "repoPath": rp, "relative": rel,
                        "name": sidebar_path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                        "filePath": sidebar_path.to_string_lossy(),
                        "status": if remote_files.contains_key(&rp) { "modified" } else { "added" },
                        "localSha": sha, "remoteSha": remote_files.get(&rp).map(|s| json!(s)).unwrap_or(Value::Null),
                        "size": bytes.len()
                    }));
                }
            }
        }
    }

    let changes = merge_changes(&local_md, local_extra, local_assets, &remote_files, &prefix);
    // totalLocal 表示本地实际扫描到的文件数（供 UI 显示"共扫描 N 个本地"），
    // 不是变更条数——无变更时 changes 为 0，但本地文件显然不是 0。
    let total_local = paths.len();
    Ok(json!({ "branch": branch, "owner": gh_field(&gh, "owner"), "repo": gh_field(&gh, "repo"),
        "prefix": prefix, "changes": changes, "totalLocal": total_local,
        "totalRemote": remote_files.len(), "truncated": truncated }))
}

// 同步 VitePress sidebar（对齐 vitepress-sidebar.js 的核心：生成 .vitepress/sidebar.json）
fn sync_vitepress_sidebar(root: &Path, files: &[PathBuf], prefix: &str) -> Result<PathBuf, String> {
    let vp = root.join(".vitepress");
    fs::create_dir_all(&vp).map_err(|e| e.to_string())?;
    let mut groups: Map<String, Value> = Map::new();
    for p in files {
        let rel = relative_string(p, root);
        if !is_markdown(&rel) { continue; }
        let parts: Vec<&str> = rel.split('/').collect();
        let group = if parts.len() > 1 { parts[..parts.len()-1].join("/") } else { "/".to_string() };
        let title = Path::new(&rel).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let link = format!("/{}/{}", prefix.trim_end_matches('/'), rel.trim_end_matches(".md")).replace("//", "/");
        let entry = groups.entry(group).or_insert_with(|| json!([]));
        if let Some(arr) = entry.as_array_mut() {
            arr.push(json!({ "text": title, "link": link }));
        }
    }
    let sidebar_path = vp.join("sidebar.json");
    fs::write(&sidebar_path, serde_json::to_string_pretty(&json!(groups)).unwrap_or_default())
        .map_err(|e| e.to_string())?;
    Ok(sidebar_path)
}

pub fn get_publish_diff(cfg: &Value, change: &Value) -> Result<Value, String> {
    let gh = gh_config(cfg)?;
    validate_gh(&gh)?;
    let repo_path = change.get("repoPath").and_then(Value::as_str).unwrap_or("");
    if repo_path.is_empty() { return Err("缺少要对比的文件。".into()); }
    let status = change.get("status").and_then(Value::as_str).unwrap_or("");
    let size = change.get("size").and_then(Value::as_u64).unwrap_or(0);
    if change.get("asset").and_then(Value::as_bool).unwrap_or(false) || is_asset(repo_path) {
        return Ok(build_line_diff("", &format!("二进制资源：{}\n本地大小：{} 字节\n状态：{}", repo_path, size, status), 3));
    }
    let remote_text = if status == "added" {
        String::new()
    } else if let Some(sha) = change.get("remoteSha").and_then(Value::as_str) {
        String::from_utf8_lossy(&read_remote_blob(&gh, sha)?).to_string()
    } else { String::new() };
    let local_text = if status == "deleted" {
        String::new()
    } else if let Some(fp) = change.get("filePath").and_then(Value::as_str) {
        let content = fs::read_to_string(fp).map_err(|e| format!("读取本地文件失败：{}", e))?;
        convert_for_publish(&content, &gh, repo_path).0
    } else { String::new() };
    Ok(build_line_diff(&remote_text, &local_text, 3))
}

// 单文件发布
// 提交成功后触发 workflow。dispatch 失败不应推翻已经成功的提交——
// 否则前端显示“发布失败”，用户重复点击会造成重复 commit。
// 返回 (dispatchStatus, dispatchOk, dispatchError)，始终走 Ok 路径。
fn trigger_workflow(gh: &Value, branch: &str, token: &str) -> (Value, bool, Option<String>) {
    let workflow = gh_field(gh, "workflow");
    if workflow.is_empty() { return (Value::Null, true, None); }
    let wf_api = format!("/repos/{}/{}/actions/workflows/{}/dispatches",
        encode_path(gh_field(gh, "owner")), encode_path(gh_field(gh, "repo")), encode_path(workflow));
    let ref_name = if gh_field(gh, "workflowRef").is_empty() { branch } else { gh_field(gh, "workflowRef") };
    match gh_request("POST", &wf_api, token, Some(&json!({ "ref": ref_name }))) {
        Ok((status, _)) => (json!(status), true, None),
        Err(e) => (Value::Null, false, Some(e)),
    }
}

pub fn publish_file(cfg: &Value, file_path: &str, content: &str) -> Result<Value, String> {
    let gh = gh_config(cfg)?;
    validate_gh(&gh)?;
    let ws = current_workspace(cfg).ok_or_else(|| "当前没有工作区，无法计算仓库内路径。".to_string())?;
    let root = normalize(&ws);
    let branch = if gh_field(&gh, "branch").is_empty() { "main" } else { gh_field(&gh, "branch") };
    let prefix = normalize_prefix(gh_field(&gh, "pathPrefix"));
    let (_, repo_path) = repo_paths(&root, Path::new(file_path), &prefix);
    let api = format!("/repos/{}/{}/contents/{}", encode_path(gh_field(&gh, "owner")), encode_path(gh_field(&gh, "repo")), encode_path(&repo_path));
    let token = gh_field(&gh, "token");

    let mut sha: Option<String> = None;
    match gh_request("GET", &format!("{}?ref={}", api, encode_path(branch)), token, None) {
        Ok((_, data)) => sha = data.get("sha").and_then(Value::as_str).map(String::from),
        Err(e) if !e.contains("404") => return Err(format!("检查远程文件失败：{}", e)),
        Err(_) => {}
    }
    let message = gh_field(&gh, "commitTemplate").to_string();
    let message = if message.is_empty() { "docs: update {file}".to_string() } else { message };
    let file_name = Path::new(file_path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let message = message.replace("{file}", &file_name).replace("{path}", &repo_path);
    let (converted, _) = convert_for_publish(content, &gh, &repo_path);
    let mut body = json!({
        "message": message,
        "content": b64_encode(converted.as_bytes()),
        "branch": branch
    });
    if let Some(s) = &sha { body["sha"] = json!(s); }
    let (put_status, put_data) = gh_request("PUT", &api, token, Some(&body))?;
    let commit_url = put_data.get("content").and_then(|c| c.get("html_url")).and_then(Value::as_str).unwrap_or("").to_string();

    let (dispatch_status, dispatch_ok, dispatch_error) = trigger_workflow(&gh, branch, token);
    Ok(json!({ "repoPath": repo_path, "commitUrl": commit_url, "commitStatus": put_status,
        "dispatchStatus": dispatch_status, "dispatchOk": dispatch_ok,
        "dispatchError": dispatch_error.map(|e| json!(e)).unwrap_or(Value::Null) }))
}

// 批量发布（Git Data API，一次 commit）
pub fn publish_batch(cfg: &Value, selections: &[Value]) -> Result<Value, String> {
    let gh = gh_config(cfg)?;
    validate_gh(&gh)?;
    let _ws = current_workspace(cfg).ok_or_else(|| "当前没有工作区，无法发布。".to_string())?;
    if selections.is_empty() { return Err("没有选中要发布的文件。".into()); }
    let branch = if gh_field(&gh, "branch").is_empty() { "main" } else { gh_field(&gh, "branch") };
    let prefix = normalize_prefix(gh_field(&gh, "pathPrefix"));
    let owner = encode_path(gh_field(&gh, "owner"));
    let repo = encode_path(gh_field(&gh, "repo"));
    let token = gh_field(&gh, "token");

    let mut base_commit: Option<String> = None;
    let mut base_tree: Option<String> = None;
    match gh_request("GET", &format!("/repos/{}/{}/git/ref/heads/{}", owner, repo, encode_path(branch)), token, None) {
        Ok((_, ref_data)) => {
            if let Some(sha) = ref_data.get("object").and_then(|o| o.get("sha")).and_then(Value::as_str) {
                base_commit = Some(sha.to_string());
                if let Ok((_, commit)) = gh_request("GET", &format!("/repos/{}/{}/git/commits/{}", owner, repo, sha), token, None) {
                    base_tree = commit.get("tree").and_then(|t| t.get("sha")).and_then(Value::as_str).map(String::from);
                }
            }
        }
        Err(e) if !e.contains("404") => return Err(format!("读取远程分支失败：{}", e)),
        Err(_) => {}
    }

    let mut tree_entries: Vec<Value> = Vec::new();
    for item in selections {
        let rp = item.get("repoPath").and_then(Value::as_str).unwrap_or("");
        let rel = item.get("relative").and_then(Value::as_str).unwrap_or("");
        let repo_path = if rp.is_empty() {
            if prefix.is_empty() { rel.to_string() } else { format!("{}/{}", prefix, rel) }
        } else { rp.to_string() };
        if repo_path.is_empty() { continue; }
        let status = item.get("status").and_then(Value::as_str).unwrap_or("");
        if status == "deleted" {
            tree_entries.push(json!({ "path": repo_path, "mode": "100644", "type": "blob", "sha": Value::Null }));
            continue;
        }
        let fp = item.get("filePath").and_then(Value::as_str).ok_or_else(|| format!("缺少本地文件路径：{}", repo_path))?;
        let binary = item.get("asset").and_then(Value::as_bool).unwrap_or(false) || is_asset(&repo_path);
        let encoded = if binary {
            b64_encode(&fs::read(fp).map_err(|e| format!("读取 {} 失败：{}", repo_path, e))?)
        } else {
            let content = fs::read_to_string(fp).map_err(|e| format!("读取 {} 失败：{}", repo_path, e))?;
            b64_encode(convert_for_publish(&content, &gh, &repo_path).0.as_bytes())
        };
        let (_, blob) = gh_request("POST", &format!("/repos/{}/{}/git/blobs", owner, repo), token,
            Some(&json!({ "content": encoded, "encoding": "base64" })))?;
        let sha = blob.get("sha").and_then(Value::as_str).unwrap_or("").to_string();
        tree_entries.push(json!({ "path": repo_path, "mode": "100644", "type": "blob", "sha": sha }));
    }
    if tree_entries.is_empty() { return Err("没有可提交的文件。".into()); }

    let mut tree_payload = json!({ "tree": tree_entries });
    if let Some(ref t) = base_tree { tree_payload["base_tree"] = json!(t); }
    let (_, tree_res) = gh_request("POST", &format!("/repos/{}/{}/git/trees", owner, repo), token, Some(&tree_payload))?;
    let new_tree = tree_res.get("sha").and_then(Value::as_str).unwrap_or("");

    let mut tmpl = gh_field(&gh, "commitTemplate").to_string();
    if tmpl.is_empty() { tmpl = "docs: update {file}".to_string(); }
    let first_path = selections.first().and_then(|s| s.get("repoPath").or_else(|| s.get("relative"))).and_then(Value::as_str).unwrap_or("");
    let file_label = if selections.len() == 1 { Path::new(first_path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default() } else { format!("{} 个文件", selections.len()) };
    let message = tmpl.replace("{file}", &file_label).replace("{path}", if prefix.is_empty() { "/" } else { &prefix }).replace("{count}", &selections.len().to_string());
    let mut commit_payload = json!({ "message": message, "tree": new_tree });
    if let Some(ref c) = base_commit { commit_payload["parents"] = json!([c]); }
    let (_, commit_res) = gh_request("POST", &format!("/repos/{}/{}/git/commits", owner, repo), token, Some(&commit_payload))?;
    let new_commit = commit_res.get("sha").and_then(Value::as_str).unwrap_or("").to_string();

    if base_commit.is_some() {
        gh_request("PATCH", &format!("/repos/{}/{}/git/refs/heads/{}", owner, repo, encode_path(branch)), token,
            Some(&json!({ "sha": new_commit, "force": false })))?;
    } else {
        gh_request("POST", &format!("/repos/{}/{}/git/refs", owner, repo), token,
            Some(&json!({ "ref": format!("refs/heads/{}", branch), "sha": new_commit })))?;
    }

    let (dispatch_status, dispatch_ok, dispatch_error) = trigger_workflow(&gh, branch, token);
    Ok(json!({ "commitSha": new_commit,
        "commitUrl": format!("https://github.com/{}/{}/commit/{}", gh_field(&gh, "owner"), gh_field(&gh, "repo"), new_commit),
        "count": selections.len(), "dispatchStatus": dispatch_status,
        "dispatchOk": dispatch_ok, "dispatchError": dispatch_error.map(|e| json!(e)).unwrap_or(Value::Null) }))
}

// 撤销变更（本地恢复为线上版本）
pub fn revert_change(cfg: &Value, change: &Value) -> Result<Value, String> {
    let gh = gh_config(cfg)?;
    validate_gh(&gh)?;
    let ws = current_workspace(cfg).ok_or_else(|| "当前没有工作区，无法撤销。".to_string())?;
    let root = normalize(&ws);
    let repo_path = change.get("repoPath").and_then(Value::as_str).ok_or_else(|| "缺少要撤销的文件信息。".to_string())?;
    let status = change.get("status").and_then(Value::as_str).unwrap_or("");
    let is_asset = change.get("asset").and_then(Value::as_bool).unwrap_or(false) || is_asset(repo_path);

    if status == "added" {
        let fp = change.get("filePath").and_then(Value::as_str).ok_or_else(|| "缺少本地文件路径。".to_string())?;
        let path = PathBuf::from(fp);
        if path.exists() {
            if !is_asset {
                if let Ok(content) = fs::read_to_string(&path) {
                    let _ = crate::save_record("history", json!({ "filePath": fp, "content": content, "label": "撤销新增前", "createdAt": crate::now_ms() as u64 }));
                }
            }
            fs::remove_file(&path).map_err(|e| format!("删除新增文件失败：{}", e))?;
        }
        return Ok(json!({ "status": "added", "filePath": fp }));
    }

    let sha = change.get("remoteSha").and_then(Value::as_str).ok_or_else(|| "缺少线上文件 SHA，无法恢复线上版本。".to_string())?;
    let remote_bytes = read_remote_blob(&gh, sha)?;
    let target = if status == "deleted" {
        let rel = change.get("relative").and_then(Value::as_str).unwrap_or("");
        root.join(rel)
    } else {
        PathBuf::from(change.get("filePath").and_then(Value::as_str).ok_or_else(|| "缺少本地文件路径。".to_string())?)
    };
    if status == "modified" && !is_asset {
        if let Ok(content) = fs::read_to_string(&target) {
            let _ = crate::save_record("history", json!({ "filePath": target.to_string_lossy(), "content": content, "label": "撤销修改前", "createdAt": crate::now_ms() as u64 }));
        }
    }
    if let Some(parent) = target.parent() { let _ = fs::create_dir_all(parent); }
    fs::write(&target, &remote_bytes).map_err(|e| format!("恢复线上版本失败：{}", e))?;
    let content = if is_asset { Value::Null } else { json!(String::from_utf8_lossy(&remote_bytes).to_string()) };
    Ok(json!({ "status": status, "filePath": target.to_string_lossy(), "content": content }))
}

// ============================================================
// 图片落地
// ============================================================

fn image_dir(cfg: &Value) -> Result<PathBuf, String> {
    let ws = current_workspace(cfg).ok_or_else(|| "请先选择工作区文件夹。".to_string())?;
    let root = normalize(&ws);
    let base = if root.join("public").is_dir() { root.join("public").join("images") } else { root.join("images") };
    fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    Ok(base)
}

fn write_image(cfg: &Value, bytes: &[u8], ext: &str) -> Result<Value, String> {
    if bytes.len() > 50 * 1024 * 1024 { return Err("图片超过 50MB，请使用图片按钮导入。".into()); }
    let dir = image_dir(cfg)?;
    let root = normalize(&current_workspace(cfg).unwrap_or_default());
    let suffix = if ext.starts_with('.') && ext.len() <= 8 { ext.to_ascii_lowercase() } else { ".png".to_string() };
    let name = format!("{}-{}{}", crate::now_ms().to_string(), &crate::uid().split('-').last().unwrap_or("img")[..6.min(crate::uid().split('-').last().unwrap_or("img").len())], suffix);
    let target = dir.join(&name);
    fs::write(&target, bytes).map_err(|e| e.to_string())?;
    Ok(json!({ "path": target.to_string_lossy(), "relative": relative_string(&target, &root), "size": bytes.len() }))
}

pub(crate) fn import_image_file(cfg: &Value, _state: &tauri::State<'_, crate::AppState>, source: &str) -> Result<Value, String> {
    let src = PathBuf::from(source);
    if !src.is_file() { return Err("图片文件不存在。".into()); }
    let bytes = fs::read(&src).map_err(|e| e.to_string())?;
    let ext = src.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_else(|| ".png".into());
    write_image(cfg, &bytes, &ext)
}

pub fn save_image_data(cfg: &Value, payload: &Value) -> Result<Value, String> {
    let data_url = payload.get("dataUrl").and_then(Value::as_str).unwrap_or("");
    let rest = data_url.strip_prefix("data:image/").ok_or_else(|| "剪贴板图片数据格式不支持。".to_string())?;
    let (mime, b64) = rest.split_once(";base64,").ok_or_else(|| "剪贴板图片数据格式不支持。".to_string())?;
    let bytes = b64_decode(b64)?;
    let name = payload.get("name").and_then(Value::as_str).unwrap_or("");
    let name_ext = Path::new(name).extension().map(|e| format!(".{}", e.to_string_lossy().to_ascii_lowercase())).unwrap_or_default();
    let ext = if is_asset(&name_ext) { name_ext } else {
        match mime.to_ascii_lowercase().as_str() {
            "image/jpeg" | "image/jpg" => ".jpg".into(), "image/gif" => ".gif".into(),
            "image/webp" => ".webp".into(), "image/bmp" => ".bmp".into(),
            "image/svg+xml" => ".svg".into(), "image/x-icon" | "image/vnd.microsoft.icon" => ".ico".into(),
            _ => ".png".into()
        }
    };
    write_image(cfg, &bytes, &ext)
}


pub fn write_image_png(cfg: &Value, png: &[u8]) -> Result<Value, String> {
    write_image(cfg, png, ".png")
}

#[cfg(test)]
mod tests {
    use super::*;

    // 回归：不同文件夹（工作区）必须各用各的仓库配置，不能串。
    #[test]
    fn gh_config_is_isolated_per_workspace() {
        let cfg = json!({
            "lastWorkspace": "C:/ws/a",
            "githubByWorkspace": {
                "C:/ws/a": { "owner": "orgA", "repo": "repoA", "token": "t1" },
                "C:/ws/b": { "owner": "orgB", "repo": "repoB", "token": "t2" }
            }
        });
        let gh = gh_config(&cfg).unwrap();
        assert_eq!(gh.get("repo").and_then(Value::as_str), Some("repoA"));

        let mut cfg_b = cfg.clone();
        cfg_b["lastWorkspace"] = json!("C:/ws/b");
        let gh_b = gh_config(&cfg_b).unwrap();
        assert_eq!(gh_b.get("repo").and_then(Value::as_str), Some("repoB"));
    }

    // 回归：切到未配置的文件夹时，不能回退到别的文件夹仓库（会造成误报删除）。
    #[test]
    fn gh_config_does_not_leak_repo_to_unconfigured_workspace() {
        let cfg = json!({
            "lastWorkspace": "C:/ws/unconfigured",
            "githubByWorkspace": {
                "C:/ws/a": { "owner": "orgA", "repo": "repoA" }
            },
            "github": { "owner": "old", "repo": "oldGlobalRepo" }
        });
        let err = gh_config(&cfg).unwrap_err();
        assert!(err.contains("尚未配置"), "应提示当前文件夹未配置，而非回退到别的仓库: {}", err);
    }

    // 老版本单仓库配置（无 githubByWorkspace）仍可回退，保持兼容。
    #[test]
    fn gh_config_falls_back_to_legacy_global() {
        let cfg = json!({
            "lastWorkspace": "C:/ws/a",
            "github": { "owner": "old", "repo": "oldGlobalRepo" }
        });
        let gh = gh_config(&cfg).unwrap();
        assert_eq!(gh.get("repo").and_then(Value::as_str), Some("oldGlobalRepo"));
    }

    // 回归：VitePress 尖括号链接含空格/中文，不能被 split_whitespace 截断。
    #[test]
    fn parse_link_target_keeps_spaces_inside_angle_brackets() {
        assert_eq!(
            parse_link_target("</01-基础入门/01 · Three.js 是个啥>"),
            "/01-基础入门/01 · Three.js 是个啥"
        );
        // 尖括号路径 + 括号外标题
        assert_eq!(
            parse_link_target("<02-核心概念/05 · 几何体与材质> \"点这里\""),
            "02-核心概念/05 · 几何体与材质"
        );
        // 无尖括号时按空白切分，取路径部分
        assert_eq!(parse_link_target("foo/bar.md 说明文字"), "foo/bar.md");
        assert_eq!(parse_link_target("  plain.md  "), "plain.md");
    }

    // 回归：本地 2 个文件 SHA 与远程一致，另有 1 个远程独有文件。
    // 修复前 merge_changes 的旧实现用 local_md.remove 遍历，把 map 消费空，
    // 导致 contains_key 全 false，2 个本地文件被误报为 "deleted"。
    #[test]
    fn unchanged_local_files_are_not_reported_as_deleted() {
        let mut local_md = HashMap::new();
        local_md.insert("docs/a.md".to_string(), json!({
            "repoPath": "docs/a.md", "localSha": "sha-a", "status": "unchanged"
        }));
        local_md.insert("docs/b.md".to_string(), json!({
            "repoPath": "docs/b.md", "localSha": "sha-b", "status": "unchanged"
        }));

        let mut remote = HashMap::new();
        remote.insert("docs/a.md".to_string(), "sha-a".to_string());
        remote.insert("docs/b.md".to_string(), "sha-b".to_string());
        remote.insert("docs/old.md".to_string(), "sha-old".to_string()); // 远程独有 → 真删除

        let changes = merge_changes(&local_md, vec![], vec![], &remote, "docs");
        let deleted: Vec<&str> = changes.iter()
            .filter(|c| c.get("status").and_then(Value::as_str) == Some("deleted"))
            .filter_map(|c| c.get("repoPath").and_then(Value::as_str))
            .collect();

        assert_eq!(deleted, vec!["docs/old.md"], "只有远程独有文件才应标记为删除");
        assert_eq!(changes.len(), 1, "本地与远程一致的文件不应出现在变更列表");
    }

    // 本地改动 + 新增 + 远程删除混合场景，确认三种状态互不串扰。
    #[test]
    fn merge_changes_reports_modified_added_and_deleted() {
        let mut local_md = HashMap::new();
        local_md.insert("docs/mod.md".to_string(), json!({
            "repoPath": "docs/mod.md", "localSha": "new-sha", "status": "unchanged"
        }));
        local_md.insert("docs/add.md".to_string(), json!({
            "repoPath": "docs/add.md", "localSha": "add-sha", "status": "unchanged"
        }));
        local_md.insert("docs/same.md".to_string(), json!({
            "repoPath": "docs/same.md", "localSha": "same-sha", "status": "unchanged"
        }));

        let mut remote = HashMap::new();
        remote.insert("docs/mod.md".to_string(), "old-sha".to_string());
        remote.insert("docs/same.md".to_string(), "same-sha".to_string());
        remote.insert("docs/gone.md".to_string(), "gone-sha".to_string());

        let changes = merge_changes(&local_md, vec![], vec![], &remote, "docs");
        let status_of = |p: &str| changes.iter()
            .find(|c| c.get("repoPath").and_then(Value::as_str) == Some(p))
            .and_then(|c| c.get("status").and_then(Value::as_str));

        assert_eq!(status_of("docs/mod.md"), Some("modified"));
        assert_eq!(status_of("docs/add.md"), Some("added"));
        assert_eq!(status_of("docs/gone.md"), Some("deleted"));
        assert_eq!(status_of("docs/same.md"), None, "SHA 一致的文件不应出现在变更列表");
        assert_eq!(changes.len(), 3);
    }
}
