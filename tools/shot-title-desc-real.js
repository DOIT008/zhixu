// 用真实界面渲染 6 套「标题 + 下方说明文字」方案，输出放大特写效果图
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'split', theme: 'light' },
    workspace: '',
    github: { owner: 'DOIT008', repo: 'zhixu', branch: 'main', pathPrefix: 'docs', workflow: 'deploy.yml' },
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const table = {
        getConfig: () => config,
        saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        restoreWorkspace: () => null,
        getTree: () => [],
        getGithubConfig: () => config.github,
        listRecentFiles: () => [],
        readFile: () => '',
        getWorkspace: () => '',
        getWallpaperTint: () => null,
        listDrafts: () => [],
        checkForUpdates: () => ({ available: false }),
        getHistory: () => [],
        searchDocuments: () => [],
      };
      return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

// 6 套方案：只覆盖 .modal-head 的标题与说明文字
const VARIANTS = {
  A: { title: '现状（对照）', note: '标题 18px/700，说明 13px 灰蓝，只隔 5px', css: '' },
  B: { title: '同族退阶 · 紧贴', note: '说明沿用标题冷灰色相，13.5px / 行高 1.72，与标题只留 4px', css: `
    .modal-head h2 { margin-bottom: 0; }
    .modal-head .desc { margin-top: 4px; font-size: 13.5px; line-height: 1.72; color: #5f6c7f; letter-spacing: .005em; }
    body.theme-dark .modal-head .desc { color: #a3aebd; }
  ` },
  C: { title: '竖线图注', note: '说明左侧 2px 主题色细竖线，形成引文 / 图注感', css: `
    .modal-head .desc { margin-top: 6px; padding-left: 10px; border-left: 2px solid rgba(15,157,104,.55); font-size: 13px; line-height: 1.7; color: #5b6879; }
    body.theme-dark .modal-head .desc { border-left-color: rgba(52,211,153,.55); color: #9aa7b8; }
  ` },
  D: { title: '成组色条', note: '主题色竖条把标题与说明整体包成一组，分组感最强', css: `
    .modal-head > div { border-left: 3px solid rgba(15,157,104,.55); border-radius: 2px; padding-left: 13px; }
    .modal-head .desc { margin-top: 3px; font-size: 13px; line-height: 1.7; color: #5b6879; }
    body.theme-dark .modal-head > div { border-left-color: rgba(52,211,153,.55); }
    body.theme-dark .modal-head .desc { color: #9aa7b8; }
  ` },
  E: { title: '关键词标签行', note: '说明改成小号短词 + 点分隔（需文案能提炼成词，这里示意）', css: `
    .modal-head .desc { margin-top: 7px; font-size: 12px; font-weight: 500; letter-spacing: .06em; line-height: 1.5; color: #5b6879; }
    body.theme-dark .modal-head .desc { color: #9aa7b8; }
  `, rewrite: '编辑偏好<span style="opacity:.45;font-weight:400;letter-spacing:0;margin:0 7px">·</span>GitHub 发布<span style="opacity:.45;font-weight:400;letter-spacing:0;margin:0 7px">·</span>Token 本地加密' },
  F: { title: '柔和底条', note: '说明放进浅灰圆角底条，成为独立图注块，依然同属一张卡', css: `
    .modal-head .desc { margin-top: 8px; padding: 6px 10px 6px 11px; border-radius: 7px; background: rgba(100,116,139,.075); font-size: 13px; line-height: 1.66; color: #56657a; }
    body.theme-dark .modal-head .desc { background: rgba(148,163,184,.10); color: #a0acbb; }
  ` },
};

async function shoot(theme) {
  const browser = await chromium.launch({ headless: true });
  const shots = [];
  const outDir = path.join(__dirname, 'style-shots');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  for (const key of Object.keys(VARIANTS)) {
    const v = VARIANTS[key];
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(INIT);
    await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.waitForTimeout(250);
    await page.click('[data-cmd="settings"]');
    await page.waitForTimeout(300);
    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('theme-dark'));
    if (v.css) await page.addStyleTag({ content: v.css });
    if (v.rewrite) await page.evaluate((html) => { document.querySelector('#settingsModal .modal-head .desc').innerHTML = html; }, v.rewrite);
    await page.waitForTimeout(350);
    const head = await page.$('#settingsModal .modal-head');
    const png = path.join(outDir, `head-${theme}-${key}.png`);
    await head.screenshot({ path: png });
    shots.push({ key, title: v.title, note: v.note, png });
    await page.close();
  }
  await browser.close();

  const dark = theme === 'dark';
  const cards = shots.map(s => `
    <section class="row">
      <div class="label">
        <span class="code">${s.key}</span>
        <div><h4>${s.title}</h4><p>${s.note}</p></div>
      </div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    :root { --page: #eef2f7; --card: #fff; --ink: #0f172a; --soft: #64748b; --line: #e2e8f0; --chip: rgba(100,116,139,.12); }
    .dark { --page: #11151b; --card: #1b2027; --ink: #e5e9f0; --soft: #94a3b8; --line: #2b323c; --chip: rgba(148,163,184,.16); }
    body { margin: 0; padding: 30px 34px 40px; background: var(--page); font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: var(--ink); }
    h1 { font-size: 21px; margin: 0 0 6px; letter-spacing: -.01em; }
    p.lead { margin: 0 0 24px; color: var(--soft); font-size: 13px; line-height: 1.7; }
    .row { display: grid; grid-template-columns: 300px 1fr; gap: 26px; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 20px 24px; margin-bottom: 18px; }
    .label { display: flex; gap: 10px; align-items: flex-start; }
    .code { flex: none; width: 26px; height: 26px; border-radius: 8px; background: var(--chip); display: grid; place-items: center; font-size: 13px; font-weight: 700; margin-top: 2px; }
    .label h4 { margin: 0 0 5px; font-size: 14.5px; }
    .label p { margin: 0; font-size: 12.5px; line-height: 1.65; color: var(--soft); }
    figure { margin: 0; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--page); }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>「标题 + 下方说明文字」6 套方案 · 真实设置弹窗效果图</h1>
    <p class="lead">截图取自软件真实的设置弹窗头部（右上角为原图标位），六张仅改变标题下方说明文字的排版方式，其余完全一致。</p>
    ${cards}
  </body></html>`;
  const outHtml = path.join(__dirname, `title-desc-emph-${theme}.html`);
  fs.writeFileSync(outHtml, html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1.5 });
  await page.setContent(html);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, `title-desc-emph-${theme}.png`), fullPage: true });
  await b2.close();
}

(async () => {
  await shoot('light');
  await shoot('dark');
  console.log('done');
})();
