// 验证保存竞态：写盘期间用户继续输入或切换标签，不应把新内容误标为“已保存”而丢失
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

const INIT = () => {
  const config = {
    editor: { viewMode: 'split', theme: 'light' },
    workspace: 'C:/ws',
    session: { files: ['C:/ws/a.md', 'C:/ws/b.md'], activePath: 'C:/ws/a.md' },
  };
  const docs = { 'C:/ws/a.md': '# A\n原文', 'C:/ws/b.md': '# B\n内容' };
  window.__WRITE_HOOK__ = null; // 测试注入的写盘钩子
  window.__WRITES__ = [];
  window.__TAURI__ = {
    core: {
      invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const a = (payload && payload.args) || [];
        const table = {
          getConfig: () => config,
          saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => 'C:/ws',
          getWorkspace: () => 'C:/ws',
          getTree: () => [],
          getGithubConfig: () => null,
          saveGithubConfig: () => null,
          listRecentFiles: () => [],
          grantPath: () => true,
          readFile: (p) => ({ path: p, content: docs[p] || '' }),
          writeFile: (p, content) => {
            window.__WRITES__.push({ path: p, content });
            if (window.__WRITE_HOOK__) return window.__WRITE_HOOK__(p, content);
            return Promise.resolve(true);
          },
          deleteDraftByPath: () => Promise.resolve(true),
          saveAsDialog: () => null,
          saveSnapshot: () => Promise.resolve({ id: 'x' }),
          listSnapshots: () => [],
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      },
    },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForFunction(() => document.getElementById('statusFile').textContent.includes('a.md'), null, { timeout: 8000 });

  const status = () => page.$eval('#statusSave', (el) => el.textContent.trim());
  const isDirty = async () => (await status()).includes('未保存');

  // 场景 1：写盘期间用户继续输入 —— 新内容不应被标为已保存
  await page.evaluate(() => {
    window.__writesDone = [];
    window.__WRITE_HOOK__ = (p, c) => new Promise((resolve) => { window.__resolveWrite = () => resolve(true); });
  });
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__WRITES__.length === 1, null, { timeout: 3000 });
  // 写盘未完成期间输入新文字（真实 CodeMirror 编辑，触发 markDirty）
  await page.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: v.state.doc.length, insert: '\n写盘期间新增的内容' } });
  });
  await page.evaluate(() => window.__resolveWrite());
  await page.waitForTimeout(300);
  check('写盘期间输入后仍显示未保存', await isDirty(), await status());
  const written = await page.evaluate(() => window.__WRITES__[0].content);
  check('磁盘写入的是触发保存时的内容', written === '# A\n原文', JSON.stringify(written));

  // 场景 2：写盘期间内容未变 —— 应正常标记已保存
  await page.evaluate(() => { window.__WRITE_HOOK__ = null; });
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(400);
  check('无新输入时正常标记已保存', !(await isDirty()), await status());

  // 场景 3：写盘期间切换标签 —— 不应把当前活动标签误标状态
  await page.evaluate(() => {
    window.__WRITE_HOOK__ = (p, c) => new Promise((resolve) => { window.__resolveWrite2 = () => resolve(true); });
    // 先让当前标签变脏
    const v = window.__cmView;
    v.dispatch({ changes: { from: v.state.doc.length, insert: '\n待保存' } });
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__WRITES__.length === 3, null, { timeout: 3000 });
  // 切到 b 标签（写盘仍 pending）
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('#tabbar .tab'));
    const b = tabs.find((t) => t.textContent.includes('b.md'));
    if (b) b.click();
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => window.__resolveWrite2 && window.__resolveWrite2());
  await page.waitForTimeout(300);
  const fileB = await page.$eval('#statusFile', (el) => el.textContent);
  check('切标签后当前文件为 b.md', fileB.includes('b.md'), fileB);
  check('切标签操作后无 JS 错误', errors.length === 0, errors.join(' | '));

  console.log(`\n${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();
