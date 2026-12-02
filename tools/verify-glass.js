// 验证中性磨砂玻璃：框架半透明 + 阅读区实色 + 底雾去彩 + 文字可读
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const table = {
          getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '# 标题\n正文', getWorkspace: () => '',
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(500);

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });
  const colorFog = /167, 243, 208|191, 219, 254|221, 214, 254|254, 231, 214|45, 90, 90|50, 70, 120|80, 55, 110|90, 60, 50/;
  const isSolid = (s) => /^rgb\(/.test(s || '') && !/rgba/.test(s || '');

  const light = await page.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    const before = getComputedStyle(document.body, '::before');
    return {
      beforeBg: before.backgroundImage,
      panelBg: cs('.sidebar').backgroundColor,
      panelFilter: cs('.sidebar').backdropFilter || cs('.sidebar').webkitBackdropFilter,
      editorBg: cs('#editorPane').backgroundColor,
      previewBg: cs('#previewPane').backgroundColor,
      editorFilter: cs('#editorPane').backdropFilter || cs('#editorPane').webkitBackdropFilter,
      titleFilter: cs('.titlebar').backdropFilter || cs('.titlebar').webkitBackdropFilter,
      toolbarFilter: cs('.toolbar').backdropFilter || cs('.toolbar').webkitBackdropFilter,
      statusFilter: cs('.statusbar').backdropFilter || cs('.statusbar').webkitBackdropFilter,
      ink: cs('.markdown-body').color,
    };
  });
  check('底层色雾渐变存在', light.beforeBg && light.beforeBg.includes('gradient'), (light.beforeBg || '').slice(0, 60));
  check('底雾已去除彩色块', !colorFog.test(light.beforeBg), (light.beforeBg || '').slice(0, 90));
  check('框架面板半透明', /rgba\(/.test(light.panelBg) && !/, 1\)/.test(light.panelBg), light.panelBg);
  check('框架面板 backdrop-filter 生效', /blur/.test(light.panelFilter || ''), light.panelFilter);
  check('编辑区实色不透雾', isSolid(light.editorBg), light.editorBg);
  check('预览区实色不透雾', isSolid(light.previewBg), light.previewBg);
  check('阅读区无多余模糊', !/blur/.test(light.editorFilter || ''), light.editorFilter);
  check('顶栏 backdrop-filter 生效', /blur/.test(light.titleFilter || ''), light.titleFilter);
  check('工具栏 backdrop-filter 生效', /blur/.test(light.toolbarFilter || ''), light.toolbarFilter);
  check('状态栏 backdrop-filter 生效', /blur/.test(light.statusFilter || ''), light.statusFilter);
  check('正文墨色为深色(可读)', light.ink === 'rgb(31, 41, 55)' || light.ink === 'rgb(31, 35, 41)', light.ink);

  await page.evaluate(() => document.body.classList.add('theme-dark'));
  await page.waitForTimeout(100);
  const dark = await page.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    return {
      beforeBg: getComputedStyle(document.body, '::before').backgroundImage,
      panelBg: cs('.sidebar').backgroundColor,
      panelFilter: cs('.sidebar').backdropFilter || cs('.sidebar').webkitBackdropFilter,
      editorBg: cs('#editorPane').backgroundColor,
      previewBg: cs('#previewPane').backgroundColor,
    };
  });
  check('暗色底雾存在', dark.beforeBg && dark.beforeBg.includes('gradient'), (dark.beforeBg || '').slice(0, 60));
  check('暗色底雾已去除彩色块', !colorFog.test(dark.beforeBg), (dark.beforeBg || '').slice(0, 90));
  check('暗色框架面板半透明', /rgba\(/.test(dark.panelBg), dark.panelBg);
  check('暗色框架面板 backdrop-filter 生效', /blur/.test(dark.panelFilter || ''), dark.panelFilter);
  check('暗色编辑区实色', isSolid(dark.editorBg), dark.editorBg);
  check('暗色预览区实色', isSolid(dark.previewBg), dark.previewBg);

  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail ? ' (' + r.detail + ')' : ''}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} 通过`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})();
