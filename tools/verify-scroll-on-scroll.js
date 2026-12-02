// 验证全局滚动条：极淡常驻 + 靠右显形 + 滚动显形 + 三主题
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

const LONG = Array.from({ length: 80 }, (_, i) => `## 第 ${i + 1} 节\n\n这是一段用于撑出滚动高度的正文内容 ${i + 1}。`).join('\n\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.addInitScript(() => {
    let config = JSON.parse(localStorage.getItem('__mockConfig') || 'null') || {
      editor: { viewMode: 'preview', theme: 'light' }, workspace: 'C:/ws',
    };
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const a = (payload && payload.args) || [];
          if (n === 'saveConfig') {
            config = { ...config, ...(a[0] || {}) };
            localStorage.setItem('__mockConfig', JSON.stringify(config));
            return Promise.resolve(config);
          }
          const table = {
            getConfig: () => config, restoreWorkspace: () => 'C:/ws', getTree: () => [],
            getGithubConfig: () => null, saveGithubConfig: () => null, listRecentFiles: () => [],
            readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((text) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  }, LONG);
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(300);

  const previewThumb = () => page.evaluate(() => getComputedStyle(document.getElementById('preview'), '::-webkit-scrollbar-thumb').backgroundColor);
  const rect = () => page.evaluate(() => {
    const r = document.getElementById('preview').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });

  // 1) 极淡常驻：静止时滑块清晰可见（可抓可拖）（可点可拖）
  await page.mouse.move(500, 300);
  await page.waitForTimeout(350);
  let thumb = await previewThumb();
  check('静止时滑块清晰可见（可抓可拖）', thumb !== 'rgba(0, 0, 0, 0)' && thumb.includes('0.32'), thumb);

  // 2) 鼠标靠近右缘：清晰显形
  const r = await rect();
  await page.mouse.move(r.x + r.w - 6, r.y + r.h / 2);
  await page.waitForTimeout(350);
  thumb = await previewThumb();
  const edgeOn = await page.evaluate(() => document.getElementById('preview').classList.contains('scroll-edge-hover'));
  check('靠近右缘加 scroll-edge-hover', edgeOn);
  check('靠近右缘滑块加深', thumb.includes('0.5'), thumb);

  // 3) 鼠标离开右缘：恢复极淡
  await page.mouse.move(500, 300);
  await page.waitForTimeout(350);
  thumb = await previewThumb();
  check('离开右缘恢复极淡', thumb.includes('0.32'), thumb);

  // 4) 滚动显形 + 停手淡出回极淡
  await page.evaluate(() => { document.getElementById('preview').scrollTop = 400; });
  await page.waitForTimeout(60);
  thumb = await previewThumb();
  check('滚动时滑块清晰', thumb.includes('0.5'), thumb);
  await page.waitForTimeout(850);
  thumb = await previewThumb();
  check('停手后回到常驻可见', thumb.includes('0.32'), thumb);

  // 5) 三主题下极淡常驻
  await page.click('#btnToggleTheme');
  await page.waitForTimeout(150);
  await page.mouse.move(500, 300);
  await page.waitForTimeout(350);
  thumb = await previewThumb();
  check('暗色滑块常驻可见', thumb.includes('0.34'), thumb);

  await page.click('#btnToggleTheme');
  await page.waitForTimeout(150);
  await page.mouse.move(500, 300);
  await page.waitForTimeout(350);
  thumb = await previewThumb();
  check('绿柔滑块常驻可见', thumb.includes('0.32'), thumb);

  check('无页面错误', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
