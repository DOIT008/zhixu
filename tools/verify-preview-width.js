// 验证「仅预览」正文限宽可配置：预置档位 + 自定义数值 + 持久化 + 实际渲染
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript(() => {
    // 用 localStorage 模拟磁盘配置，reload 后仍可读取
    const KEY = '__mock_config';
    const load = () => {
      try { return JSON.parse(localStorage.getItem(KEY)) || { editor: { viewMode: 'preview', theme: 'light' }, workspace: '' }; }
      catch { return { editor: { viewMode: 'preview', theme: 'light' }, workspace: '' }; }
    };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const a = (payload && payload.args) || [];
        const table = {
          getConfig: () => load(),
          saveConfig: () => { const c = Object.assign(load(), a[0] || {}); localStorage.setItem(KEY, JSON.stringify(c)); return c; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          saveGithubConfig: () => null, listRecentFiles: () => [],
          readFile: () => '# 标题\n\n正文', getWorkspace: () => '',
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
  const cssVar = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--preview-max-width').trim());
  const previewWidth = () => page.evaluate(() => {
    const el = document.querySelector('#preview');
    return el ? Math.round(el.getBoundingClientRect().width) : 0;
  });

  // 1. 默认（无 previewWidth 配置）→ 760px
  check('默认限宽注入 760px', (await cssVar()) === '760px', await cssVar());
  check('仅预览模式已启用', await page.evaluate(() => document.body.classList.contains('mode-preview')), '');

  // 2. 打开设置，检查控件回填
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(200);
  await page.click('.settings-nav-item[data-nav="editor"]');
  let preset = await page.evaluate(() => document.getElementById('previewWidthPreset').value);
  let custom = await page.evaluate(() => document.getElementById('previewWidthCustom').value);
  check('默认回填预置 760', preset === '760', `preset=${preset}, custom=${custom}`);

  // 3. 选预置 1000 → 保存 → 变量与渲染生效
  await page.selectOption('#previewWidthPreset', '1000');
  check('选预置后自定义框清空', await page.evaluate(() => document.getElementById('previewWidthCustom').value === ''), '');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(200);
  check('预置 1000 保存后变量生效', (await cssVar()) === '1000px', await cssVar());
  const w1000 = await previewWidth();
  check('仅预览实际宽度=1000', Math.abs(w1000 - 1000) <= 2, `实际 ${w1000}px`);
  check('配置已持久化 previewWidth=1000', await page.evaluate(() => (JSON.parse(localStorage.getItem('__mock_config')).editor.previewWidth) === 1000), '');

  // 4. 自定义数值 1234 → 保存 → 生效
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(200);
  await page.click('.settings-nav-item[data-nav="editor"]');
  preset = await page.evaluate(() => document.getElementById('previewWidthPreset').value);
  check('保存后重开回填预置 1000', preset === '1000', `preset=${preset}`);
  await page.fill('#previewWidthCustom', '1234');
  await page.waitForTimeout(50);
  check('填自定义值后下拉切到 custom', await page.evaluate(() => document.getElementById('previewWidthPreset').value === 'custom'), '');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(200);
  check('自定义 1234 变量生效', (await cssVar()) === '1234px', await cssVar());
  const w1234 = await previewWidth();
  check('自定义1234实际宽度合理', w1234 > 1000 && w1234 <= 1234, `实际 ${w1234}px(受容器约束)`);

  // 5. 非预置值回填 + 自定义越界钳制：9999 → 1600
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(200);
  await page.click('.settings-nav-item[data-nav="editor"]');
  preset = await page.evaluate(() => document.getElementById('previewWidthPreset').value);
  const customVal = await page.evaluate(() => document.getElementById('previewWidthCustom').value);
  check('非预置值回填为 custom', preset === 'custom' && customVal === '1234', `preset=${preset}, custom=${customVal}`);
  await page.fill('#previewWidthCustom', '9999');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(200);
  check('自定义越界钳制到 1600', (await cssVar()) === '1600px', await cssVar());

  // 6. 铺满档位 0 → none
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(200);
  await page.click('.settings-nav-item[data-nav="editor"]');
  await page.selectOption('#previewWidthPreset', '0');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(200);
  check('铺满档位变量为 100%', (await cssVar()) === '100%', await cssVar());
  const wFull = await previewWidth();
  check('铺满时宽度逼近容器', wFull > 1000, `实际 ${wFull}px(容器约束)`);

  // 7. 重启后从配置恢复
  await page.reload();
  await page.waitForTimeout(500);
  check('重启后恢复铺满配置', (await cssVar()) === '100%', await cssVar());

  await page.screenshot({ path: path.join(__dirname, 'preview-width-full.png') });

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
