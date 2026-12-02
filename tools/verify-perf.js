// 验证长文档渲染优化：内容未变跳过重渲染、Shiki token 缓存命中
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
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' };
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const a = (payload && payload.args) || [];
          const table = {
            getConfig: () => config,
            saveConfig: (c) => { Object.assign(config, c || {}); return config; },
            restoreWorkspace: () => 'C:/ws',
            getTree: () => [],
            getGithubConfig: () => null,
            saveGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => '',
            writeFile: () => true,
            deleteDraftByPath: () => true,
            saveAsDialog: () => null,
            getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForFunction(() => window.ShikiBundle && window.ShikiBundle.isReady && window.ShikiBundle.isReady(), null, { timeout: 15000 });

  // 在真实 Shiki 上挂计数探针
  await page.evaluate(() => {
    const origTok = window.ShikiBundle.tokenize;
    window.__tok = 0;
    window.ShikiBundle.tokenize = (...args) => { window.__tok++; return origTok(...args); };
    const origRender = window.MarkdownRender.render;
    window.__rend = 0;
    window.MarkdownRender.render = (...args) => { window.__rend++; return origRender(...args); };
  });

  const stats = () => page.evaluate(() => ({
    rend: window.__rend, tok: window.__tok, cache: window.MarkdownRender.shikiCacheStats(),
  }));
  const setDoc = (text) => page.evaluate((t) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
    v.dispatch({ selection: { anchor: t.length } });
  }, text);

  // 1) 三个相同代码块的长文档
  const block = '```js\nconst hello = "world";\nconsole.log(hello);\n```';
  await setDoc(`# 标题\n\n${block}\n\n段落一\n\n${block}\n\n段落二\n\n${block}\n`);
  await page.waitForTimeout(400);
  let s = await stats();
  check('设置文档后触发一次渲染', s.rend === 1, JSON.stringify(s));
  check('Shiki 缓存已填充', s.cache.size > 0 && s.cache.size <= s.cache.limit, JSON.stringify(s.cache));
  check('三段相同代码只高亮一次', s.tok === 1, JSON.stringify(s));

  // 2) 再次提交相同内容（CM6 事务会触发更新调度），应被去重跳过
  await setDoc(`# 标题\n\n${block}\n\n段落一\n\n${block}\n\n段落二\n\n${block}\n`);
  await page.waitForTimeout(400);
  s = await stats();
  check('内容未变时跳过重渲染', s.rend === 1, JSON.stringify(s));
  check('重复内容不重复高亮', s.tok === 1, JSON.stringify(s));

  // 3) 手动刷新强制重绘：渲染次数增加，但 tokenize 仍为 0 增量（缓存命中）
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(250);
  s = await stats();
  check('刷新强制重绘一次', s.rend === 2, JSON.stringify(s));
  check('刷新时缓存命中不高亮', s.tok === 1, JSON.stringify(s));

  // 4) 新代码块触发新的高亮
  await setDoc(`# 标题\n\n${block}\n\n\`\`\`ts\nconst n: number = 1;\n\`\`\`\n`);
  await page.waitForTimeout(400);
  s = await stats();
  check('内容变化触发重渲染', s.rend === 3, JSON.stringify(s));
  check('新代码高亮一次', s.tok === 2, JSON.stringify(s));

  // 5) 超长文档：隐藏的高亮层/行号槽不再重建，预览防抖窗口放长
  const hiddenBefore = await page.evaluate(() => ({
    highlight: document.getElementById('highlightCode').innerHTML,
    gutter: document.querySelector('.gutter')?.textContent || '',
  }));
  const beforeLong = (await stats()).rend;
  const longDoc = ('# 长文档\n\n' + '这是一段普通正文，用来把文档撑到足够长。\n\n'.repeat(4000)).slice(0, 82000);
  await setDoc(longDoc);
  await page.waitForTimeout(180);
  s = await stats();
  check('长文档 180ms 内不触发预览渲染', s.rend === beforeLong, JSON.stringify(s));
  await page.waitForTimeout(420);
  s = await stats();
  check('长文档防抖后仍会渲染', s.rend === beforeLong + 1, JSON.stringify(s));
  const hiddenAfter = await page.evaluate(() => ({
    highlight: document.getElementById('highlightCode').innerHTML,
    gutter: document.querySelector('.gutter')?.textContent || '',
  }));
  check('隐藏高亮层不再重建', hiddenAfter.highlight === hiddenBefore.highlight);
  check('隐藏行号槽不再重建', hiddenAfter.gutter === hiddenBefore.gutter);

  // 6) 无运行时错误
  check('无页面错误', errors.length === 0, errors.join(' | '));

  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
