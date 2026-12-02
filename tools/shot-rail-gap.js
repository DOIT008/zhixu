// 截取修复后导轨与滚动条并排效果
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const b = await chromium.launch({ headless: false });
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } });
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
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: Array.from({ length: 30 }, (_, i) => '## 节' + i + '\n\n正文内容 ' + i).join('\n') } });
  });
  await p.click('#btnRefreshPreview');
  await p.evaluate(() => { document.body.className = 'mode-preview rail-active theme-light'; });
  await p.waitForTimeout(400);
  const geo = await p.evaluate(() => {
    const pv = document.getElementById('preview');
    pv.scrollTop = 400;
    const r = pv.getBoundingClientRect();
    return { right: r.right, top: r.top, height: r.height };
  });
  await p.waitForTimeout(60);
  await p.screenshot({ path: path.resolve(__dirname, 'rail-gap-fixed.png'), clip: { x: geo.right - 90, y: geo.top + 40, width: 90, height: 280 } });
  console.log('saved rail-gap-fixed.png');
  await b.close();
})();
