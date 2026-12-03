# 知序

[![Release](https://img.shields.io/github/v/release/DOIT008/zhixu?label=release&color=2e7d5b)](https://github.com/DOIT008/zhixu/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-blue)](https://github.com/DOIT008/zhixu/releases)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

> 一款现代、克制的桌面 Markdown 编辑器。写作、预览、发布，一个窗口全部搞定。

知序（Zhixu）是基于 **Tauri v2** 的 Windows 桌面 Markdown 编辑器。它把本地工作区、语雀式排版工具栏、实时预览、VitePress 兼容渲染和可选的 GitHub 发布流程整合在一起，界面采用磨砂玻璃窗口质感，不依赖网络即可离线写作。

![知序主界面](docs/screenshots/01-main.png)

---

## 为什么选知序

- **所见即所得的排版**：语雀风格工具栏，粗斜体、颜色、高亮、对齐、列表、表格、代码块一键插入，写的是通用 Markdown / 内联 HTML，换任何编辑器都能打开。
- **为 VitePress 而生**：内置常用 VitePress 语法预览（容器、代码组、Frontmatter、`[[toc]]`、行高亮等），并能在发布时自动同步站点侧边栏。
- **发布前先看清楚**：Git blob 精确对比远端差异，逐文件查看 diff、勾选要发布的内容，再一次性提交并触发 Actions。发布后可直接打开线上站点。
- **写作体验的细节**：CodeMirror 6 编辑内核、通用代码高亮、多标签、大纲与目录导轨、查找替换、版本快照、草稿恢复、命令面板、写作统计、关系图谱、暗色与情绪主题、常用格式快捷键。
- **磨砂玻璃窗口**：标题栏、工具栏、目录区、状态栏走系统 Acrylic（回退 Mica）磨砂材质，壁纸色彩自然透出；编辑区与预览区保持实色，长时间阅读不刺眼。
- **完全离线**：Markdown 渲染、语法高亮、KaTeX 公式字体全部内置，不联网也能完整写作与预览。

---

## 下载

Windows x64 用户可直接使用编译好的安装包，无需配置 Node.js / Rust 环境：

| 版本 | 文件 | 说明 |
| --- | --- | --- |
| 最新 | [Releases 页面](https://github.com/DOIT008/zhixu/releases/latest) | 正式版安装包，含更新说明 |
| v1.1.0 | `zhixu-1.1.0-x64-setup.exe` | NSIS 安装程序，可自定义安装目录 |
| v1.1.0 | `zhixu-1.1.0-x64-portable.exe` | 免安装便携版，双击即用（单文件，约 24MB） |

也可直接下载：

```text
https://github.com/DOIT008/zhixu/releases/download/v1.1.0/zhixu-1.1.0-x64-setup.exe
```

> 应用未做代码签名，首次运行可能触发 Windows SmartScreen 提示，选择「仍要运行」即可。

---

## 本地开发与打包

### 环境要求

- Node.js 18+（推荐 20 / 22）
- Rust 工具链（通过 [rustup](https://rustup.rs/) 安装，`cargo` 需在 PATH 中）
- Windows 10 / 11（目标产物为 x64）
- Windows 10 需安装 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

### 安装依赖并启动

```bash
cd markdown-studio
npm install
npm run tauri:dev
```

### 打包 Windows 安装包

```bash
npm run tauri:build
```

产物位置：

```text
src-tauri/target/release/bundle/nsis/zhixu_1.1.0_x64-setup.exe
```

> 若 `cargo` 不在 PATH，先执行 `export PATH="$HOME/.cargo/bin:$PATH"`（Git Bash）再打包。
> 前端改动只需 `npm run tauri:build`；Tauri 会自动嵌入 `src/renderer` 资源。

---

## 界面一览

### 紧凑菜单

标题栏的 `☰` 按钮收纳了全部功能，两级结构：`菜单 → 分类 → 动作`，顶部搜索框可直接过滤所有命令。下拉菜单为实色底，保证在磨砂窗口上仍然清晰易读。

![紧凑菜单](docs/screenshots/02-menu.png)

### 暗色主题

工具栏一键切换明暗，状态栏的情绪色入口提供清晨 / 白昼 / 黄昏 / 夜间四套主题，强调色会同步到目录导轨、选中态与各类标记。

![暗色主题](docs/screenshots/03-dark.png)

---

## 功能说明

### 1. 工作区与文件

- 选择任意本地文件夹作为工作区，目录树自动忽略 `.git`、`node_modules`、`dist` 等目录。
- 目录树右键：新建文件 / 文件夹、重命名、删除到回收站（可恢复、二次确认）、在资源管理器中打开。
- 全局搜索（`Ctrl+Shift+F`）：按文件分组展示匹配行，点击结果跳转并高亮；支持正则、区分大小写、上下文。
- 多标签：同时打开多个文档，每个标签独立保存光标、滚动位置与撤销历史；`Ctrl+W` 关闭、`Ctrl+Tab` 切换。
- PDF 导出：把预览渲染结果导出为 A4 PDF，含页码与中文字体。
- 所有读写都经过工作区边界校验，阻止 `../` 越权访问。

### 2. 编辑与排版

- 语雀式工具栏：标题 / 正文、字号、粗体、斜体、删除线、下划线、文字颜色、高亮、对齐、列表、任务列表、链接、引用、图片、代码、表格、缩进等。
- 常用格式快捷键：粗体 / 斜体 / 下划线 / 删除线 / 高亮 / 行内代码 / 链接 / 列表 / 引用，见下方快捷键表。
- 颜色与高亮写入**通用内联 HTML**（`<span style="color:…">`、`<mark>`），任何 Markdown 软件都能正确显示；早期自研语法仍兼容，发布时自动转换。
- 操作级撤销 / 重做：连续打字合并为一步，撤销时精确恢复光标位置。格式刷、清除格式、智能续列表、任务列表点击回写源文件。
- 查找替换（`Ctrl+F` / `Ctrl+H`）：支持正则、全字匹配、逐个 / 全部替换（`$1` 反向引用）。
- 上标 / 下标 / 行内公式 / 公式块（KaTeX，按需加载）。
- 自动保存、本地版本快照（最多 40 份）与草稿恢复，避免崩溃丢失内容。

### 3. 视图与导航

- 三种视图循环：分屏 / 仅编辑 / 仅预览；分屏可拖拽调整宽度，比例与侧栏折叠状态都会持久化。
- 预览区右侧**目录导轨**：悬浮章节时横线平滑延长并显示标题，点击跳转到对应章节，选中态跟随主题色；原生滚动条可拖动。
- 大纲面板按标题层级导航，点击跳转编辑区与预览；`Ctrl+K` 命令面板直达任意功能。
- 写作统计（字数、行数、阅读时长）、文档关系图谱（缩放 / 拖拽 / 筛选）、语法演练场。
- 窄窗口下工具栏自动收纳溢出图标，发布、主题等高频按钮固定保留。

### 4. VitePress 兼容预览

预览渲染器覆盖常见 VitePress / GitHub 语法子集：

- Frontmatter 隐藏、自定义容器（`::: tip/info/warning/danger/details`）、代码组、代码块标题与行高亮。
- 多语言代码高亮（JS/TS、Python、Vue、CSS、JSON、Bash、SQL、Go、Rust 等），Shiki 空闲时异步增强，不阻塞首屏；内置 JetBrains Maple Mono 字体。
- `[[toc]]` 目录、标题锚点（含 `{#id}` 自定义）、GitHub Alerts、Emoji 缩写、`::: raw` 容器。

> 预览覆盖的是 Markdown It / VitePress 常见语法子集，不执行 Vue 组件编译；目标站点需保留相应主题配置。

### 5. 发布到 GitHub / VitePress

1. 在「发布 → GitHub 发布设置」填写 Owner、仓库名、分支、Token（需 `repo` 权限，触发 Actions 需 `workflow`）、目标目录与 Workflow 文件。
2. Token 在 Windows 上加密存储；**请勿将含 Token 的配置提交到公共仓库**。
3. 点击工具栏的**发布图标**（或 `Ctrl+Shift+P`）：应用用 Git blob SHA 精确对比远端，列出修改 / 新增 / 删除文件。
4. 展开逐行 diff 确认，勾选要发布的文件，一次提交完成并触发 `workflow_dispatch`；发布完成后提示可直接打开线上站点。
5. 发布前体检会检查图片落地、死链与 sidebar 配置；侧边栏的新增 / 删除 / 改名 / 移动会同步到 `.vitepress/config.mts`。

也支持保存后单文件静默发布（自动发布开关），两种方式共用同一套语法转换规则。

---

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl/Cmd + S` | 保存 |
| `Ctrl/Cmd + Shift + F` | 全局文档搜索 |
| `Ctrl + F` / `Ctrl + H` | 查找 / 替换 |
| `Ctrl + K` | 命令面板 |
| `Ctrl + Shift + P` | 预览变更并发布 |
| `Ctrl + W` / `Ctrl + Tab` | 关闭 / 切换标签 |
| `Ctrl + B` / `Ctrl + I` / `Ctrl + U` | 粗体 / 斜体 / 下划线 |
| `Ctrl + Shift + X` / `H` / `C` | 删除线 / 高亮 / 行内代码 |
| `Ctrl + L` | 插入链接 |
| `Ctrl + Shift + 7` / `8` | 有序 / 无序列表 |
| `Ctrl + Shift + Q` | 引用 |
| `Ctrl + Z` / `Ctrl + Shift + Z` / `Ctrl + Y` | 撤销 / 重做 |
| `Ctrl + ]` / `Ctrl + [` | 增加 / 减少缩进 |

---

## 项目结构

```text
markdown-studio/
├── package.json                  # 依赖与脚本（tauri:dev / tauri:build）
├── src-tauri/
│   ├── tauri.conf.json           # 窗口、打包配置
│   ├── capabilities/default.json # 权限（含 set-effects）
│   ├── icons/                    # 应用图标
│   └── src/
│       ├── main.rs               # 入口
│       ├── lib.rs                # Tauri 命令注册与业务逻辑
│       └── helpers.rs            # 文件系统 / GitHub / VitePress 等实现
├── src/renderer/
│   ├── index.html                # 界面结构
│   ├── styles.css                # 布局、主题、窗口材质
│   ├── app.js                    # 界面交互与业务逻辑
│   ├── cm-bridge.js              # CodeMirror 6 桥接、高亮、成对输入
│   ├── markdown.js               # 轻量 Markdown → HTML 渲染
│   ├── tauri-bridge.js           # Tauri IPC 封装（含窗口材质）
│   ├── vendor/                   # 本地 JS 依赖
│   └── assets/                   # 字体、KaTeX 资源
├── tools/                        # 回归验证与截图脚本
└── docs/screenshots/             # README 界面截图
```

---

## 常见问题

| 场景 | 处理 |
| --- | --- |
| GitHub Token 失效 / 发布 401 | 重新生成带 `repo`（及 `workflow`）权限的 PAT，填入发布设置 |
| 打包失败提示找不到 cargo | 把 `$HOME/.cargo/bin` 加入 PATH 后重试 |
| exe 触发 SmartScreen | 应用未签名；说明来源后选择仍要运行，或自行用代码签名证书签名 |
| 窗口没有磨砂效果 | 确认 Windows 版本支持 Acrylic / Mica；系统关闭透明效果时会自动降级 |
| 发布后图片丢失 / 死链 | 用「发布前体检」检查图片映射与链接，确认资源落在 VitePress `public` 目录 |
| 改了文档名或移动目录后站点链接失效 | 发布流程会同步更新 sidebar 与链接映射 |

---

## 许可证

MIT
