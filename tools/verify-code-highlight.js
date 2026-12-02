// 验证编辑区（CM6）代码块语法高亮：多语言 + 三主题适配
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  ok ? pass++ : fail++;
};

const DEFAULT_LIGHT = 'rgb(22, 32, 46)';
const LANG_CASES = [
  ['js',      'import axios from "axios";', 'import'],
  ['python',  'def greet():',               'def'],
  ['go',      'package main',               'package'],
  ['java',    'public class Main',          'public'],
  ['cpp',     'int main()',                 'int'],
  ['sql',     'SELECT * FROM users',        'SELECT'],
  ['bash',    'echo "hi" # comment',        'echo'],
  ['yaml',    'key: value',                 'key'],
  ['rust',    'fn main()',                  'fn'],
  ['json',    '{"name": "test"}',           'name'],
  ['css',     'body { color: red; }',       'body'],
  ['html',    '<div class="x">hi</div>',    'div'],
  ['typescript', 'const x: number = 1;',    'const'],
];

(async () => {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = { getConfig: () => ({ editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' }), restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }) };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } }, event: { listen: () => Promise.resolve(() => {}) }, window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) } };
  });
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  async function setDoc(lang, code) {
    await p.evaluate(({ lang, code }) => {
      const v = window.__cmView;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: '```' + lang + '\n' + code + '\n```' } });
    }, { lang, code });
    // 语言包异步加载，等语法树解析完成
    await p.waitForFunction(() => {
      const out = [];
      window.CM6.syntaxTree(window.__cmView.state).iterate({ enter(n) { if (n.name) out.push(n.name); } });
      return out.some(x => x.includes('Keyword') || x.includes('String') || x.includes('Comment') || x.includes('Number') || x.includes('Name') || x.includes('Atom') || x.includes('Type') || x.includes('variable') || x.includes('def') || x.includes('select'));
    }, null, { timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(100);
  }

  function sample() {
    return p.evaluate(() => {
      const spans = Array.from(document.querySelectorAll('.cm-content span[class]')).filter(s => !s.classList.contains('cm-md-syntax'));
      const colored = spans.filter(s => {
        const c = getComputedStyle(s).color;
        return c !== 'rgb(22, 32, 46)' && c !== 'rgb(30, 41, 59)' && c !== 'rgba(0, 0, 0, 0)';
      });
      return {
        count: spans.length,
        colors: Array.from(new Set(colored.map(s => getComputedStyle(s).color))),
        tokens: colored.slice(0, 4).map(s => ({ t: s.textContent.slice(0, 12), c: getComputedStyle(s).color }))
      };
    });
  }

  // 1. 多语言：逐个载入短文档，确认至少有一个 token 着色
  for (const [lang, code, token] of LANG_CASES) {
    await setDoc(lang, code);
    const s = await sample();
    console.log(`  ${lang}:`, JSON.stringify(s.tokens));
    check(`${lang} 代码块着色`, s.colors.length >= 1, `${s.colors.length} 色`);
  }

  // 2. 三主题：用 JS 短文档，确认颜色随主题变化
  await setDoc('js', 'import axios from "axios";\nconst n = 3000; // note');
  const themeColors = {};
  for (const theme of ['light', 'dark', 'sepia']) {
    await p.evaluate((t) => { document.body.className = 'mode-split theme-' + t; }, theme);
    await p.waitForTimeout(100);
    const s = await sample();
    themeColors[theme] = s.colors;
    console.log(`  ${theme}:`, JSON.stringify(s.colors));
    check(`${theme} 至少 3 种高亮色`, s.colors.length >= 3, `${s.colors.length} 色`);
  }
  check('暗色配色与亮色不同', JSON.stringify(themeColors.dark) !== JSON.stringify(themeColors.light));
  check('绿柔配色与亮色不同', JSON.stringify(themeColors.sepia) !== JSON.stringify(themeColors.light));

  check('无页面错误', errors.length === 0, errors.join('; '));
  await b.close();
  console.log(`\n结果: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
