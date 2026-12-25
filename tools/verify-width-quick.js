// 验证：预览标题栏快捷宽度下拉 —— 即时生效、持久化、与设置面板双向同步
const { chromium } = require('playwright');
const path = require('path');

const URL = 'file://' + path.resolve(__dirname, '../src/renderer/index.html');
let pass = 0, fail = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`);
  ok ? pass++ : fail++;
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // localStorage 模拟磁盘配置，reload 后仍在
  await page.addInitScript(() => {
    const cfg = JSON.parse(localStorage.getItem('__cfg') || 'null') || { editor: { viewMode: 'preview' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const a = (payload && payload.args) || [];
        const t = {
          getConfig: () => cfg,
          saveConfig: () => { Object.assign(cfg, a[0] || {}); localStorage.setItem('__cfg', JSON.stringify(cfg)); return cfg; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          saveGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '# 标题\n正文',
          getWorkspace: () => '', checkForUpdates: () => ({ available: false })
        };
        return Promise.resolve(t[n] ? t[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {} }) }
    };
  });

  await page.goto(URL);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(300);

  const cssVar = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--preview-max-width').trim());
  const quickVal = () => page.getAttribute('#previewWidthQuick', 'data-value');
  const setQuick = async (v) => { await page.click('#previewWidthQuick .custom-select-trigger'); await page.click('#previewWidthQuick .custom-select-menu button[data-value="'+v+'"]'); await page.waitForTimeout(200); };
  const openSettings = async () => {
    await page.click('[data-cmd="settings"]');
    await page.waitForTimeout(200);
    await page.click('.settings-nav-item[data-nav="editor"]');
  };

  // 1) 默认 760
  check('默认快捷下拉为 760', (await quickVal()) === '760', await quickVal());
  check('默认限宽变量 760px', (await cssVar()) === '760px', await cssVar());

  // 2) 切到 1200：即时生效 + 持久化
  await setQuick('1200');
  check('切到 1200 即时生效', (await cssVar()) === '1200px', await cssVar());
  check('配置已写入 1200', JSON.parse(await page.evaluate(() => localStorage.getItem('__cfg'))).editor.previewWidth === 1200);

  // 3) 设置面板同步显示 1200
  await openSettings();
  check('设置面板预置同步 1200', (await page.inputValue('#previewWidthPreset')) === '1200', await page.inputValue('#previewWidthPreset'));
  check('设置面板自定义框为空', (await page.inputValue('#previewWidthCustom')) === '');
  await page.click('#btnSettingsCancel');

  // 4) 设置面板改为自定义 980 并保存：快捷下拉应显示 custom/980px
  await openSettings();
  await page.fill('#previewWidthCustom', '980');
  await page.waitForTimeout(100);
  check('填自定义后预置切到 custom', (await page.inputValue('#previewWidthPreset')) === 'custom');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(250);
  check('自定义 980 即时生效', (await cssVar()) === '980px', await cssVar());
  check('快捷下拉显示自定义档', (await quickVal()) === 'custom', await quickVal());
  const customText = await page.evaluate(() => document.querySelector('#previewWidthQuick .custom-select-menu button[data-value="custom"] span')?.textContent);
  check('自定义档文字为 980px', customText === '980px', customText);

  // 5) 切到铺满
  await setQuick('0');
  check('铺满即时生效', (await cssVar()) === '100%', await cssVar());
  check('铺满已持久化', JSON.parse(await page.evaluate(() => localStorage.getItem('__cfg'))).editor.previewWidth === 0);

  // 6) reload 恢复
  await page.reload();
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(250);
  check('重启后快捷下拉恢复铺满', (await quickVal()) === '0', await quickVal());
  check('重启后限宽仍铺满', (await cssVar()) === '100%', await cssVar());

  // 7) 切回预置档，确认自定义 option 不影响
  await setQuick('900');
  check('切回预置 900 正常', (await cssVar()) === '900px' && (await quickVal()) === '900');

  check('无页面错误', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
