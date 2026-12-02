// 验证 Shiki 离线高亮：初始化、多语言 token、双主题 CSS 变量、VitePress 行结构保留、降级路径
const { chromium } = require('playwright');
const path = require('path');

const source = [
  '```js',
  'const answer = 42',
  'function greet(name) {',
  '  return `Hello, ${name}` // [!code highlight]',
  '}',
  '```',
  '',
  '```python',
  'def hello(name):',
  '    return f"Hi {name}"',
  '```',
  '',
  '```go',
  'package main',
  'func main() {}',
  '```',
  '',
  '```css',
  '.foo { color: red; }',
  '```',
  '',
  '```bash',
  'echo "$HOME"',
  '```',
  '',
  '```not-a-real-language',
  'plain text line',
  '```',
  '',
  '::: code-group',
  '',
  '```js [npm]',
  'const a = 1',
  '```',
  '',
  '```ts [pnpm]',
  'const b: number = 2',
  '```',
  '',
  ':::'
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const table = {
          getConfig: () => config,
          saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => null,
          getTree: () => [],
          getGithubConfig: () => null,
          listRecentFiles: () => [],
          readFile: () => '# 标题',
          getWorkspace: () => '',
          checkForUpdates: () => ({ available: false })
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {} }) }
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => window.ShikiBundle && window.ShikiBundle.isReady && window.ShikiBundle.isReady(), { timeout: 15000 });

  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    // 直接注入渲染结果，绕开 app.js 的编辑器事件链（本脚本只验证渲染器本身）
    const target = document.querySelector('#previewBody .markdown-body');
    if (target) target.innerHTML = window.MarkdownRender.render(text);
  }, source);
  await page.waitForTimeout(200);

  const snap = await page.evaluate(() => {
    const q = (s, root = document) => root.querySelector(s);
    const qa = (s, root = document) => Array.from(root.querySelectorAll(s));
    const preview = q('#previewBody .markdown-body');
    const codeBlocks = qa('div[class*="language-"]', preview);
    const jsBlock = codeBlocks.find((b) => b.classList.contains('language-js'));
    const pyBlock = codeBlocks.find((b) => b.classList.contains('language-python'));
    const goBlock = codeBlocks.find((b) => b.classList.contains('language-go'));
    const cssBlock = codeBlocks.find((b) => b.classList.contains('language-css'));
    const bashBlock = codeBlocks.find((b) => b.classList.contains('language-bash'));
    const fallbackBlock = codeBlocks.find((b) => b.classList.contains('language-not-a-real-language'));
    const group = q('.vp-code-group', preview);
    const groupJs = group && q('.vp-code-panel[data-index="0"] div[class*="language-"]', group);
    const validToken = (el) => el && el.classList.contains('shiki-tok');
    const tokStyle = (block) => {
      const t = q('.shiki-tok', block);
      return t ? t.getAttribute('style') : '';
    };
    return {
      ready: window.ShikiBundle.isReady(),
      langCount: window.ShikiBundle.supportedLanguages().length,
      jsTokenCount: qa('.shiki-tok', jsBlock).length,
      jsTokenStyle: tokStyle(jsBlock),
      pyTokenCount: qa('.shiki-tok', pyBlock).length,
      goTokenCount: qa('.shiki-tok', goBlock).length,
      cssTokenCount: qa('.shiki-tok', cssBlock).length,
      bashTokenCount: qa('.shiki-tok', bashBlock).length,
      fallbackTokenCount: qa('.shiki-tok', fallbackBlock).length,
      fallbackTokekCount: qa('.tok-keyword', fallbackBlock).length,
      lineNumbers: qa('.line-number', jsBlock).length,
      copyBtn: !!q('button.copy', jsBlock),
      langLabel: q('span.lang', jsBlock)?.textContent,
      highlightLine: !!q('.vp-line.highlighted', jsBlock),
      groupJsTokenCount: qa('.shiki-tok', groupJs).length,
      jsColorLight: getComputedStyle(q('.shiki-tok', jsBlock)).color,
      shikiStyleOnToken: !!q('.shiki-tok[style*="--shiki-light"]', jsBlock)
    };
  });

  // 切到暗色主题，验证颜色变量切换
  await page.evaluate(() => document.body.classList.add('theme-dark'));
  await page.waitForTimeout(100);
  const darkColor = await page.evaluate(() => {
    const jsBlock = Array.from(document.querySelectorAll('div[class*="language-"]')).find((b) => b.classList.contains('language-js'));
    return getComputedStyle(jsBlock.querySelector('.shiki-tok')).color;
  });

  const results = [];
  const check = (name, cond, extra) => results.push({ name, ok: !!cond, extra: extra || '' });

  check('Shiki 初始化成功', snap.ready);
  check('首屏核心语言 >= 15', snap.langCount >= 15, snap.langCount);
  check('JS 有真实 token', snap.jsTokenCount > 4, snap.jsTokenCount);
  check('JS token 带双主题 CSS 变量', snap.shikiStyleOnToken && /--shiki-light/.test(snap.jsTokenStyle) && /--shiki-dark/.test(snap.jsTokenStyle), snap.jsTokenStyle);
  check('Python 有真实 token', snap.pyTokenCount > 2, snap.pyTokenCount);
  check('Go 有真实 token', snap.goTokenCount > 2, snap.goTokenCount);
  check('CSS 有真实 token', snap.cssTokenCount > 2, snap.cssTokenCount);
  check('Bash 有真实 token', snap.bashTokenCount > 1, snap.bashTokenCount);
  check('未覆盖语言降级为正则（无 Shiki token）', snap.fallbackTokenCount === 0, snap.fallbackTokenCount);
  check('行号结构保留', snap.lineNumbers === 4, snap.lineNumbers);
  check('复制按钮保留', snap.copyBtn);
  check('语言标签保留', snap.langLabel === 'js', snap.langLabel);
  check('行高亮标记保留', snap.highlightLine);
  check('code-group 内代码块也用 Shiki', snap.groupJsTokenCount > 2, snap.groupJsTokenCount);
  check('亮色主题 token 使用浅色变量', snap.jsColorLight && snap.jsColorLight !== 'rgb(255, 255, 255)', snap.jsColorLight);
  check('暗色主题 token 颜色改变', darkColor && darkColor !== snap.jsColorLight, `light=${snap.jsColorLight} dark=${darkColor}`);
  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  const passed = results.filter((r) => r.ok).length;
  results.forEach((r) => console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.extra ? ' :: ' + r.extra : ''}`));
  console.log(`\n${passed}/${results.length} 检查通过`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
})();
