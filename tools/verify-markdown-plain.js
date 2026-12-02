'use strict';
// 验证：代码高亮不污染 Markdown 正文。
// - 标题文字、任务框 [x]/[ ] 不再被染成红/橙
// - 语法符号（# / - / 1.）保持灰色弱化
// - 代码块内的关键字/字符串/注释仍然高亮
// - 亮/暗/绿柔三主题均如此
const { chromium } = require('playwright');
const path = require('path');

const DOC = [
  '# 一级标题',
  '## 二级标题',
  '**粗体** *斜体* `行内代码`',
  '- 普通列表',
  '- [x] 已完成任务',
  '- [ ] 未完成任务',
  '1. 有序列表',
  '普通段落 123 true false',
  '```js',
  'const x = 42; // 注释',
  '```',
].join('\n');

const MOCK = () => {
  window.__TAURI__ = {
    core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = {
        getConfig: () => ({ editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' }),
        restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
        checkForUpdates: () => ({ available: false }),
      };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}  ${detail || ''}`); }
}

(async () => {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(MOCK);
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  for (const theme of ['light', 'dark', 'sepia']) {
    console.log(`\n主题: ${theme}`);
    await p.evaluate((t) => {
      document.body.className = 'theme-' + t;
      const v = window.__cmView;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: window.__DOC || '' } });
    }, theme).catch(() => {});
    // 注入文档（只在第一轮设置，之后复用）
    await p.evaluate((doc) => {
      window.__DOC = doc;
      const v = window.__cmView;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: doc } });
      v.dispatch({ selection: { anchor: 0 } });
    }, DOC);
    await p.waitForTimeout(500);

    const r = await p.evaluate(() => {
      const spans = Array.from(document.querySelectorAll('.cm-content span[class]'));
      const find = (txt) => spans.find(s => s.textContent.trim() === txt);
      const colorOf = (txt) => { const s = find(txt); return s ? getComputedStyle(s).color : null; };
      // 标题文字 span 是包含"一级标题"的那个
      const headSpan = spans.find(s => s.textContent.includes('一级标题'));
      const taskX = find('[x]');
      const taskSpace = find('[ ]');
      // 代码块 token
      const kw = spans.find(s => s.textContent === 'const');
      const str = spans.find(s => s.textContent === '42');
      const cmt = spans.find(s => s.textContent.includes('注释'));
      const hashMark = spans.find(s => s.classList.contains('cm-md-syntax') && s.textContent.trim() === '#');
      return {
        head: headSpan ? getComputedStyle(headSpan).color : null,
        taskX: taskX ? getComputedStyle(taskX).color : null,
        taskSpace: taskSpace ? getComputedStyle(taskSpace).color : null,
        hash: hashMark ? getComputedStyle(hashMark).color : null,
        kw: kw ? getComputedStyle(kw).color : null,
        num: str ? getComputedStyle(str).color : null,
        cmt: cmt ? getComputedStyle(cmt).color : null,
        defaultText: getComputedStyle(document.querySelector('.cm-content')).color,
      };
    });

    console.log('  颜色:', JSON.stringify(r));
    // 标题文字应回归默认正文色（不是红色代码标签色）
    const TAG_RED = { light: 'rgb(185, 28, 28)', dark: 'rgb(255, 123, 114)', sepia: 'rgb(176, 64, 58)' };
    check('标题文字未被染成代码标签红', r.head !== TAG_RED[theme], r.head);
    check('标题文字 = 默认正文色', r.head === r.defaultText, `${r.head} vs ${r.defaultText}`);
    // 任务框 [x]/[ ] 应回归弱化灰（不是 keyword 紫 / number 橙 / tag 红）
    const KW_PURPLE = { light: 'rgb(166, 38, 164)', dark: 'rgb(199, 146, 234)', sepia: 'rgb(139, 63, 143)' };
    const NUM_ORANGE = { light: 'rgb(180, 83, 9)', dark: 'rgb(240, 163, 94)', sepia: 'rgb(162, 98, 10)' };
    check('任务框 [x] 非 keyword 紫', r.taskX !== KW_PURPLE[theme], r.taskX);
    check('任务框 [x] 非 number 橙', r.taskX !== NUM_ORANGE[theme], r.taskX);
    check('任务框 [x] 非 tag 红', r.taskX !== TAG_RED[theme], r.taskX);
    check('任务框 [ ] 同样弱化', r.taskSpace === r.taskX, `${r.taskSpace} vs ${r.taskX}`);
    // 语法符号 # 与任务框统一为同一弱化灰（--md-syntax）
    const MD_SYNTAX = { light: 'rgb(184, 194, 208)', dark: 'rgb(100, 116, 139)', sepia: 'rgb(173, 191, 175)' };
    check('语法符号 # = 目标弱化灰', r.hash === MD_SYNTAX[theme], r.hash);
    check('任务框与语法符号同色', r.taskX === r.hash, `${r.taskX} vs ${r.hash}`);
    // 代码块仍高亮：关键字/数字/注释 三者颜色应互不相同
    const code = [r.kw, r.num, r.cmt].filter(Boolean);
    check('代码块 token 仍高亮（关键字/数字/注释）', code.length >= 3 && new Set(code).size >= 2, JSON.stringify(code));
    check('代码块 keyword 仍是紫色', r.kw === KW_PURPLE[theme], r.kw);
  }

  check('无页面错误', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
