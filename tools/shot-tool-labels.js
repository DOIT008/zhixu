// 生成工具栏字号/行高标签截图（收起 + 行高展开）
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 520 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' };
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
  });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(300);

  // 截取整个工具栏（字号 + 行高所在区域）
  const bar = page.locator('.toolbar').first();
  await bar.screenshot({ path: path.resolve(__dirname, 'tool-labels.png') });
  await page.click('#lineHeightSelect .custom-select-trigger');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.resolve(__dirname, 'tool-labels-open.png'), clip: { x: 0, y: 0, width: 900, height: 460 } });
  console.log('saved tool-labels.png / tool-labels-open.png');
  await browser.close();
})();
