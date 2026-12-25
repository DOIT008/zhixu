// 实机效果图：新版设置面板（左侧分类导航 + 右侧分组卡片）
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'acrylic', previewWidth: 760, readingStyle: 'scroll', autoSave: true, autoSaveDelay: 30 },
    workspace: 'E:\\知识库\\threejs-kbdocs',
    github: {
      owner: 'DOIT008', repo: 'threejs-kbdocs', branch: 'main', pathPrefix: 'docs',
      workflow: 'deploy.yml', workflowRef: '', commitTemplate: 'docs: update {file}',
      siteUrl: '', autoPublish: true, convertSyntax: true,
    },
    update: { repo: 'DOIT008/yuque-kb', enabled: true },
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const table = {
        getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        getGithubConfig: () => config.github, getWorkspace: () => config.workspace,
        restoreWorkspace: () => config.workspace, getTree: () => [],
        listRecentFiles: () => [], readFile: () => '', getWallpaperTint: () => null,
        listDrafts: () => [], checkForUpdates: () => ({ available: false }),
        getHistory: () => [], searchDocuments: () => [],
      };
      return Promise.resolve(table[n] ? table[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

const VIEWS = [
  ['general', '通用', '常规与窗口材质：开关改为拨动式，说明退阶到标题下方，行距舒展'],
  ['reading', '阅读风格', '单字体族四套书刊风格 + 纸张装饰与藏书印开关'],
  ['publish', 'GitHub 发布', '两列字段网格化、Token 与连接测试并排，卡片分组承载'],
  ['search', '搜索过滤', '输入「宽度」即时筛选并设置到对应分类，减少翻找'],
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const shots = [];

  for (const [key, title, note] of VIEWS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
    await page.addInitScript(INIT);
    await page.goto(url);
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.evaluate(async (k) => {
      document.querySelector('[data-cmd="settings"]')?.click();
      await new Promise(r => setTimeout(r, 300));
      if (k === 'search') {
        const s = document.getElementById('settingsSearch');
        s.value = '宽度';
        s.dispatchEvent(new Event('input'));
      } else {
        document.querySelector(`.settings-nav-item[data-nav="${k}"]`)?.click();
      }
    }, key);
    await page.waitForTimeout(300);
    const png = path.join(__dirname, `settings-${key}.png`);
    await page.screenshot({ path: png });
    shots.push({ title, note, png });
    await page.close();
  }

  const cards = shots.map(s => `
    <section class="row">
      <div class="label"><h4>${s.title}</h4><p>${s.note}</p></div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    body { margin: 0; padding: 24px 30px 32px; background: #e9eef4; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
    h1 { font-size: 20px; margin: 0 0 5px; }
    p.lead { margin: 0 0 18px; color: #64748b; font-size: 12.5px; }
    .row { display: grid; grid-template-columns: 220px 1fr; gap: 18px; align-items: start; background: #fff; border: 1px solid #dde4ed; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; }
    .label h4 { margin: 0 0 6px; font-size: 14px; }
    .label p { margin: 0; font-size: 12px; line-height: 1.7; color: #64748b; }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>知序 · 新版设置面板（已落地正式代码）</h1>
    <p class="lead">左侧分类导航 + 右侧分组卡片；标题与说明同族退阶、控件右对齐、拨动式开关、搜索即时过滤。以下为真实运行界面。</p>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'settings-redesign-final.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'settings-redesign-final.png'), fullPage: true });
  await b2.close();
  await browser.close();
  console.log('settings shot done');
})();
