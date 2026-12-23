// 功能自测：用有状态的 IPC mock 驱动真实 UI，覆盖启动、标签、编辑、保存、搜索、格式化、
// 设置、发布扫描、命令面板、主题/视图/专注模式等核心链路，捕获运行时 JS 错误。
const { chromium } = require('playwright');
const path = require('path');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && detail ? ' — ' + detail : ''}`);
};

const INIT = () => {
  const ws = 'C:/ws';
  const config = {
    editor: { viewMode: 'split', theme: 'light', fontSize: 15, lineHeight: 2 },
    workspace: ws,
    session: { files: [ws + '/a.md', ws + '/b.md'], activePath: ws + '/a.md' },
    githubByWorkspace: { [ws]: { owner: 'DOIT008', repo: 'demo', branch: 'main', token: 'tk', siteUrl: 'https://example.github.io/demo' } },
  };
  const docs = {
    [ws + '/a.md']: '# 标题 A\n\n这是 **A** 文档，包含 [链接](./b.md) 和失效链接 [坏](./missing.md)。\n\n## 小节一\n内容一\n\n## 小节二\n内容二\n',
    [ws + '/b.md']: '# 标题 B\n\n这是 B 文档，包含关键词 特别词。\n',
  };
  const tree = [
    { name: 'a.md', path: ws + '/a.md', type: 'file' },
    { name: 'b.md', path: ws + '/b.md', type: 'file' },
  ];
  const history = [];
  window.__CALLS__ = [];
  window.__STATE__ = { config, docs, tree, history };
  window.__TAURI__ = {
    core: {
      invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const a = (payload && payload.args) || [];
        window.__CALLS__.push(n);
        const t = {
          getConfig: () => config,
          saveConfig: (c) => { Object.assign(config, c || {}); if (c && c.editor) config.editor = Object.assign(config.editor, c.editor); return config; },
          restoreWorkspace: () => ws,
          getWorkspace: () => ws,
          getCurrentWorkspace: () => ws,
          getDefaultSaveDir: () => ws,
          getTree: () => tree,
          listRecentFiles: () => [{ path: ws + '/a.md', name: 'a.md' }],
          getGithubConfig: () => config.githubByWorkspace[ws] || null,
          saveGithubConfig: () => null,
          checkGithubAccess: () => ({ ok: true, user: 'DOIT008' }),
          readFile: (p) => ({ path: p, content: docs[p] || '' }),
          writeFile: (p, c) => { docs[p] = c; return true; },
          createFile: (dir, name) => { const p = dir + '/' + name; docs[p] = ''; tree.push({ name, path: p, type: 'file' }); return { path: p, name }; },
          saveAsDialog: () => null,
          chooseSaveDir: () => null,
          chooseWorkspace: () => null,
          openFileDialog: () => null,
          grantPath: () => true,
          deleteDraftByPath: () => true,
          listDrafts: () => [],
          saveSnapshot: (p, c) => { history.push({ path: p, content: c, id: 'h' + history.length }); return { id: 'h' + history.length }; },
          listSnapshots: () => history,
          readSnapshot: () => ({ content: docs[ws + '/a.md'] }),
          listTemplates: () => [],
          listExcludedDirs: () => [],
          searchDocuments: () => [{ path: ws + '/b.md', name: 'b.md', relative: 'b.md', dir: ws, line: 3, text: '这是 B 文档，包含关键词 特别词。', context: '这是 B 文档，包含关键词 特别词。' }],
          checkLinks: () => ({ scanned: 2, issues: [{ file: ws + '/a.md', relative: 'a.md', target: './missing.md', line: 3 }] }),
          scanPublishChanges: () => ({ changes: [{ path: 'a.md', status: 'modified' }, { path: 'b.md', status: 'added' }], summary: {} }),
          getPublishDiff: () => ({ changes: [] }),
          checkPublish: () => ({ ok: true }),
          publish: () => ({ count: 1 }),
          publishBatch: () => ({ count: 1 }),
          checkForUpdates: () => ({ available: false }),
          getWallpaperTint: () => '#86d7f0',
          applyWindowMaterial: () => true,
          close: () => true,
          confirmClose: () => 'save',
          copyText: () => true,
          exportPdf: () => true,
          diagLog: () => true,
        };
        return Promise.resolve(t[n] ? t[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      },
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: {
      getCurrentWindow: () => ({
        minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {},
        setEffects: () => Promise.resolve(),
      }),
    },
  };
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(300);

  console.log('== 启动与基础渲染 ==');
  check('页面加载无 JS 异常', errors.length === 0, errors.join(' | '));
  check('恢复两个标签页', (await page.$$('#tabbar .tab')).length === 2, String((await page.$$('#tabbar .tab')).length));
  check('目录树渲染出文件', (await page.$$('#tree .tree-node')).length === 2);
  check('状态栏显示当前文件', (await page.$eval('#statusFile', e => e.textContent)).includes('a.md'));
  check('预览渲染标题', (await page.$eval('#preview', e => e.textContent)).includes('标题 A'));
  check('全部 Lucide 图标已解析', await page.evaluate(() => {
    const uses = [...document.querySelectorAll('use[href^="#i-"]')];
    return uses.length > 20 && uses.every(u => !!document.querySelector(u.getAttribute('href')));
  }));

  console.log('== 大纲与搜索 ==');
  await page.click('#btnSideOutline');
  check('大纲显示标题层级', (await page.$$('#outline .outline-item')).length >= 3, String((await page.$$('#outline .outline-item')).length));
  await page.click('#btnSideTree');
  await page.click('#btnGlobalSearch');
  await page.fill('#globalSearchInput', '特别词');
  await page.waitForTimeout(250);
  check('全局搜索返回结果', (await page.$eval('#searchResults', e => e.textContent)).includes('特别词'), await page.$eval('#searchResults', e => e.textContent.trim()));
  await page.click('#btnSearchClose');

  console.log('== 编辑与格式化 ==');
  await page.evaluate(() => {
    const v = window.__cmView;
    const doc = v.state.doc.toString();
    const from = doc.indexOf('内容一');
    v.dispatch({ selection: { anchor: from, head: from + 3 } });
  });
  await page.click('[data-cmd="bold"]');
  check('工具栏粗体命令生效', (await page.evaluate(() => window.__cmView.state.doc.toString())).includes('**内容一**'));
  await page.keyboard.press('Control+z');
  check('撤销生效', !(await page.evaluate(() => window.__cmView.state.doc.toString())).includes('**内容一**'));

  console.log('== 保存与历史快照 ==');
  await page.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: v.state.doc.length, insert: '\n自测新增段落' } });
  });
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__STATE__.docs['C:/ws/a.md'].includes('自测新增段落'), null, { timeout: 4000 });
  check('Ctrl+S 写盘成功', (await page.evaluate(() => window.__STATE__.docs['C:/ws/a.md'])).includes('自测新增段落'));
  check('状态栏显示已保存', (await page.$eval('#statusSave', e => e.textContent)).includes('已保存'));
  check('保存时写入快照', (await page.evaluate(() => window.__STATE__.history.length)) > 0);

  console.log('== 标签切换与关闭 ==');
  await page.click('#tabbar .tab:nth-child(2)');
  await page.waitForTimeout(150);
  check('切换到 b.md 内容正确', (await page.evaluate(() => window.__cmView.state.doc.toString())).includes('特别词'));
  await page.click('#tabbar .tab:nth-child(1)');
  await page.waitForTimeout(150);
  check('切回 a.md 内容保留', (await page.evaluate(() => window.__cmView.state.doc.toString())).includes('自测新增段落'));
  await page.click('#tabbar .tab:nth-child(2) .tab-close');
  await page.waitForTimeout(150);
  check('关闭标签生效', (await page.$$('#tabbar .tab')).length === 1, String((await page.$$('#tabbar .tab')).length));

  console.log('== 查找替换 ==');
  await page.keyboard.press('Control+f');
  await page.waitForTimeout(150);
  check('查找面板打开', await page.$eval('#findModal', e => e.classList.contains('open')));
  await page.fill('#findInput', '自测新增段落');
  await page.fill('#replaceInput', '替换后段落');
  await page.click('#btnFindConfirm');
  await page.click('#btnFindReplace');
  check('替换生效', (await page.evaluate(() => window.__cmView.state.doc.toString())).includes('替换后段落'));
  await page.click('#btnFindCancel');

  console.log('== 命令面板与功能弹窗 ==');
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(150);
  check('命令面板打开', await page.$eval('#commandPaletteModal', e => e.classList.contains('open')));
  await page.fill('#commandInput', '写作统计');
  await page.waitForTimeout(150);
  check('命令搜索有结果', (await page.$$('#commandList .command-item')).length > 0 || (await page.$eval('#commandList', e => e.textContent)).includes('写作统计'));
  await page.keyboard.press('Escape');
  check('Esc 关闭命令面板', !(await page.$eval('#commandPaletteModal', e => e.classList.contains('open'))));

  await page.click('#btnPublishNow');
  await page.waitForTimeout(400);
  check('发布预览弹窗打开', await page.$eval('#publishModal', e => e.classList.contains('open')));
  const pubText = await page.$eval('#publishList', e => e.textContent);
  check('发布扫描列出变更', pubText.includes('修改') && pubText.includes('新增'), pubText.trim().slice(0, 120));
  await page.click('#btnPublishCancel');

  console.log('== 设置持久化 ==');
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(150);
  check('设置弹窗打开', await page.$eval('#settingsModal', e => e.classList.contains('open')));
  await page.selectOption('#windowMaterialSelect', 'mica');
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(150);
  check('窗口材质设置已持久化', (await page.evaluate(() => window.__STATE__.config.editor.windowMaterial)) === 'mica');

  console.log('== 主题 / 视图 / 专注模式 ==');
  await page.click('#btnToggleTheme');
  check('主题切换到暗色', await page.evaluate(() => document.body.classList.contains('theme-dark')));
  await page.click('#btnToggleTheme');
  check('主题切换到护眼', await page.evaluate(() => document.body.classList.contains('theme-sepia')));
  await page.click('#btnToggleTheme');
  check('主题循环回亮色', await page.evaluate(() => !document.body.classList.contains('theme-dark') && !document.body.classList.contains('theme-sepia')));
  await page.click('#btnCycleView');
  check('视图模式切换', await page.evaluate(() => document.body.classList.contains('mode-editor') || document.body.classList.contains('mode-preview')));
  await page.click('#btnCycleView');
  await page.click('#btnFocusMode');
  check('专注模式进入', await page.evaluate(() => document.body.classList.contains('focus-mode')));
  await page.keyboard.press('Escape');
  check('Esc 退出专注模式', !(await page.evaluate(() => document.body.classList.contains('focus-mode'))));

  console.log('== 快速打开 / 新建 / 工具弹窗 ==');
  let lastPicked = '';
  const runCommand = async (title) => {
    await page.keyboard.press('Control+k');
    await page.fill('#commandInput', title);
    await page.waitForTimeout(120);
    lastPicked = await page.$eval('#commandList .quick-open-item', e => e.textContent.trim());
    await page.click('#commandList .quick-open-item');
    await page.waitForTimeout(250);
  };
  await page.keyboard.press('Control+p');
  await page.waitForTimeout(150);
  check('Ctrl+P 快速打开面板', await page.$eval('#quickOpenModal', e => e.classList.contains('open')));
  await page.fill('#quickOpenInput', 'b.md');
  await page.waitForTimeout(120);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('快速打开切换到 b.md', (await page.$eval('#statusFile', e => e.textContent)).includes('b.md'));

  await page.click('[data-cmd="new"]');
  await page.waitForTimeout(120);
  check('新建文件弹窗打开', await page.$eval('#newFileModal', e => e.classList.contains('open')));
  await page.fill('#newFileName', '自测文档');
  await page.click('#btnNewFileConfirm');
  await page.waitForFunction(() => document.getElementById('statusFile').textContent.includes('自测文档'), null, { timeout: 4000 });
  const createdOk = await page.evaluate(() => Object.prototype.hasOwnProperty.call(window.__STATE__.docs, 'C:/ws/自测文档.md'));
  const statusTxt = await page.$eval('#statusFile', e => e.textContent);
  check('新建文件落盘并打开', createdOk && statusTxt.includes('自测文档'), statusTxt + ' | ' + createdOk);

  await runCommand('链接体检');
  const dbg = await page.evaluate(() => JSON.stringify({ ws: document.getElementById('statusWorkspace').textContent, toast: document.getElementById('toast').textContent, links: document.getElementById('linksModal').className }));
  check('链接体检弹窗打开', await page.$eval('#linksModal', e => e.classList.contains('open')), lastPicked + ' ' + dbg);
  check('链接体检报出失效链接', (await page.$eval('#linksList', e => e.textContent)).includes('missing.md'), await page.$eval('#linksList', e => e.textContent.trim().slice(0, 120)));
  await page.click('#btnLinksClose');

  await page.click('#statusStats');
  check('写作统计弹窗打开', await page.$eval('#writingStatsModal', e => e.classList.contains('open')));
  await page.click('#btnStatsClose');

  await runCommand('本地版本历史');
  check('本地版本历史弹窗打开', await page.$eval('#historyModal', e => e.classList.contains('open')));
  await page.click('#btnHistoryClose');

  console.log('== 标签快捷键 ==');
  await page.keyboard.press('Control+Tab');
  await page.waitForTimeout(120);
  check('Ctrl+Tab 切换标签不报错', errors.length === 0, errors.join(' | '));
  await page.keyboard.press('Control+w');
  await page.waitForTimeout(150);
  check('Ctrl+W 关闭标签', (await page.$$('#tabbar .tab')).length < 3, String((await page.$$('#tabbar .tab')).length));

  console.log('== 运行时异常汇总 ==');
  check('全程无未捕获 JS 错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n功能自测：${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) process.exitCode = 1;
})();
