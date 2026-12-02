// 验证章节导轨刻度与滚动条滑块之间有清晰间隙，不再挤成一条
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  ok ? pass++ : fail++;
};

async function openPage(browser, viewMode) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 } });
  await page.addInitScript((mode) => {
    window.__TAURI__ = { core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = {
        getConfig: () => ({ editor: { viewMode: mode, theme: 'light' }, workspace: 'C:/ws' }),
        restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
        checkForUpdates: () => ({ available: false })
      };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } }, event: { listen: () => Promise.resolve(() => {}) }, window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) } };
  }, viewMode);
  await page.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: Array.from({ length: 30 }, (_, i) => '## 节' + i + '\n\n正文内容 ' + i).join('\n') } });
  });
  await page.click('#btnRefreshPreview');
  await page.waitForTimeout(400);
  await page.evaluate(() => document.body.classList.add('rail-active'));
  await page.waitForTimeout(320);
  return page;
}

async function measure(page) {
  return page.evaluate(() => {
    const pv = document.getElementById('preview');
    const pr = pv.getBoundingClientRect();
    const tick = document.querySelector('.rail-tick');
    const tr = tick.getBoundingClientRect();
    const sw = parseFloat(getComputedStyle(tick, '::before').width) || 0;
    return {
      previewRight: pr.right,
      scrollbarLeft: pr.right - 9,
      tickBarRight: tr.right,
      tickBarLeft: tr.right - sw,
      gap: (pr.right - 9) - tr.right,
      mode: document.body.className
    };
  });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  for (const mode of ['split', 'preview']) {
    const page = await openPage(browser, mode);
    page.on('pageerror', (e) => errors.push(String(e)));
    const m = await measure(page);
    console.log(`  ${mode} mode measured:`, JSON.stringify(m));
    check(`${mode} 模式刻度与滑块间隙 >= 10px`, m.gap >= 10, `gap=${m.gap.toFixed(1)}px`);
    check(`${mode} 模式刻度在滑块左侧`, m.tickBarRight < m.scrollbarLeft, `tickRight=${m.tickBarRight.toFixed(1)} scrollLeft=${m.scrollbarLeft.toFixed(1)}`);
    check(`${mode} 模式刻度未压到正文（短横右端距预览右缘 >= 20px）`, (m.previewRight - m.tickBarRight) >= 20, `offset=${(m.previewRight - m.tickBarRight).toFixed(1)}px`);
    await page.close();
  }
  check('无页面错误', errors.length === 0, errors.join('; '));
  await browser.close();
  console.log(`\n结果: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
