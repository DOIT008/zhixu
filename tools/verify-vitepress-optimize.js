// 验证 A 档视觉统一 + B 档能力补齐的落地效果
const { chromium } = require('playwright');
const path = require('path');

const source = [
  '# 一级标题',
  '',
  '这里有 [站外链接](https://example.com) 和 [页内链接](#一级标题)，还有 `行内代码` 和 :zebra:。',
  '',
  '- [x] 完成项',
  '- [ ] 待办项',
  '',
  '| 功能 | 说明 |',
  '| --- | --- |',
  '| 标题 | 带锚点 |',
  '| 表格 | 斑马纹 |',
  '',
  '> 引用一段话。',
  '>',
  '> 第二段。',
  '',
  '---',
  '',
  '## 二级标题',
  '',
  '[[toc]]',
  '',
  '::: code-group',
  '',
  '```js [npm]',
  'const a = 1',
  '```',
  '',
  '```ts [pnpm]',
  'const b = 2',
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
    // 本套件校验 VitePress 经典排版一致性，显式使用 classic 阅读风格
    const config = { editor: { viewMode: 'split', theme: 'light', readingStyle: 'classic' }, workspace: '' };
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
  await page.waitForTimeout(500);
  await page.evaluate(() => { try { localStorage.clear(); } catch (_e) {} });

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });

  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, source);
  await page.waitForTimeout(500);

  const snap = await page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const qa = (sel) => Array.from(document.querySelectorAll(sel));
    const cs = (sel) => q(sel) ? getComputedStyle(q(sel)) : null;
    return {
      anchors: qa('.markdown-body .header-anchor').length,
      anchorOpacity: cs('.markdown-body h2 .header-anchor')?.opacity,
      anchorColor: cs('.markdown-body h2 .header-anchor')?.color,
      h2Border: cs('.markdown-body h2')?.borderBottomColor,
      extCount: qa('.markdown-body a.external-link').length,
      extAfter: q('.markdown-body a.external-link') ? getComputedStyle(q('.markdown-body a.external-link'), '::after').maskImage : '',
      linkColor: cs('.markdown-body a')?.color,
      linkDecoration: cs('.markdown-body a')?.textDecorationLine,
      inlineBg: cs('.markdown-body code.inline-code')?.backgroundColor,
      inlineColor: cs('.markdown-body code.inline-code')?.color,
      quoteBorder: cs('.markdown-body blockquote')?.borderLeftColor,
      quoteBg: cs('.markdown-body blockquote')?.backgroundColor,
      quoteParas: qa('.markdown-body blockquote p').length,
      imgShadow: cs('.markdown-body img')?.boxShadow,
      tableBorder: cs('.markdown-body th')?.borderTopColor,
      trZebra: cs('.markdown-body tr:nth-child(2n)')?.backgroundColor,
      checkboxBorder: cs('.markdown-body li.task input[type=checkbox]')?.borderColor,
      tocLinks: qa('.markdown-body nav.table-of-contents li a').map((a) => a.getAttribute('href')),
      codeTabs: qa('.markdown-body .vp-code-tab').map((b) => b.textContent),
      activeTab: q('.markdown-body .vp-code-tab.active')?.textContent,
      emojiZebra: (q('#preview .markdown-body')?.textContent || document.body.textContent || '').includes('🦓')
    };
  });

  check('标题带 hover 锚点', snap.anchors >= 2, String(snap.anchors));
  check('锚点默认隐藏', snap.anchorOpacity === '0', snap.anchorOpacity);
  check('锚点为品牌绿', snap.anchorColor === 'rgb(66, 184, 131)', snap.anchorColor);
  check('h2 边框用 divider', snap.h2Border === 'rgb(226, 226, 227)', snap.h2Border);
  check('外链识别为 external-link', snap.extCount === 1, String(snap.extCount));
  check('外链带箭头图标', /svg|mask|url/i.test(snap.extAfter || ''), (snap.extAfter || '').slice(0, 50));
  check('链接为品牌绿', snap.linkColor === 'rgb(66, 184, 131)', snap.linkColor);
  check('链接默认无下划线', snap.linkDecoration === 'none', snap.linkDecoration);
  check('行内代码背景为 bg-soft', snap.inlineBg === 'rgb(246, 246, 247)', snap.inlineBg);
  check('行内代码正文色', snap.inlineColor === 'rgb(60, 60, 67)', snap.inlineColor);
  check('引用左边框为 divider', snap.quoteBorder === 'rgb(226, 226, 227)', snap.quoteBorder);
  check('引用背景为 bg-soft', snap.quoteBg === 'rgb(246, 246, 247)', snap.quoteBg);
  check('引用多段渲染为多个 p', snap.quoteParas >= 2, String(snap.quoteParas));
  check('表格边框为 divider', snap.tableBorder === 'rgb(226, 226, 227)', snap.tableBorder);
  check('表格斑马纹生效', snap.trZebra === 'rgb(246, 246, 247)', snap.trZebra);
  check('任务勾选框边框用品牌绿（自绘样式）', snap.checkboxBorder === 'rgb(66, 184, 131)', snap.checkboxBorder);
  check('toc 默认只列 h2/h3', snap.tocLinks.join(',') === '#二级标题', snap.tocLinks.join(','));
  check('Emoji 扩充项 :zebra: 生效', snap.emojiZebra, String(snap.emojiZebra));
  check('代码组标签为 npm/pnpm', snap.codeTabs.join(',') === 'npm,pnpm', snap.codeTabs.join(','));

  // hover 锚点
  await page.hover('.markdown-body h2');
  await page.waitForTimeout(250);
  const hoverAnchor = await page.evaluate(() => getComputedStyle(document.querySelector('.markdown-body h2 .header-anchor')).opacity);
  check('hover 标题显示锚点', hoverAnchor === '1', hoverAnchor);

  // 代码组记忆：点击 pnpm → 改文档 → 再改回，应仍选中 pnpm
  await page.click('.markdown-body .vp-code-tab:nth-child(2)');
  await page.waitForTimeout(100);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('zhixu-code-tab') || '{}'));
  check('代码组选择写入 localStorage', stored.pnpm === true, JSON.stringify(stored));
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, '# 临时\n\n[[toc]]');
  await page.waitForTimeout(200);
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, source);
  await page.waitForTimeout(300);
  const restored = await page.evaluate(() => document.querySelector('.markdown-body .vp-code-tab.active')?.textContent);
  check('代码组选择跨文档恢复', restored === 'pnpm', restored);

  // frontmatter outline 覆盖
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, '---\noutline: [2, 4]\n---\n\n## A\n### B\n#### C\n\n[[toc]]');
  await page.waitForTimeout(250);
  const outlineLinks = await page.evaluate(() => Array.from(document.querySelectorAll('.markdown-body nav.table-of-contents li a')).map((a) => a.textContent));
  check('frontmatter outline [2,4] 生效', outlineLinks.join(',') === 'A,B,C', outlineLinks.join(','));

  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail ? ' (' + r.detail + ')' : ''}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} 通过`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})();
