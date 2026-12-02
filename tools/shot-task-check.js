// 生成任务列表勾选框效果截图
const { chromium } = require('playwright');
const path = require('path');

const SAMPLE = [
  '- [x] 是否为天然气稀薄燃烧技术',
  '- [x] 添加“国六”排放阶段选项',
  '- [ ] 未完成的任务项',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 760, height: 320 }, deviceScaleFactor: 2 });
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
  }, SAMPLE);
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((text) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  }, SAMPLE);
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(500);
  const preview = page.locator('#preview');
  await preview.screenshot({ path: path.resolve(__dirname, 'task-check-white.png') });
  console.log('saved task-check-white.png');
  await browser.close();
})();
