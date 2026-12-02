// 无头验证经典三模式：初始分屏、预览渲染、CM6 源码可见、三模式切换、按钮存在
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  // 在页面脚本加载前注入 Tauri mock
  await page.addInitScript(() => {
    const calls = [];
    window.__calls = calls;
    const config = {
      editor: {
        fontSize: 16, lineHeight: 1.7, theme: 'light', mood: 'auto',
        viewMode: 'split', syntaxHighlight: true, scrollSync: true,
        classicMenu: true, previewOutline: true,
      },
    };
    window.__TAURI__ = {
      core: {
        invoke: (name, args) => {
          const n = (args && args.name) || name;
          const a = (args && args.args) || [];
          calls.push({ name: n, args: a });
          const table = {
            getConfig: () => config,
            saveConfig: (cfg) => { Object.assign(config, cfg || {}); return config; },
            restoreWorkspace: () => null,
            getTree: () => [],
            listRecentFiles: () => [],
            readFile: () => '# 测试标题\n\n正文 **粗体**\n\n::: tip 提示\n内容\n:::',
            getWorkspace: () => '',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('is') || n.startsWith('has') ? false : (n.startsWith('list') || n.startsWith('get') ? [] : null)));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(800);

  const initial = await page.evaluate(() => {
    const body = document.body;
    const vis = (sel) => { const e = document.querySelector(sel); if (!e) return false; const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden'; };
    return {
      bodyClass: body.className,
      hasWysiwyg: body.classList.contains('wysiwyg'),
      mode: ['split','editor','preview'].find(m => body.classList.contains('mode-' + m)) || 'none',
      cycleBtn: !!document.getElementById('btnCycleView'),
      focusViews: Array.from(document.querySelectorAll('#focusBar [data-focus-view]')).map(b => b.dataset.focusView),
      previewVisible: vis('#previewPane'),
      splitterVisible: vis('#splitterMain'),
      cmVisible: vis('#cmHost'),
      gutterVisible: vis('#gutter'),
    };
  });

  // 给 CM6 注入带标记的文档，确认源码标记不被隐藏
  const cmText = await page.evaluate(() => {
    const view = window.__cmView;
    if (!view) return '__NO_VIEW__';
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '# 标题\n\n::: tip 提示\n正文 **粗体**\n:::' } });
    return view.contentDOM.textContent;
  });

  // 点击视图按钮循环：split -> editor -> preview -> split
  const cycleResults = [];
  for (let i = 0; i < 3; i++) {
    await page.click('#btnCycleView');
    await page.waitForTimeout(120);
    cycleResults.push(await page.evaluate(() => {
      const b = document.body;
      return ['split','editor','preview'].find(m => b.classList.contains('mode-' + m)) || 'none';
    }));
  }

  // 命令面板命令数组静态含视图项（面板懒渲染，DOM 不可直接查）
  const menuHasView = require('fs').readFileSync(path.resolve(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8')
    .includes("title: '仅预览'");

  console.log('INITIAL:', JSON.stringify(initial, null, 2));
  console.log('CM_TEXT_HEAD:', cmText.slice(0, 80).replace(/\n/g, '\\n'));
  console.log('CYCLE:', cycleResults.join(' -> '));
  console.log('MENU_HAS_VIEW:', menuHasView);
  console.log('ERRORS:', errors.length ? errors : 'none');

  const checks = {
    '初始为分屏模式': initial.mode === 'split',
    '无 wysiwyg 合一标记': !initial.hasWysiwyg,
    '预览区可见': initial.previewVisible,
    '分栏条可见': initial.splitterVisible,
    'CM6 源码区可见': initial.cmVisible,
    '行号槽隐藏(CM6接管)': !initial.gutterVisible,
    '循环视图按钮存在': initial.cycleBtn,
    '专注条三视图按钮': initial.focusViews.join(',') === 'editor,split,preview',
    'CM6 显示原始 # 标记': cmText.includes('#'),
    'CM6 显示原始 ::: 标记': cmText.includes(':::'),
    '视图循环 split→editor→preview→split': cycleResults.join(',') === 'editor,preview,split',
    '菜单含视图命令': menuHasView,
    '无 JS 错误': errors.length === 0,
  };
  let pass = 0;
  for (const [k, v] of Object.entries(checks)) { console.log((v ? '  PASS ' : '  FAIL ') + k); if (v) pass++; }
  console.log(`\n${pass}/${Object.keys(checks).length} 检查通过`);
  await browser.close();
  process.exit(pass < Object.keys(checks).length ? 1 : 0);
})();
