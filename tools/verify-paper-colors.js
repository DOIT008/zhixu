// 验证 15 组浅色纸 × 深色纸选择器、实时预览、持久化与亮/暗主题联动
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll' },
      workspace: '',
    };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        if (n === 'saveConfig') {
          const cfg = payload && payload.args ? payload.args[0] : null;
          if (cfg) Object.assign(config, cfg);
          return Promise.resolve(config);
        }
        const table = {
          getConfig: () => config,
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '',
          getWallpaperTint: () => null, listDrafts: () => [], checkForUpdates: () => ({ available: false }),
          getHistory: () => [], searchDocuments: () => [],
        };
        return Promise.resolve(table[n] ? table[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate(() => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: [
      '# 纸色', '', '> 引文', '', '## 章节', '', '正文与 `inline` 代码。', '',
      '| 功能 | 状态 |', '| --- | --- |', '| 预览 | 就绪 |', ''
    ].join('\n') } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render('# 纸色\n\n> 引文\n\n## 章节\n\n正文与 `inline` 代码。\n\n| 功能 | 状态 |\n| --- | --- |\n| 预览 | 就绪 |');
  });
  await page.waitForTimeout(300);

  const read = () => page.evaluate(() => ({
    paper: document.body.dataset.paper,
    bg: getComputedStyle(document.getElementById('preview')).backgroundColor,
    selected: document.querySelector('#paperColorPicker .paper-chip.selected')?.dataset.paper,
    live: getComputedStyle(document.getElementById('paperLiveSheet')).getPropertyValue('--live-paper').trim(),
    liveFont: getComputedStyle(document.getElementById('paperLiveSheet')).fontFamily,
    disabled: document.getElementById('paperColorPicker').classList.contains('disabled'),
    fonts: ['.book-meta','h1','h2','h3','p','blockquote','th','td'].map(sel => {
      const el = document.querySelector('#preview ' + sel);
      return el ? getComputedStyle(el).fontFamily : 'MISSING';
    }),
    codeFont: (() => { const el = document.querySelector('#preview :not(pre) > code'); return el ? getComputedStyle(el).fontFamily : 'MISSING'; })(),
    tableWidth: (() => { const el = document.querySelector('#preview table'); return el ? getComputedStyle(el).width : 'MISSING'; })(),
    attach: getComputedStyle(document.getElementById('preview')).backgroundAttachment,
    chipCount: document.querySelectorAll('#paperColorPicker .paper-chip').length,
    dark: document.body.classList.contains('theme-dark'),
  }));

  const def = await read();
  check('纸色卡片共 15 组', def.chipCount === 15, def.chipCount);
  check('默认雪雾白 × 月影灰', def.paper === 'xuewu' && def.selected === 'xuewu', JSON.stringify(def));
  check('亮色主题取浅色纸 #F5F7F8', def.bg === 'rgb(245, 247, 248)', def.bg);
  check('实时预览同步浅色纸', def.live === '#f5f7f8', def.live);

  // 单字族（代码除外）与历史修复不回退
  check('单字族覆盖标题/正文/表格/引文', new Set(def.fonts.filter(v => v !== 'MISSING')).size === 1 && def.fonts.filter(v => v !== 'MISSING').length >= 6, JSON.stringify(def.fonts));
  check('行内代码保留等宽字体', /mono|Consolas|SF Mono/i.test(def.codeFont), def.codeFont);
  check('三线表自然撑满宽度', def.tableWidth === 'auto' || parseFloat(def.tableWidth) > 400, def.tableWidth);
  check('纸面背景滚动无阻尼', def.attach.split(',').every(v => v.trim() === 'scroll'), def.attach);

  // 主题字族随纸色同步：整页单一字族（代码除外），实时纸张预览同步
  console.log('\n== 主题字族随纸色同步 ==');
  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(180);
  const fontCases = [
    ['xuewu', /Microsoft YaHei/, 'sans'],
    ['yangpi', /SimSun/, 'serif'],
    ['danya', /FangSong/, 'fang'],
    ['bohe', /KaiTi/, 'kai'],
    ['chunbai', /Microsoft YaHei/, 'sans'],
  ];
  const seenFonts = new Set();
  for (const [key, re, label] of fontCases) {
    await page.evaluate((k) => document.querySelector(`#paperColorPicker .paper-chip[data-paper="${k}"]`).click(), key);
    await page.waitForTimeout(80);
    const f = await read();
    const actual = f.fonts.filter(v => v !== 'MISSING');
    const ok = actual.length >= 6 && actual.every(v => re.test(v)) && re.test(f.liveFont);
    check(`纸色 ${key} 切到 ${label} 字族·整页与实时预览同步`, ok, JSON.stringify({ fonts: actual, liveFont: f.liveFont }));
    seenFonts.add(actual[0]);
  }
  check('纸色主题真实切换出四类不同字族', seenFonts.size === 4, JSON.stringify([...seenFonts]));
  await page.evaluate(() => document.querySelector('#paperColorPicker .paper-chip[data-paper="xuewu"]').click());
  await page.waitForTimeout(80);

  // 新增第 15 组：纯白 #FFFFFF
  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(180);
  await page.evaluate(() => document.querySelector('#paperColorPicker .paper-chip[data-paper="chunbai"]').click());
  await page.waitForTimeout(120);
  const cb = await read();
  check('新增纯白 #FFFFFF 即时切换', cb.paper === 'chunbai' && cb.bg === 'rgb(255, 255, 255)', JSON.stringify(cb));
  check('纯白单字族一致', new Set(cb.fonts.filter(v => v !== 'MISSING')).size === 1, JSON.stringify(cb.fonts));
  await page.evaluate(() => document.querySelector('#paperColorPicker .paper-chip[data-paper="yangpi"]').click());
  await page.waitForTimeout(120);

  // 打开设置并点击羊皮白卡片
  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('#paperColorPicker .paper-chip[data-paper="yangpi"]').click());
  await page.waitForTimeout(120);
  const yp = await read();
  check('点击羊皮白即时切换纸面', yp.paper === 'yangpi' && yp.bg === 'rgb(244, 242, 236)', JSON.stringify(yp));
  check('实时预览同步羊皮白', yp.live === '#f4f2ec', yp.live);

  // 保存设置并验证持久化
  await page.evaluate(() => document.getElementById('btnSettingsSave').click());
  await page.waitForFunction(() => !document.getElementById('settingsModal').classList.contains('open'), null, { timeout: 4000 });
  await page.waitForTimeout(100);
  const saved = await page.evaluate(async () => {
    return await window.__TAURI__.core.invoke('getConfig');
  });
  check('纸色已持久化到配置', saved && saved.editor && saved.editor.paperColor === 'yangpi', saved && saved.editor && saved.editor.paperColor);

  // 切换到暗色主题：自动取深岩灰 #292A28
  await page.evaluate(() => document.getElementById('btnToggleTheme').click());
  await page.waitForTimeout(220);
  const dark = await read();
  check('暗色主题自动取深色纸 #292A28', dark.dark && dark.bg === 'rgb(41, 42, 40)', JSON.stringify(dark));
  check('实时预览同步深色纸', dark.live === '#292a28', dark.live);

  // 夜读暖墨 / 经典模式下禁用选择
  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(220);
  await page.evaluate(() => {
    const s = document.getElementById('readingStyleSelect');
    s.value = 'night';
    s.dispatchEvent(new Event('change'));
  });
  await page.waitForTimeout(100);
  const nightState = await page.evaluate(() => ({open: document.getElementById('settingsModal').classList.contains('open'), val: document.getElementById('readingStyleSelect').value, disabled: document.getElementById('paperColorPicker').classList.contains('disabled'), bodyPaper: document.body.dataset.paper})); check('夜读暖墨下纸色选择禁用', nightState.disabled === true);
  await page.evaluate(() => {
    const s = document.getElementById('readingStyleSelect');
    s.value = 'classic';
    s.dispatchEvent(new Event('change'));
  });
  await page.waitForTimeout(100);
  check('经典模式下纸色选择禁用', (await read()).disabled === true);

  check('全程无未捕获 JS 错误', errors.length === 0, errors.join(' | '));
  console.log(`\n纸色方案验证：${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
