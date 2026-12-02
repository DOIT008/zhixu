// 验证任务列表勾选框：对勾为纯白，三主题下一致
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
            restoreWorkspace: () => 'C:/ws', getTree: () => [],
            getGithubConfig: () => null, saveGithubConfig: () => null,
            listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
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
  await page.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: '- [x] 已完成任务\n- [ ] 未完成任务\n' } });
  });
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(300);

  const style = () => page.evaluate(() => {
    const box = document.querySelector('.markdown-body li.task input[type="checkbox"]');
    if (!box) return null;
    const cs = getComputedStyle(box);
    const after = getComputedStyle(box, '::after');
    return {
      appearance: cs.appearance,
      checkedBg: cs.backgroundColor,
      border: cs.borderTopColor,
      checkColor: after.borderRightColor,
      checkWidth: after.borderRightWidth,
    };
  });

  let s = await style();
  check('任务勾选框已找到', !!s, JSON.stringify(s));
  check('禁用原生外观（自绘）', s && s.appearance === 'none', s && s.appearance);
  check('对勾为纯白 #fff', s && s.checkColor === 'rgb(255, 255, 255)', s && s.checkColor);
  check('对勾线宽 2px', s && s.checkWidth === '2px', s && s.checkWidth);
  check('勾选框有品牌底色', s && s.checkedBg !== 'rgba(0, 0, 0, 0)', s && s.checkedBg);

  // 暗色
  await page.click('#btnToggleTheme');
  await page.waitForTimeout(150);
  s = await style();
  check('暗色下对勾仍为纯白', s && s.checkColor === 'rgb(255, 255, 255)', s && s.checkColor);

  // 绿柔
  await page.click('#btnToggleTheme');
  await page.waitForTimeout(150);
  s = await style();
  check('绿柔下对勾仍为纯白', s && s.checkColor === 'rgb(255, 255, 255)', s && s.checkColor);

  check('无页面错误', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
