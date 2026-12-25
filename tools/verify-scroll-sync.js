// 验证书刊装饰下编辑区→预览区的语义锚点同步滚动精度
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const SECTIONS = 6;
const SAMPLE = [
  '# 同步滚动测试',
  '',
  ...Array.from({ length: SECTIONS }, (_, i) => [
    `## 章节 ${i + 1}`,
    '',
    `这是第 ${i + 1} 章的正文，用于拉开源码与预览之间的距离。`.repeat(6),
    '',
    '```js',
    `const chapter = ${i + 1};`,
    'console.log(chapter);',
    '```',
    '',
    '| 项目 | 说明 |',
    '| --- | --- |',
    '| 锚点 | 章节标题 |',
    '| 内容 | 正文段落 |',
    '',
  ].join('\n')).flat(),
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light', readingStyle: 'scroll', previewWidth: 760, paperDecor: true, pageTurn: true }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        return Promise.resolve(n === 'getConfig' ? config : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((md) => {
    window.__cmView.dispatch({ changes: { from: 0, to: window.__cmView.state.doc.length, insert: md } });
  }, SAMPLE);
  await page.waitForFunction(() => document.querySelectorAll('#preview h2').length === 6, null, { timeout: 5000 });
  await page.waitForTimeout(220);

  for (let i = 0; i < SECTIONS; i++) {
    const res = await page.evaluate((idx) => {
      const view = window.__cmView;
      const text = `## 章节 ${idx + 1}`;
      const lineNo = view.state.doc.toString().split('\n').findIndex(l => l === text);
      const line = view.state.doc.line(lineNo + 1);
      view.scrollDOM.scrollTop = Math.max(0, view.lineBlockAt(line.from).top);
      view.scrollDOM.dispatchEvent(new Event('scroll'));
      return lineNo;
    }, i);
    await page.waitForTimeout(90);
    const offset = await page.evaluate((idx) => {
      const h2 = document.querySelectorAll('#preview h2')[idx];
      const p = document.getElementById('preview');
      return Math.round(h2.getBoundingClientRect().top - p.getBoundingClientRect().top);
    }, i);
    // 源码行高与预览排版行高不同，允许约 2~3 行的语义区间偏差
    check(`章节 ${i + 1}（源码第 ${res + 1} 行）与预览标题对齐`, Math.abs(offset) <= 100, `offset=${offset}px`);
  }

  // 滚到底部：预览应接近真实内容末尾（不被页脚落款拉偏）
  const bottom = await page.evaluate(() => {
    const view = window.__cmView;
    view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
    view.scrollDOM.dispatchEvent(new Event('scroll'));
    return null;
  });
  await page.waitForTimeout(90);
  const tail = await page.evaluate(() => {
    const p = document.getElementById('preview');
    const children = [...p.children].filter(el => !['book-meta', 'book-colophon', 'book-seal', 'book-progress'].includes(el.classList[0]));
    const last = children[children.length - 1];
    return Math.round(last.getBoundingClientRect().bottom - p.getBoundingClientRect().bottom);
  });
  check('滚到底部时预览末段进入视口（不被落款拉偏）', tail <= 80, `tail=${tail}px`);
  check('无未捕获 JS 错误', errors.length === 0, errors.join('; '));

  console.log(`\n${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
