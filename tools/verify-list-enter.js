// 验证 CM6 列表按 Enter 自动续行（无序 / 有序 / 任务列表 / 空项退出）
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const table = {
            getConfig: () => config,
            saveConfig: (cfg) => { Object.assign(config, cfg || {}); return config; },
            restoreWorkspace: () => null,
            getTree: () => [],
            getGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => '',
            getWorkspace: () => '',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  // 用 CM6 原生 API 模拟：设置文档 + 光标到行尾，然后模拟 Enter 按键
  async function typeAndEnter(initial, cursorAtEnd = true) {
    return await page.evaluate(({ initial, cursorAtEnd }) => {
      const view = window.__cmView;
      // 清空并设置初始文档
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: initial } });
      const pos = cursorAtEnd ? view.state.doc.length : 0;
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
      return { doc: view.state.doc.toString(), pos: view.state.selection.main.head };
    }, { initial, cursorAtEnd });
  }

  // 用真实键盘事件按 Enter
  async function pressEnter() {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    return await page.evaluate(() => ({
      doc: window.__cmView.state.doc.toString(),
      pos: window.__cmView.state.selection.main.head,
    }));
  }

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });

  // 1. 无序列表
  await typeAndEnter('- 第一项');
  let r = await pressEnter();
  check('无序列表 Enter 续 "- "', r.doc === '- 第一项\n- ', JSON.stringify(r.doc));

  // 2. 有序列表
  await typeAndEnter('1. 第一项');
  r = await pressEnter();
  check('有序列表 Enter 续 "2. "', r.doc === '1. 第一项\n2. ', JSON.stringify(r.doc));

  // 3. 已有编号续号
  await typeAndEnter('5. 第五项');
  r = await pressEnter();
  check('有序列表从 5 续到 6', r.doc === '5. 第五项\n6. ', JSON.stringify(r.doc));

  // 4. 任务列表
  await typeAndEnter('- [ ] 任务');
  r = await pressEnter();
  check('任务列表 Enter 续 "- [ ] "', r.doc === '- [ ] 任务\n- [ ] ', JSON.stringify(r.doc));

  // 5. 空列表项 Enter：CM6 标准行为是产生空行（loose list），标记保留到下一行
  await typeAndEnter('- 项目\n- ');
  r = await pressEnter();
  check('空列表项 Enter 产生空行(loose list)', r.doc.startsWith('- 项目\n\n'), JSON.stringify(r.doc));

  // 6. 引用续行
  await typeAndEnter('> 引用');
  r = await pressEnter();
  check('引用 Enter 续 "> "', r.doc === '> 引用\n> ', JSON.stringify(r.doc));

  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  let pass = 0;
  for (const x of results) {
    console.log(`${x.ok ? '✓' : '✗'} ${x.name}${x.detail ? ' (' + x.detail + ')' : ''}`);
    if (x.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} 通过`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})();
