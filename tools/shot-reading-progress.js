// 生成方案 B 进度线效果截图（仅预览模式，滚动到约 40%）
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const b = await chromium.launch({ headless: false });
  const p = await b.newPage({ viewport: { width: 1200, height: 760 } });
  await p.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = { getConfig: () => ({ editor: { viewMode: 'preview', theme: 'light' }, workspace: 'C:/ws' }), restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }) };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } }, event: { listen: () => Promise.resolve(() => {}) }, window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) } };
  });
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await p.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: Array.from({ length: 40 }, (_, i) => '## 第 ' + (i + 1) + ' 章\n\n这里是第 ' + (i + 1) + ' 章的正文内容，用来展示顶部进度线的效果。\n').join('\n') } });
  });
  await p.click('#btnRefreshPreview');
  await p.evaluate(() => { document.body.className = 'mode-preview rail-active theme-light'; });
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    const pv = document.getElementById('preview');
    pv.scrollTop = (pv.scrollHeight - pv.clientHeight) * 0.4;
  });
  await p.waitForTimeout(200);
  const r = await p.evaluate(() => {
    const head = document.querySelector('.preview-pane > .pane-head').getBoundingClientRect();
    return { x: head.x, y: head.y, w: head.width };
  });
  await p.screenshot({ path: path.resolve(__dirname, 'reading-progress-head.png'), clip: { x: r.x, y: r.y, width: r.w, height: 90 } });
  console.log('saved reading-progress.png');
  await b.close();
})();
