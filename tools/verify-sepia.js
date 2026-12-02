// 验证三态主题循环（亮 → 暗 → HBuilderX 绿柔）、样式变量与持久化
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
            getConfig: () => config,
            restoreWorkspace: () => 'C:/ws',
            getTree: () => [],
            getGithubConfig: () => null,
            saveGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => '',
            getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }),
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

  const themeState = () => page.evaluate(() => {
    const body = document.body;
    const cs = getComputedStyle(body);
    return {
      light: body.classList.contains('theme-light'),
      dark: body.classList.contains('theme-dark'),
      sepia: body.classList.contains('theme-sepia'),
      paperSolid: cs.getPropertyValue('--paper-solid').trim(),
      text: cs.getPropertyValue('--text').trim(),
      title: document.getElementById('btnToggleTheme').title,
    };
  });

  let s = await themeState();
  check('初始为亮色', !s.dark && !s.sepia, JSON.stringify(s));

  await page.click('#btnToggleTheme');
  await page.waitForTimeout(120);
  s = await themeState();
  check('第一次点击切到暗色', s.dark && !s.sepia, JSON.stringify(s));
  check('暗色按钮提示切绿柔', s.title.indexOf('绿柔') >= 0, s.title);

  await page.click('#btnToggleTheme');
  await page.waitForTimeout(120);
  s = await themeState();
  check('第二次点击切到绿柔', s.sepia && !s.dark, JSON.stringify(s));
  check('绿柔阅读区为 HBuilderX 底色', s.paperSolid === '#faf6e6', s.paperSolid);
  check('绿柔文字为深墨绿', s.text === '#2e3b32', s.text);
  check('绿柔按钮提示切亮色', s.title.indexOf('亮色') >= 0, s.title);

  await page.click('#btnToggleTheme');
  await page.waitForTimeout(120);
  s = await themeState();
  check('第三次点击回到亮色', !s.dark && !s.sepia, JSON.stringify(s));

  // 切到绿柔后刷新，验证持久化
  await page.click('#btnToggleTheme');
  await page.click('#btnToggleTheme');
  await page.waitForTimeout(120);
  check('刷新前为绿柔', (await themeState()).sepia);
  await page.reload();
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  s = await themeState();
  check('重启后恢复绿柔主题', s.sepia && !s.dark, JSON.stringify(s));

  check('无页面错误', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
