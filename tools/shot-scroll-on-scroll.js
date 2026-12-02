// 生成滚动条三态对比图：静止极淡 / 靠右显形 / 滚动显形
const { chromium } = require('playwright');
const path = require('path');

const LONG = Array.from({ length: 40 }, (_, i) => `## 第 ${i + 1} 节\n\n这是一段用于撑出滚动高度的正文内容 ${i + 1}。`).join('\n\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'preview', theme: 'light' }, workspace: 'C:/ws' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const a = (payload && payload.args) || [];
        const table = { getConfig: () => config, restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }) };
        return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  }, LONG);
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((text) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  }, LONG);
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(1100);

  const r = await page.evaluate(() => {
    const el = document.getElementById('preview');
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const clip = { x: Math.round(r.x + r.w - 40), y: Math.round(r.y), width: 40, height: Math.round(r.h) };

  // 静止极淡
  await page.mouse.move(300, 300);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.resolve(__dirname, 'scroll-idle.png'), clip });

  // 靠右显形
  await page.mouse.move(r.x + r.w - 6, r.y + r.h / 2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.resolve(__dirname, 'scroll-hover.png'), clip });

  // 滚动显形
  await page.evaluate(() => { document.getElementById('preview').scrollTop = 500; });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.resolve(__dirname, 'scroll-active.png'), clip });

  console.log('saved scroll-idle.png / scroll-hover.png / scroll-active.png');
  await browser.close();
})();
