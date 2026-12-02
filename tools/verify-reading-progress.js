// 验证：预览区已恢复原生滚动条（应用户要求撤掉进度线方案），章节导轨保留可用
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  ok ? pass++ : fail++;
};

(async () => {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = { getConfig: () => ({ editor: { viewMode: 'preview', theme: 'light' }, workspace: 'C:/ws' }), restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }) };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } }, event: { listen: () => Promise.resolve(() => {}) }, window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) } };
  });
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await p.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: Array.from({ length: 80 }, (_, i) => '## 节' + i + '\n\n正文内容 ' + i).join('\n') } });
  });
  await p.click('#btnRefreshPreview');
  await p.waitForTimeout(400);

  const gone = await p.evaluate(() => ({
    bar: !!document.getElementById('readingProgress'),
    fill: !!document.getElementById('readingProgressFill'),
  }));
  check('进度线元素已移除', !gone.bar && !gone.fill, JSON.stringify(gone));

  const bar = await p.evaluate(() => {
    const pv = document.getElementById('preview');
    const cs = getComputedStyle(pv);
    return { webkit: getComputedStyle(pv, '::-webkit-scrollbar').display, standard: cs.scrollbarWidth, gutter: cs.scrollbarGutter };
  });
  check('预览滚动条伪元素未隐藏', bar.webkit !== 'none', JSON.stringify(bar));
  check('预览 scrollbar-width 非 none', bar.standard !== 'none', bar.standard);
  check('预览滚动条槽位稳定', bar.gutter === 'stable', bar.gutter);

  const scrolled = await p.evaluate(() => {
    const pv = document.getElementById('preview');
    const max = pv.scrollHeight - pv.clientHeight;
    pv.scrollTop = max / 2;
    return { max, top: pv.scrollTop };
  });
  check('预览可正常滚动', scrolled.max > 0 && scrolled.top > 0, JSON.stringify(scrolled));

  const rail = await p.evaluate(() => ({
    exists: !!document.getElementById('outlineRailList'),
    items: document.querySelectorAll('#outlineRailList .rail-tick').length,
  }));
  check('章节导轨保留', rail.exists && rail.items > 0, JSON.stringify(rail));

  for (const theme of ['light', 'dark', 'sepia']) {
    await p.evaluate((t) => { document.body.className = 'mode-preview theme-' + t + ' rail-active'; }, theme);
    const thumb = await p.evaluate(() => getComputedStyle(document.getElementById('preview'), '::-webkit-scrollbar-thumb').backgroundColor);
    check(`${theme} 主题滚动条有颜色`, !!thumb && thumb !== 'rgba(0, 0, 0, 0)', thumb);
  }

  check('无页面错误', errors.length === 0, errors.join('; '));
  await b.close();
  console.log(`\n结果: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
