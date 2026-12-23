pub mod helpers;

use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::fs::OpenOptions;
use std::os::windows::process::CommandExt;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State, tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState}};
use tauri_plugin_dialog::DialogExt;
use tauri::menu::{Menu, MenuItem};

#[derive(Default)]
pub(crate) struct AppState {
    granted: Mutex<Vec<PathBuf>>,
}

pub(crate) fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

pub(crate) fn uid() -> String {
    format!("{}-{}", now_ms(), std::process::id())
}


fn sanitize_filename(name: &str) -> String {
    name.chars().map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' }).collect::<String>()
}

pub(crate) fn app_data() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("zhixu")
}

pub(crate) fn config_path() -> PathBuf {
    app_data().join("config.json")
}

fn default_config() -> Value {
    json!({
        "lastWorkspace": "",
        "recentFiles": [],
        "recentWorkspaces": [],
        "session": { "files": [], "activePath": "" },
        "excludedDirs": {},
        "githubByWorkspace": {},
        "update": { "repo": "", "enabled": true },
        "editor": {
            "fontSize": 15,
            "lineHeight": 2.0,
            "viewMode": "split",
            "wysiwyg": true,
            "showLog": false,
            "theme": "light",
            "mood": "auto",
            "previewOutline": true,
            "autoSave": false,
            "autoSaveDelay": 30,
            "snapshotLimit": 40,
            "syntaxHighlight": true,
            "scrollSync": true,
            "classicMenu": false,
            "editorFr": 1,
            "previewFr": 1,
            "focusMode": false,
            "sidebarCollapsed": false,
            "windowMaterial": "acrylic"
        },
        "github": {
            "enabled": false,
            "autoPublish": false,
            "owner": "",
            "repo": "",
            "branch": "main",
            "token": "",
            "tokenEncrypted": false,
            "pathPrefix": "docs",
            "convertSyntax": true,
            "commitTemplate": "docs: update {file}",
            "siteUrl": "",
            "workflow": "deploy.yml",
            "workflowRef": ""
        }
    })
}

fn deep_merge(base: &mut Value, extra: &Value) {
    if let Value::Object(b) = extra {
        if let Value::Object(a) = base {
            for (key, val) in b {
                if let Some(current) = a.get_mut(key) {
                    deep_merge(current, val);
                } else {
                    a.insert(key.clone(), val.clone());
                }
            }
            return;
        }
    }
    *base = extra.clone();
}

pub(crate) fn read_config() -> Value {
    let mut cfg = default_config();
    if let Ok(text) = fs::read_to_string(config_path()) {
        if let Ok(saved) = serde_json::from_str::<Value>(&text) {
            deep_merge(&mut cfg, &saved);
        }
    }
    cfg
}

fn write_config(cfg: &Value) -> Result<(), String> {
    if let Some(parent) = config_path().parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(config_path(), serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

pub(crate) fn current_workspace(cfg: &Value) -> Option<String> {
    cfg.get("lastWorkspace")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

pub(crate) fn normalize(path: &str) -> PathBuf {
    let raw = PathBuf::from(path);
    let absolute = if raw.is_absolute() {
        raw
    } else {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join(raw)
    };
    let mut out = PathBuf::new();
    for component in absolute.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

pub(crate) fn allowed_path(path: &str, cfg: &Value, state: &AppState) -> Result<PathBuf, String> {
    let target = normalize(path);
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Some(ws) = current_workspace(cfg) {
        roots.push(normalize(&ws));
    }
    if let Ok(granted) = state.granted.lock() {
        roots.extend(granted.iter().cloned());
    }
    // 用组件级比较替代字符串 starts_with，避免 C:\ws-evil 绕过 C:\ws 的前缀边界漏洞。
    // strip_prefix 只在路径组件完全匹配时才成功，且 root 本身也视为合法。
    if roots.iter().any(|root| target == *root || target.strip_prefix(root).is_ok()) {
        Ok(target)
    } else {
        Err("访问被拒绝：目标路径不在工作区或已打开的文件目录内。".into())
    }
}

pub(crate) fn relative_string(path: &Path, root: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

const IGNORE_DIRS: &[&str] = &[
    "node_modules", ".git", "dist", "build", ".idea", ".vscode", "coverage", "target",
];

pub(crate) fn is_markdown(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".mdx")
}

pub(crate) fn is_image(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

pub(crate) fn build_tree(
    dir: &Path,
    root: &Path,
    depth: usize,
    excluded: &HashSet<String>,
    counter: &mut usize,
) -> Vec<Value> {
    if depth > 12 || *counter > 4000 {
        return Vec::new();
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return Vec::new(),
    };
    let mut nodes = Vec::new();
    for entry in entries.flatten() {
        if *counter > 4000 {
            break;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') && name != ".github" {
            continue;
        }
        *counter += 1;
        let full = entry.path();
        let rel = relative_string(&full, root);
        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => continue,
        };
        if file_type.is_dir() {
            if IGNORE_DIRS.contains(&name.as_str()) || excluded.contains(&rel) {
                continue;
            }
            let children = build_tree(&full, root, depth + 1, excluded, counter);
            nodes.push(json!({ "name": name, "path": full.to_string_lossy(), "type": "dir", "children": children }));
        } else if file_type.is_file() && (is_markdown(&name) || is_image(&name)) {
            let kind = if is_image(&name) { "image" } else { "file" };
            nodes.push(json!({ "name": name, "path": full.to_string_lossy(), "type": kind, "children": [] }));
        }
    }
    nodes.sort_by(|a, b| {
        let at = a.get("type").and_then(Value::as_str).unwrap_or("");
        let bt = b.get("type").and_then(Value::as_str).unwrap_or("");
        let a_dir = if at == "dir" { 0 } else { 1 };
        let b_dir = if bt == "dir" { 0 } else { 1 };
        a_dir.cmp(&b_dir).then_with(|| {
            let an = a.get("name").and_then(Value::as_str).unwrap_or("");
            let bn = b.get("name").and_then(Value::as_str).unwrap_or("");
            an.to_lowercase().cmp(&bn.to_lowercase())
        })
    });
    nodes
}

pub(crate) fn read_excluded(cfg: &Value) -> HashSet<String> {
    let ws = current_workspace(cfg).unwrap_or_default();
    let mut set = HashSet::new();
    if let Some(dirs) = cfg.get("excludedDirs").and_then(|v| v.get(&ws)) {
        if let Some(list) = dirs.as_array() {
            for item in list {
                if let Some(s) = item.as_str() {
                    set.insert(s.to_string());
                }
            }
        }
    }
    set
}

pub(crate) fn store_dir(kind: &str) -> PathBuf {
    app_data().join(kind)
}

pub(crate) fn save_record(kind: &str, record: Value) -> Result<Value, String> {
    let dir = store_dir(kind);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let id = uid();
    let path = dir.join(format!("{}.json", id));
    fs::write(&path, serde_json::to_string_pretty(&record).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    // 版本历史按配置上限清理（每个文档各自计数），防止无限增长占满磁盘。
    // 清理失败不影响保存主流程，静默跳过。
    if kind == "history" {
        let limit = read_config()
            .get("editor").and_then(|e| e.get("snapshotLimit"))
            .and_then(Value::as_u64)
            .filter(|&n| n >= 1)
            .unwrap_or(40) as usize;
        prune_history(&dir, limit);
    }
    Ok(json!({ "id": id, "filePath": path.to_string_lossy() }))
}

// 按 filePath 分组，每组只保留最近 limit 个快照，其余删除。
fn prune_history(dir: &Path, limit: usize) {
    let mut groups: std::collections::HashMap<String, Vec<(u64, PathBuf)>> = std::collections::HashMap::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("json") { continue; }
            let Ok(text) = fs::read_to_string(&p) else { continue; };
            let Ok(value) = serde_json::from_str::<Value>(&text) else { continue; };
            let fp = value.get("filePath").and_then(Value::as_str).unwrap_or("").to_string();
            let stamp = value.get("savedAt").or_else(|| value.get("createdAt"))
                .and_then(Value::as_u64).unwrap_or(0);
            groups.entry(fp).or_default().push((stamp, p));
        }
    }
    for (_, mut items) in groups {
        if items.len() <= limit { continue; }
        items.sort_by(|a, b| b.0.cmp(&a.0)); // 时间新 → 旧
        for (_, path) in items.into_iter().skip(limit) {
            let _ = fs::remove_file(path);
        }
    }
}

fn list_records(kind: &str) -> Vec<Value> {
    let mut items = Vec::new();
    if let Ok(entries) = fs::read_dir(store_dir(kind)) {
        for entry in entries.flatten() {
            if let Ok(text) = fs::read_to_string(entry.path()) {
                if let Ok(value) = serde_json::from_str::<Value>(&text) {
                    items.push(value);
                }
            }
        }
    }
    items.sort_by(|a, b| {
        let at = a.get("savedAt").or_else(|| a.get("createdAt")).and_then(Value::as_u64).unwrap_or(0);
        let bt = b.get("savedAt").or_else(|| b.get("createdAt")).and_then(Value::as_u64).unwrap_or(0);
        bt.cmp(&at)
    });
    items
}

fn record_path(kind: &str, id: &str) -> PathBuf {
    store_dir(kind).join(format!("{}.json", id))
}

pub(crate) fn arg<'a>(args: &'a [Value], index: usize) -> &'a Value {
    args.get(index).unwrap_or(&Value::Null)
}

pub(crate) fn arg_str(args: &[Value], index: usize) -> String {
    arg(args, index).as_str().unwrap_or("").to_string()
}

// 把用户通过系统对话框明确选择的路径加入白名单。
// 新建/另存为保存到工作区外的目录时，若不经此授权，allowed_path 会拒绝写入。
pub(crate) fn grant_path(state: &AppState, path: &str) {
    if path.is_empty() { return; }
    let raw = normalize(path);
    let parent = if raw.is_dir() { raw } else { raw.parent().map(Path::to_path_buf).unwrap_or(raw) };
    if let Ok(mut granted) = state.granted.lock() {
        if !granted.contains(&parent) {
            granted.push(parent);
        }
    }
}

#[tauri::command]
fn api_call(name: String, args: Vec<Value>, state: State<'_, AppState>, app: AppHandle) -> Result<Value, String> {
    let mut cfg = read_config();

    match name.as_str() {
        // 启动诊断日志：追加到应用数据目录的 diag.log，帮助定位用户在真机上的卡死位置。
        // 用同步 append 写入，即使前端随后卡死，已写入的节点仍完整保留。
        "diagLog" => {
            use std::io::Write;
            let line = arg_str(&args, 0);
            let path = app_data().join("diag.log");
            let result = OpenOptions::new().create(true).append(true).open(&path)
                .and_then(|mut f| writeln!(f, "{}", line));
            match result { Ok(_) => Ok(json!(true)), Err(e) => Err(e.to_string()) }
        }
        "getConfig" => Ok(cfg),
        // 壁纸感知 tint：读注册表当前壁纸路径，缩到 24x24 取平均色，返回 #RRGGBB。
        // 壁纸为空 / 读取失败时返回 Null，前端保持无 tint。PowerShell 冷启动较慢，
        // 前端应空闲时异步调用，不阻塞首屏。
        "getWallpaperTint" => {
            use std::process::Command;
            const SCRIPT: &str = "$ErrorActionPreference='Stop';$p=(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop').WallPaper;if(-not $p){exit 1};Add-Type -AssemblyName System.Drawing;$img=[System.Drawing.Image]::FromFile($p);$w=[Math]::Min(24,$img.Width);$h=[Math]::Min(24,$img.Height);$bmp=New-Object System.Drawing.Bitmap($img,$w,$h);$r=0;$g=0;$b=0;$n=0;for($x=0;$x -lt $w;$x++){for($y=0;$y -lt $h;$y++){$c=$bmp.GetPixel($x,$y);$r+=[int]$c.R;$g+=[int]$c.G;$b+=[int]$c.B;$n++}};$img.Dispose();$bmp.Dispose();Write-Output ('{0:X2}{1:X2}{2:X2}' -f [int]($r/$n),[int]($g/$n),[int]($b/$n))";
            match Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
                .creation_flags(0x0800_0000) // CREATE_NO_WINDOW — 隐藏控制台窗口
                .output()
            {
                Ok(out) if out.status.success() => {
                    let hex = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
                        Ok(json!(format!("#{}", hex)))
                    } else {
                        Ok(Value::Null)
                    }
                }
                _ => Ok(Value::Null),
            }
        }
        "saveConfig" => {
            // 保留磁盘上已有的 lastWorkspace：前端 config 是启动快照，
            // 选择工作区后 Rust 写盘的新值不能被快照里的空/旧值覆盖回去，
            // 否则下次 getTree 读不到工作区，表现为"选完工作区目录为空"。
            let disk_ws = current_workspace(&cfg);
            deep_merge(&mut cfg, arg(&args, 0));
            if let Some(ws) = disk_ws {
                if current_workspace(&cfg).is_none() {
                    cfg["lastWorkspace"] = json!(ws);
                }
            }
            write_config(&cfg)?;
            // 与 Electron 版契约一致：返回合并后的完整配置对象。
            // 前端多处写 state.config = saved，若返回 true 会把 state.config 污染成布尔，
            // 随后 persistRecent 执行 cfg.recentFiles = ... 抛 "Cannot create property ... on boolean 'true'"。
            Ok(cfg)
        }
        "getCurrentWorkspace" | "restoreWorkspace" => {
            Ok(json!(current_workspace(&cfg).unwrap_or_default()))
        }
        "getGithubConfig" => {
            let ws = current_workspace(&cfg).unwrap_or_default();
            let value = cfg
                .get("githubByWorkspace")
                .and_then(|v| v.get(&ws))
                .cloned()
                .unwrap_or_else(|| cfg.get("github").cloned().unwrap_or(Value::Null));
            Ok(value)
        }
        "saveGithubConfig" => {
            let ws = current_workspace(&cfg).unwrap_or_default();
            let mut map = cfg
                .get("githubByWorkspace")
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default();
            map.insert(ws, arg(&args, 0).clone());
            cfg["githubByWorkspace"] = Value::Object(map);
            write_config(&cfg)?;
            Ok(json!(true))
        }
        "grantPath" => {
            grant_path(&state, &arg_str(&args, 0));
            Ok(json!(true))
        }
        "openWorkspace" => {
            let raw = normalize(&arg_str(&args, 0));
            let workspace = if raw.is_dir() { raw } else { raw.parent().map(Path::to_path_buf).unwrap_or(raw) };
            cfg["lastWorkspace"] = json!(workspace.to_string_lossy());
            write_config(&cfg)?;
            Ok(json!(workspace.to_string_lossy()))
        }
        "chooseWorkspace" => {
            let picked = app.dialog().file().set_title("选择工作区文件夹").blocking_pick_folder();
            match picked.and_then(|p| p.into_path().ok()) {
                Some(path) => {
                    // 与 openWorkspace 一致：持久化到 lastWorkspace，否则 getTree / allowed_path 读不到，
                    // 表现为选完工作区后目录树为空、读文件被拒。
                    let ws = normalize(&path.to_string_lossy());
                    cfg["lastWorkspace"] = json!(ws.to_string_lossy());
                    write_config(&cfg)?;
                    Ok(json!(ws.to_string_lossy()))
                }
                None => Ok(Value::Null),
            }
        }
        "openFileDialog" => {
            let picked = app.dialog().file().set_title("打开文件")
                .add_filter("Markdown", &["md", "markdown", "mdx"])
                .blocking_pick_file();
            Ok(picked.and_then(|p| p.into_path().ok()).map(|p| json!(p.to_string_lossy())).unwrap_or(Value::Null))
        }
        "chooseSaveDir" => {
            let default = arg_str(&args, 0);
            let mut dlg = app.dialog().file().set_title("选择保存目录");
            if !default.is_empty() { dlg = dlg.set_directory(default); }
            let picked = dlg.blocking_pick_folder().and_then(|p| p.into_path().ok());
            match picked {
                Some(p) => {
                    // 用户经系统对话框明确选择 → 视作授权，允许随后 createFile/writeFile 写入。
                    grant_path(&state, &p.to_string_lossy());
                    Ok(json!(p.to_string_lossy()))
                }
                None => Ok(Value::Null),
            }
        }
        "saveAsDialog" => {
            let default = arg_str(&args, 0);
            let mut dlg = app.dialog().file().set_title("另存为").add_filter("Markdown", &["md"]);
            if !default.is_empty() { dlg = dlg.set_directory(default); }
            let picked = dlg.blocking_save_file().and_then(|p| p.into_path().ok());
            match picked {
                Some(p) => {
                    grant_path(&state, &p.to_string_lossy());
                    Ok(json!(p.to_string_lossy()))
                }
                None => Ok(Value::Null),
            }
        }
        "chooseImage" => {
            let picked = app.dialog().file().set_title("选择要插入的图片")
                .add_filter("图片", &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"])
                .blocking_pick_file();
            match picked {
                Some(p) => { let path = p.into_path().ok(); match path { Some(path) => helpers::import_image_file(&cfg, &state, &path.to_string_lossy()), None => Ok(Value::Null) } },
                None => Ok(Value::Null),
            }
        }
        "getTree" => {
            let ws = match current_workspace(&cfg) {
                Some(ws) => ws,
                None => return Ok(json!([])),
            };
            let root = normalize(&ws);
            let excluded = read_excluded(&cfg);
            let mut counter = 0usize;
            Ok(json!(build_tree(&root, &root, 0, &excluded, &mut counter)))
        }
        "readFile" => {
            let path = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
            Ok(json!({ "path": path.to_string_lossy(), "content": content }))
        }
        "writeFile" => {
            let path = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::write(&path, arg_str(&args, 1)).map_err(|e| e.to_string())?;
            Ok(json!(true))
        }
        "createFolder" => {
            // 命令名决定建目录；不能拿 args[1]（真实文件夹名）去和 "createFolder" 比较，
            // 否则用户新建「新建文件夹」时会被建成同名空文件。
            let parent = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            let raw_name = arg_str(&args, 1);
            if raw_name.is_empty() {
                return Err("文件夹名称不能为空".into());
            }
            let path = parent.join(&raw_name);
            fs::create_dir_all(&path).map_err(|e| e.to_string())?;
            Ok(json!({ "path": path.to_string_lossy(), "name": raw_name }))
        }
        "createFile" => {
            let parent = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            let raw_name = arg_str(&args, 1);
            let name = if raw_name.is_empty() { "未命名文档.md".into() } else { raw_name.to_string() };
            let path = parent.join(&name);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::write(&path, "").map_err(|e| e.to_string())?;
            Ok(json!({ "path": path.to_string_lossy(), "name": name }))
        }
        "renamePath" => {
            let from = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            let to = from.parent().map(|p| p.join(arg_str(&args, 1))).unwrap_or_else(|| normalize(&arg_str(&args, 1)));
            fs::rename(&from, &to).map_err(|e| e.to_string())?;
            Ok(json!({ "path": to.to_string_lossy() }))
        }
        "movePath" => {
            let from = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            let to = allowed_path(&arg_str(&args, 1), &cfg, &state)?;
            let target = if to.is_dir() { to.join(from.file_name().unwrap_or_default()) } else { to };
            fs::rename(&from, &target).map_err(|e| e.to_string())?;
            Ok(json!({ "path": target.to_string_lossy() }))
        }
        "deletePath" => {
            let path = allowed_path(&arg_str(&args, 0), &cfg, &state)?;
            if path.is_dir() {
                fs::remove_dir_all(&path).map_err(|e| e.to_string())?;
            } else {
                fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
            Ok(json!(true))
        }
        "listExcludedDirs" => Ok(cfg.get("excludedDirs").cloned().unwrap_or(json!({}))),
        "excludeDir" | "restoreExcludedDir" | "restoreAllExcludedDirs" => {
            let ws = current_workspace(&cfg).unwrap_or_default();
            let mut map = cfg
                .get("excludedDirs")
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default();
            let mut list: Vec<String> = map
                .get(&ws)
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_default();
            if name.as_str() == "excludeDir" {
                let rel = arg_str(&args, 0);
                if !list.contains(&rel) {
                    list.push(rel.clone());
                }
                map.insert(ws, json!(list));
                Ok(json!({ "relative": rel }))
            } else if name.as_str() == "restoreExcludedDir" {
                let rel = arg_str(&args, 0);
                list.retain(|item| item != &rel);
                map.insert(ws, json!(list));
                Ok(json!({ "relative": rel }))
            } else {
                map.insert(ws, json!([]));
                Ok(json!(true))
            }
            .and_then(|result| {
                cfg["excludedDirs"] = Value::Object(map);
                write_config(&cfg)?;
                Ok(result)
            })
        }
        "getDefaultSaveDir" => {
            // 新建文件默认落在当前工作区，否则用户会创建到应用数据目录，
            // 表现为“新建成功但目录栏看不到、保存也像没生效”。
            let dir = current_workspace(&cfg)
                .map(|ws| normalize(&ws))
                .filter(|p| p.is_dir())
                .unwrap_or_else(app_data);
            Ok(json!(dir.to_string_lossy()))
        }
        "saveDraft" => {
            let path = arg_str(&args, 0);
            let content = arg_str(&args, 1);
            save_record(
                "drafts",
                json!({ "filePath": path, "content": content, "savedAt": now_ms() as u64 }),
            )
        }
        "listDrafts" => {
            let drafts = list_records("drafts");
            Ok(json!(drafts))
        }
        "readDraft" => {
            let id = arg_str(&args, 0);
            let path = record_path("drafts", &id);
            let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
            serde_json::from_str::<Value>(&text).map_err(|e| e.to_string())
        }
        "deleteDraft" | "deleteDraftByPath" => {
            let dir = store_dir("drafts");
            let needle = arg_str(&args, 0);
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    if let Ok(text) = fs::read_to_string(entry.path()) {
                        let keep = if name.as_str() == "deleteDraft" {
                            serde_json::from_str::<Value>(&text)
                                .ok()
                                .and_then(|v| v.get("id").and_then(Value::as_str).map(String::from))
                                .unwrap_or_default()
                                != needle
                        } else {
                            serde_json::from_str::<Value>(&text)
                                .ok()
                                .and_then(|v| v.get("filePath").and_then(Value::as_str).map(String::from))
                                .unwrap_or_default()
                                != needle
                        };
                        if !keep {
                            let _ = fs::remove_file(entry.path());
                        }
                    }
                }
            }
            Ok(json!(true))
        }
        "saveSnapshot" => save_record(
            "history",
            json!({
                "filePath": arg_str(&args, 0),
                "content": arg_str(&args, 1),
                "label": arg_str(&args, 2),
                "createdAt": now_ms() as u64
            }),
        ),
        "listSnapshots" => {
            let file = arg_str(&args, 0);
            let items: Vec<Value> = list_records("history")
                .into_iter()
                .filter(|v| v.get("filePath").and_then(Value::as_str).unwrap_or("") == file)
                .collect();
            Ok(json!(items))
        }
        "readSnapshot" => {
            let id = arg_str(&args, 0);
            let path = record_path("history", &id);
            let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
            serde_json::from_str::<Value>(&text).map_err(|e| e.to_string())
        }
        "searchDocuments" => {
            let keyword = arg_str(&args, 0);
            let options = arg(&args, 1);
            let case_sensitive = options.get("caseSensitive").and_then(Value::as_bool).unwrap_or(false);
            let limit = options.get("limit").and_then(Value::as_u64).unwrap_or(300) as usize;
            let needle = if case_sensitive { keyword.clone() } else { keyword.to_ascii_lowercase() };
            let mut hits = Vec::new();
            if let Some(ws) = current_workspace(&cfg) {
                let root = normalize(&ws);
                let excluded = read_excluded(&cfg);
                let mut counter = 0usize;
                let files = build_tree(&root, &root, 0, &excluded, &mut counter);
                fn collect(nodes: &[Value], out: &mut Vec<PathBuf>) {
                    for node in nodes {
                        if node.get("type").and_then(Value::as_str) == Some("dir") {
                            if let Some(children) = node.get("children").and_then(Value::as_array) {
                                collect(children, out);
                            }
                        } else if node.get("type").and_then(Value::as_str) == Some("file") {
                            if let Some(path) = node.get("path").and_then(Value::as_str) {
                                out.push(PathBuf::from(path));
                            }
                        }
                    }
                }
                let mut files_out = Vec::new();
                collect(&files, &mut files_out);
                for file in files_out {
                    if hits.len() >= limit {
                        break;
                    }
                    let text = match fs::read_to_string(&file) {
                        Ok(text) => text,
                        Err(_) => continue,
                    };
                    let rel = relative_string(&file, &root);
                    let dir = file.parent().and_then(Path::to_str).unwrap_or("").to_string();
                    let name = file.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                    for (index, line) in text.lines().enumerate() {
                        if hits.len() >= limit {
                            break;
                        }
                        let matched = if case_sensitive {
                            line.contains(&needle)
                        } else {
                            line.to_ascii_lowercase().contains(&needle)
                        };
                        if matched {
                            hits.push(json!({
                                "path": file.to_string_lossy(),
                                "name": name,
                                "relative": rel,
                                "dir": dir,
                                "line": index + 1,
                                "text": line,
                                "context": line
                            }));
                        }
                    }
                }
            }
            Ok(json!(hits))
        }
        "checkLinks" => helpers::check_links(&cfg),
        "copyText" => {
            use tauri_plugin_clipboard_manager::ClipboardExt;
            app.clipboard().write_text(arg_str(&args, 0)).map_err(|e| e.to_string())?;
            Ok(json!(true))
        }
        "openExternal" => {
            #[cfg(windows)]
            {
                // 用 explorer 直接打开 URL，避免 `cmd /c start` 把带 & ? = 的链接截断。
                let _ = std::process::Command::new("explorer")
                    .arg(arg_str(&args, 0))
                    .spawn();
            }
            Ok(json!(true))
        }
        "revealPath" => {
            #[cfg(windows)]
            {
                let _ = std::process::Command::new("explorer")
                    .arg(format!("/select,{}", normalize(&arg_str(&args, 0)).to_string_lossy()))
                    .spawn();
            }
            Ok(json!(true))
        }
        "gitPull" => {
            #[cfg(windows)]
            {
                let ws = current_workspace(&cfg).unwrap_or_default();
                let mut child = std::process::Command::new("git")
                    .arg("pull")
                    .current_dir(ws)
                    .env("GIT_TERMINAL_PROMPT", "0") // 认证失败立即返回，不弹交互提示
                    .stdout(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::piped())
                    .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
                    .spawn()
                    .map_err(|e| e.to_string())?;
                // 超时保护：网络卡住时终止进程，避免 IPC 永久挂起。
                // try_wait 轮询不阻塞主线程；wait_with_output 会复用已缓存的退出状态。
                let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);
                loop {
                    match child.try_wait() {
                        Ok(Some(_)) => {
                            let output = child.wait_with_output().map_err(|e| e.to_string())?;
                            if !output.status.success() {
                                return Err(String::from_utf8_lossy(&output.stderr).to_string());
                            }
                            return Ok(json!({ "ok": true }));
                        }
                        Ok(None) if std::time::Instant::now() < deadline => {
                            std::thread::sleep(std::time::Duration::from_millis(100));
                        }
                        Ok(None) => {
                            let _ = child.kill();
                            let _ = child.wait();
                            return Err("git pull 超时（30 秒），已取消。请检查网络或代理设置。".into());
                        }
                        Err(e) => return Err(e.to_string()),
                    }
                }
            }
            #[allow(unreachable_code)]
            Ok(json!({ "ok": false }))
        }
        "appLog" => Ok(json!(true)),
        "checkGithubAccess" => helpers::check_github_access(arg(&args, 0)),
        "takeOpenFiles" => Ok(json!([])),
        "exportPdf" => {
            // Tauri 版用系统打印替代：在默认浏览器打开可打印的 HTML 数据页
            let payload = arg(&args, 0);
            let html = payload.get("html").and_then(Value::as_str).unwrap_or("");
            let title = payload.get("title").or_else(|| payload.get("docTitle")).and_then(Value::as_str).unwrap_or("文档");
            // 写入临时 HTML 供系统浏览器打开（用户可在浏览器里 Ctrl+P 另存为 PDF）
            let path = app_data().join("export").join(format!("{}.html", sanitize_filename(title)));
            if let Some(parent) = path.parent() { let _ = fs::create_dir_all(parent); }
            let doc = format!("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>{}</title></head><body>{}</body></html>", title, html);
            fs::write(&path, doc).map_err(|e| e.to_string())?;
            let _ = std::process::Command::new("cmd").args(["/c", "start", "", path.to_string_lossy().as_ref()]).creation_flags(0x0800_0000).spawn();
            let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            Ok(json!({ "ok": true, "filePath": path.to_string_lossy(), "size": size, "canceled": false }))
        }
        "pasteImage" => {
            use tauri_plugin_clipboard_manager::ClipboardExt;
            match app.clipboard().read_image() {
                Ok(img) => {
                    let (w, h) = (img.width() as u32, img.height() as u32);
                    let rgba = img.rgba();
                    let mut png_buf = Vec::new();
                    let dyn_img = image::ImageBuffer::<image::Rgba<u8>, Vec<u8>>::from_raw(w, h, rgba.to_vec())
                        .ok_or_else(|| "剪贴板图片数据无效".to_string())?;
                    dyn_img.write_to(&mut std::io::Cursor::new(&mut png_buf), image::ImageFormat::Png)
                        .map_err(|e| e.to_string())?;
                    helpers::write_image_png(&cfg, &png_buf)
                }
                Err(e) => Err(format!("剪贴板中没有图片：{}", e)),
            }
        }
        "pasteImageFile" => helpers::save_image_data(&cfg, arg(&args, 0)),
        "listTemplates" => Ok(helpers::list_templates()),
        "openTemplateFolder" => {
            let dir = helpers::open_template_folder();
            if let Some(dir_str) = dir.as_str() { let _ = std::process::Command::new("explorer").arg(dir_str).spawn(); }
            Ok(dir)
        }
        "checkUpdate" => Ok(helpers::check_update(&cfg)),
        "checkPublish" => Ok(helpers::check_publish(&cfg)),
        "scanPublishChanges" => helpers::scan_changes(&cfg, arg(&args, 0).get("syncSidebar").and_then(Value::as_bool).unwrap_or(false)),
        "getPublishDiff" => helpers::get_publish_diff(&cfg, arg(&args, 0)),
        "publish" => helpers::publish_file(&cfg, &arg_str(&args, 0), &arg_str(&args, 1)),
        "publishBatch" => {
            let selections = arg(&args, 0).as_array().cloned().unwrap_or_default();
            helpers::publish_batch(&cfg, &selections)
        }
        "revertPublishChange" => helpers::revert_change(&cfg, arg(&args, 0)),
        "confirmClose" => Ok(json!(true)),
        _ => Ok(Value::Null),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // 已有实例时聚焦已有窗口，不新开
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![api_call])
        .setup(|app| {
            // 系统托盘图标
            let show_item = MenuItem::with_id(app, "show", "显示窗口", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("知序")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                })
                .build(app)?;

            // 关闭窗口时最小化到托盘，不退出
            let app_handle = app.handle().clone();
            if let Some(win) = app.get_webview_window("main") {
                win.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = app_handle.get_webview_window("main").map(|w| w.hide());
                    }
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    // 回归：新建文件保存到工作区外的目录时，经 chooseSaveDir 授权后应可访问。
    #[test]
    fn granted_directory_allows_external_path() {
        let cfg = json!({ "lastWorkspace": "C:/ws" });
        let state = AppState::default();
        let external = "C:/other/new-note.md";

        // 未授权 → 拒绝
        assert!(allowed_path(external, &cfg, &state).is_err());

        // 用户经对话框选择该目录 → 授权后可访问
        grant_path(&state, "C:/other/new-note.md");
        assert!(allowed_path(external, &cfg, &state).is_ok());
    }

    // 前缀边界：C:/ws-evil 不能借 C:/ws 之名绕过；授权路径也不能被前缀蒙混。
    #[test]
    fn allowed_path_rejects_prefix_siblings() {
        let cfg = json!({ "lastWorkspace": "C:/ws" });
        let state = AppState::default();
        assert!(allowed_path("C:/ws-evil/secret.md", &cfg, &state).is_err());
        assert!(allowed_path("C:/ws/note.md", &cfg, &state).is_ok());
    }

    // 快照上限：按 filePath 分组，每组只保留最近 limit 个，且不影响其他文档。
    #[test]
    fn prune_history_keeps_newest_per_file() {
        let tmp = std::env::temp_dir().join(format!("zhixu-prune-test-{}", uid()));
        fs::create_dir_all(&tmp).unwrap();
        let write = |name: &str, fp: &str, stamp: u64| {
            fs::write(tmp.join(format!("{}.json", name)),
                serde_json::to_string(&json!({ "filePath": fp, "createdAt": stamp, "content": "x" })).unwrap()).unwrap();
        };
        // a.md 有 4 个快照，b.md 有 2 个
        for i in 0..4 { write(&format!("a{}", i), "C:/ws/a.md", 100 + i); }
        for i in 0..2 { write(&format!("b{}", i), "C:/ws/b.md", 200 + i); }

        prune_history(&tmp, 2);

        let count = |fp: &str| -> usize {
            fs::read_dir(&tmp).unwrap().flatten().filter(|e| {
                fs::read_to_string(e.path()).ok()
                    .and_then(|t| serde_json::from_str::<Value>(&t).ok())
                    .and_then(|v| v.get("filePath").and_then(Value::as_str).map(|s| s == fp).or(Some(false)))
                    .unwrap_or(false)
            }).count()
        };
        assert_eq!(count("C:/ws/a.md"), 2, "a.md 应只保留最近 2 个快照");
        assert_eq!(count("C:/ws/b.md"), 2, "b.md 未超限应全部保留");
        // 保留的应是时间戳最新的两个（stamp=102,103）
        let kept_stamps: Vec<u64> = fs::read_dir(&tmp).unwrap().flatten().filter_map(|e| {
            let v: Value = serde_json::from_str(&fs::read_to_string(e.path()).ok()?).ok()?;
            if v.get("filePath").and_then(Value::as_str) == Some("C:/ws/a.md") {
                Some(v.get("createdAt").and_then(Value::as_u64).unwrap_or(0))
            } else { None }
        }).collect();
        assert!(kept_stamps.contains(&102) && kept_stamps.contains(&103), "应保留最新快照，实际 {:?}", kept_stamps);
        assert!(!kept_stamps.contains(&100) && !kept_stamps.contains(&101), "应删除最旧快照");

        fs::remove_dir_all(&tmp).unwrap();
    }
}



