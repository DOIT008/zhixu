// 验证字号/行高控件：常驻名称标签、选项说明、切换值后标签不被覆盖
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.addInitScript(() => {
    let config = JSON.parse(localStorage.getItem('__mockConfig') || 'null') || {
      editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws',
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
  // 书案工作台把字号/行高收进「格式」下拉，交互前先展开
  const openFormat = () => page.evaluate(() => {
    const wrap = document.querySelector('.wow-dropdown:has(#sizeSelect)');
    if (wrap && !wrap.classList.contains('open')) wrap.querySelector('.wow-drop-trigger')?.click();
  });

  const state = () => page.evaluate(() => ({
    sizeCap: document.querySelector('#sizeSelect .cs-cap')?.textContent.trim(),
    sizeVal: document.querySelector('#sizeSelect .custom-select-label')?.textContent.trim(),
    lineCap: document.querySelector('#lineHeightSelect .cs-cap')?.textContent.trim(),
    lineVal: document.querySelector('#lineHeightSelect .custom-select-label')?.textContent.trim(),
    lineTitle: document.querySelector('#lineHeightSelect')?.title,
    lineHints: Array.from(document.querySelectorAll('#lineHeightSelect .custom-select-menu button small')).map(el => el.textContent.trim()),
  }));

  let s = await state();
  check('字号控件常驻「字号」标签', s.sizeCap === '字号', s.sizeCap);
  check('字号数值正常显示', s.sizeVal === '15px', s.sizeVal);
  check('行高控件常驻「行高」标签', s.lineCap === '行高', s.lineCap);
  check('行高数值正常显示', s.lineVal === '2', s.lineVal);
  check('行高 title 含倍数说明', s.lineTitle.includes('倍数'), s.lineTitle);
  check('行高 7 个选项都有说明', s.lineHints.length === 7, JSON.stringify(s.lineHints));

  // 切换字号：标签不能被覆盖
  await openFormat();
  await page.click('#sizeSelect .custom-select-trigger');
  await page.click('#sizeSelect .custom-select-menu button[data-value="20"]');
  await page.waitForTimeout(120);
  s = await state();
  check('切换字号后标签仍在', s.sizeCap === '字号', s.sizeCap);
  check('切换字号后数值更新', s.sizeVal === '20px', s.sizeVal);

  // 切换行高：标签不能被覆盖
  await openFormat();
  await page.click('#lineHeightSelect .custom-select-trigger');
  await page.click('#lineHeightSelect .custom-select-menu button[data-value="1.5"]');
  await page.waitForTimeout(120);
  s = await state();
  check('切换行高后标签仍在', s.lineCap === '行高', s.lineCap);
  check('切换行高后数值更新', s.lineVal === '1.5', s.lineVal);

  check('无页面错误', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
