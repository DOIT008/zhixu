// 无头验证「全部折叠/展开」目录功能
const { chromium } = require('playwright');
const path = require('path');

const tree = [
  { type: 'dir', name: 'src', path: '/ws/src', children: [
    { type: 'dir', name: 'components', path: '/ws/src/components', children: [
      { type: 'file', name: 'App.js', path: '/ws/src/components/App.js' },
    ] },
    { type: 'file', name: 'main.js', path: '/ws/src/main.js' },
  ] },
  { type: 'dir', name: 'docs', path: '/ws/docs', children: [
    { type: 'file', name: 'readme.md', path: '/ws/docs/readme.md' },
  ] },
  { type: 'file', name: 'index.md', path: '/ws/index.md' },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript((treeData) => {
    const calls = [];
    window.__calls = calls;
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '/ws', github: {} };
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const a = (payload && payload.args) || [];
          calls.push(n);
          const table = {
            getConfig: () => config,
            saveConfig: (cfg) => { Object.assign(config, cfg || {}); return config; },
            restoreWorkspace: () => '/ws',
            getCurrentWorkspace: () => '/ws',
            getWorkspace: () => '/ws',
            getTree: () => treeData,
            getGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => '# t\n正文',
            getWorkspace: () => '/ws',
            checkForUpdates: () => ({ available: false }),
            scanPublishChanges: () => ({ changes: [] }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  }, tree);

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  // 等待目录树渲染出顶层目录（启动流程有若干 await，固定 sleep 不可靠）
  await page.waitForFunction(() => document.querySelectorAll('#tree .tree-node.dir').length >= 2, null, { timeout: 8000 });

  const results = [];
  const check = (name, cond, detail) => { results.push({ name, ok: !!cond, detail }); };
  const dirCount = () => page.evaluate(() => document.querySelectorAll('#tree .tree-node.dir').length);
  const icon = () => page.evaluate(() => document.querySelector('#btnFoldAll use')?.getAttribute('href'));
  const title = () => page.evaluate(() => document.querySelector('#btnFoldAll')?.getAttribute('title'));

  check('折叠按钮存在', await page.$('#btnFoldAll') !== null);
  check('初始顶层目录数=2', await dirCount() === 2, '实际 ' + await dirCount());
  check('初始图标为展开态', (await icon()) === '#i-unfold-all', '实际 ' + await icon());
  check('初始提示为全部展开', (await title()) === '全部展开目录', '实际 ' + await title());

  await page.click('#btnFoldAll');
  await page.waitForTimeout(200);
  check('全部展开后目录数=3', await dirCount() === 3, '实际 ' + await dirCount());
  check('展开后图标为折叠态', (await icon()) === '#i-fold-all', '实际 ' + await icon());
  check('展开后提示为全部折叠', (await title()) === '全部折叠目录', '实际 ' + await title());

  await page.click('#btnFoldAll');
  await page.waitForTimeout(200);
  check('全部折叠后目录数=2', await dirCount() === 2, '实际 ' + await dirCount());
  check('折叠后图标为展开态', (await icon()) === '#i-unfold-all', '实际 ' + await icon());

  await page.click('#tree .tree-node.dir');
  await page.waitForTimeout(200);
  check('手动展开部分目录后图标为展开态', (await icon()) === '#i-unfold-all', '实际 ' + await icon());

  check('fold-all 图标 symbol 存在', await page.$('#i-fold-all') !== null);
  check('unfold-all 图标 symbol 存在', await page.$('#i-unfold-all') !== null);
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
