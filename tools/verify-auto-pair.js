'use strict';
// 验证：打字零摩擦——成对符号自动补全、跳过闭合符、选区包裹、列表不误伤、输入法不受干扰
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail == null ? '' : detail); }
};

(async () => {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => {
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
  });
  await p.goto('file://' + path.resolve('src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  // 用 CM6 的 dispatch 插入字符来模拟键入；inputHandler 会被 ExecCommand 之外的输入路径触发吗？
  // 实际上 inputHandler 只在 beforeinput/DOM 输入时触发。这里用 Playwright 真实 keyboard.type。
  async function type(text) {
    await p.evaluate(() => { const v = window.__cmView; v.focus(); });
    await p.keyboard.type(text, { delay: 8 });
    await p.waitForTimeout(60);
  }
  async function state() {
    return p.evaluate(() => {
      const v = window.__cmView;
      const s = v.state.selection.main;
      return { doc: v.state.doc.toString(), from: s.from, to: s.to };
    });
  }
  async function setDoc(doc, from, to) {
    await p.evaluate(([d, f, t]) => {
      const v = window.__cmView;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: d }, selection: { anchor: f ?? d.length, head: t ?? f ?? d.length } });
    }, [doc, from, to]);
    await p.waitForTimeout(40);
  }

  console.log('\n== 空选区补全 ==');
  await setDoc('');
  await type('(');
  let r = await state();
  check('输入 ( 补成 ()', r.doc === '()', JSON.stringify(r));
  check('光标在括号中间', r.from === 1 && r.to === 1, JSON.stringify(r));

  await setDoc('');
  await type('[');
  r = await state();
  check('输入 [ 补成 []', r.doc === '[]', JSON.stringify(r));

  await setDoc('');
  await type('{');
  r = await state();
  check('输入 { 补成 {}', r.doc === '{}', JSON.stringify(r));

  await setDoc('');
  await type('“');
  r = await state();
  check('中文左引号补全', r.doc === '“”', JSON.stringify(r));

  console.log('\n== 跳过闭合符 ==');
  await setDoc('()', 1, 1);
  await type(')');
  r = await state();
  check('在 ) 前输入 ) 不重复', r.doc === '()', JSON.stringify(r));
  check('光标越过闭合符', r.from === 2, JSON.stringify(r));

  await setDoc('[]', 1, 1);
  await type(']');
  r = await state();
  check('在 ] 前输入 ] 不重复', r.doc === '[]', JSON.stringify(r));

  console.log('\n== 选区包裹 ==');
  await setDoc('你好', 0, 2);
  await type('`');
  r = await state();
  check('选区包裹反引号', r.doc === '`你好`', JSON.stringify(r));
  check('选区选中包裹内容', r.from === 1 && r.to === 3, JSON.stringify(r));

  await setDoc('你好', 0, 2);
  await type('*');
  r = await state();
  check('选区包裹斜体', r.doc === '*你好*', JSON.stringify(r));

  await setDoc('你好', 0, 2);
  await type('“');
  r = await state();
  check('选区包裹中文引号', r.doc === '“你好”', JSON.stringify(r));

  await setDoc('你好', 0, 2);
  await type('*');
  await type('*');
  r = await state();
  check('连按两次 * 得粗体', r.doc === '**你好**', JSON.stringify(r));

  console.log('\n== 列表/分割线不误伤 ==');
  await setDoc('- ', 2, 2);
  await type('*');
  r = await state();
  check('列表里输入 * 不自动补', r.doc === '- *', JSON.stringify(r));

  await setDoc('***', 0, 0);
  await type('*');
  r = await state();
  check('行首输入 * 不自动补', r.doc === '****', JSON.stringify(r));

  console.log('\n== 已有闭合符不重复补 ==');
  await setDoc('()', 1, 1);
  await type('(');
  r = await state();
  check('括号内再输入 ( 会成对', r.doc === '(())', JSON.stringify(r));

  console.log('\n== 操作级撤销与光标恢复 ==');
  await setDoc('');
  await type('abc');
  r = await state();
  check('连续快速输入算一步', r.doc === 'abc', JSON.stringify(r));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
  r = await state();
  check('一次撤销回到空文档', r.doc === '' && r.from === 0, JSON.stringify(r));

  await setDoc('hello', 2, 2);
  await type('X');
  r = await state();
  check('中间插入 X', r.doc === 'heXllo' && r.from === 3, JSON.stringify(r));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
  r = await state();
  check('撤销恢复文稿与插入前光标', r.doc === 'hello' && r.from === 2, JSON.stringify(r));
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(80);
  r = await state();
  check('重做恢复插入后光标', r.doc === 'heXllo' && r.from === 3, JSON.stringify(r));

  await setDoc('');
  await type('A'); await p.waitForTimeout(750); await type('B');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
  r = await state();
  check('停顿后分步撤销', r.doc === 'A' && r.from === 1, JSON.stringify(r));

  console.log('\n== 常用格式快捷键 ==');
  const formatCases = [
    ['Control+b', '**hello**', 'Ctrl+B 粗体'],
    ['Control+i', '*hello*', 'Ctrl+I 斜体'],
    ['Control+u', '<u>hello</u>', 'Ctrl+U 下划线'],
    ['Control+Shift+x', '~~hello~~', 'Ctrl+Shift+X 删除线'],
    ['Control+Shift+h', '<mark>hello</mark>', 'Ctrl+Shift+H 高亮'],
    ['Control+Shift+c', '`hello`', 'Ctrl+Shift+C 行内代码'],
    ['Control+l', '[hello](https://example.com)', 'Ctrl+L 链接'],
    ['Control+Shift+7', '1. hello', 'Ctrl+Shift+7 有序列表'],
    ['Control+Shift+8', '- hello', 'Ctrl+Shift+8 无序列表'],
    ['Control+Shift+q', '> hello', 'Ctrl+Shift+Q 引用'],
  ];
  for (const [key, want, name] of formatCases) {
    await setDoc('hello', 0, 5);
    await p.keyboard.press(key);
    await p.waitForTimeout(60);
    r = await state();
    check(name, r.doc === want, JSON.stringify(r));
  }

  await setDoc('hello', 0, 5);
  await p.keyboard.press('Control+b'); await p.waitForTimeout(60);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(60);
  r = await state();
  check('格式快捷键可被撤销', r.doc === 'hello', JSON.stringify(r));
  await p.keyboard.press('Control+y'); await p.waitForTimeout(60);
  r = await state();
  check('格式快捷键可被重做', r.doc === '**hello**', JSON.stringify(r));

  console.log('\n== 无页面错误 ==');
  check('无 pageerror', errs.length === 0, errs.slice(0, 3));

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
