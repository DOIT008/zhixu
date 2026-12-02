// 生成 HBuilderX 绿柔主题预览截图（与 theme-sepia.png 同布局）
const { chromium } = require('playwright');
const path = require('path');

const SAMPLE = [
  '# HBuilderX 绿柔主题',
  '',
  '这是一段用于观察配色的正文，长时间阅读时淡绿黄底色可以减少冷白刺激。',
  '',
  '> 引用块在绿柔底色上的表现',
  '',
  '```js',
  'const hello = "world";',
  'console.log(hello);',
  '```',
  '',
  '- 列表项一',
  '- 列表项二',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1080, height: 720 }, deviceScaleFactor: 1 });
  await page.addInitScript((sample) => {
    const config = {
      editor: { viewMode: 'split', theme: 'sepia', previewWidth: 760 },
      workspace: 'C:/ws',
    };
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const a = (payload && payload.args) || [];
          const table = {
            getConfig: () => config,
            restoreWorkspace: () => 'C:/ws',
            getTree: () => [],
            getGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => sample,
            getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  }, SAMPLE);

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, SAMPLE);
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.resolve(__dirname, 'theme-sepia.png') });
  console.log('saved theme-sepia.png');
  await browser.close();
})();
