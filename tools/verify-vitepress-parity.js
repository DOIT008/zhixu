// 验证本地预览与 VitePress 1.6.4 + 用户站点 custom.css 的逐项对齐
const { chromium } = require('playwright');
const path = require('path');

const source = [
  '# 一级标题',
  '',
  '## 二级标题',
  '',
  '### 三级标题',
  '',
  '[[toc]]',
  '',
  '---',
  '',
  '::: tip **自定义**提示',
  '提示内容',
  ':::',
  '',
  '::: info',
  '信息内容',
  ':::',
  '',
  '::: warning',
  '警告内容',
  ':::',
  '',
  '::: danger',
  '危险内容',
  ':::',
  '',
  '::: details 点击展开 {open}',
  '折叠内容',
  ':::',
  '',
  '::: raw',
  '**这段仍然解析 Markdown**',
  ':::',
  '',
  '::: code-group',
  '',
  '```js [a.js] {2}',
  'const a = 1',
  'const b = 2 // [!code highlight]',
  '```',
  '',
  '```ts [b.ts]',
  'const b: number = 2 // [!code ++]',
  '```',
  '',
  ':::',
  '',
  '> [!WARNING] 自定义警告标题',
  '> 警告内容',
  'lazy continuation',
  '',
  '> [!DANGER]',
  '> 危险内容',
  '',
  '```js:line-numbers=5 {1}',
  'const x = 1 // [!code focus]',
  'const y = 2',
  '```',
  ''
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
          readFile: () => '# 标题\n正文',
          getWorkspace: () => '',
          checkForUpdates: () => ({ available: false })
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {} }) }
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(500);

  await page.evaluate((text) => {
    const view = window.__cmView;
    if (!view) throw new Error('CM6 view 未初始化');
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, source);
  await page.waitForTimeout(500);

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });
  const snap = await page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const qa = (sel) => Array.from(document.querySelectorAll(sel));
    const cs = (sel) => q(sel) ? getComputedStyle(q(sel)) : null;
    const pseudo = (sel, prop) => q(sel) ? getComputedStyle(q(sel), '::before')[prop] : '';
    return {
      hrColor: cs('.markdown-body hr')?.borderTopColor,
      hrMargin: cs('.markdown-body hr')?.marginTop,
      tocNav: !!q('.markdown-body nav.table-of-contents'),
      tocTitle: !!q('.markdown-body .vp-toc-title'),
      tocLinks: qa('.markdown-body nav.table-of-contents li a').map((a) => a.getAttribute('href')),
      tipClass: !!q('.markdown-body .vp-admonition.custom-block.tip'),
      tipTitle: q('.markdown-body .vp-admonition.tip .vp-admonition-title')?.textContent,
      tipBorder: cs('.markdown-body .vp-admonition.tip')?.borderTopColor,
      tipBg: cs('.markdown-body .vp-admonition.tip')?.backgroundColor,
      tipMask: pseudo('.markdown-body .vp-admonition.tip .vp-admonition-title', 'maskImage'),
      infoBorder: cs('.markdown-body .vp-admonition.info')?.borderTopColor,
      infoMask: pseudo('.markdown-body .vp-admonition.info .vp-admonition-title', 'maskImage'),
      warningBorder: cs('.markdown-body .vp-admonition.warning')?.borderTopColor,
      dangerBorder: cs('.markdown-body .vp-admonition.danger')?.borderTopColor,
      detailsOpen: q('.markdown-body .vp-details.details')?.hasAttribute('open'),
      detailsClass: !!q('.markdown-body .vp-details.custom-block.details'),
      rawParsed: !!q('.markdown-body .vp-raw strong'),
      tabs: qa('.markdown-body .vp-code-group .tabs .vp-code-tab').map((b) => b.textContent),
      panels: qa('.markdown-body .vp-code-group .vp-code-panel').length,
      activeTabBar: q('.markdown-body .vp-code-tab.active')
        ? getComputedStyle(q('.markdown-body .vp-code-tab.active'), '::after').backgroundColor : '',
      codeBg: cs('.markdown-body div.language-js')?.backgroundColor,
      codeLang: q('.markdown-body div.language-js > span.lang')?.textContent,
      copyBtn: !!q('.markdown-body div.language-js > button.copy'),
      copyOpacity: cs('.markdown-body div.language-js > button.copy')?.opacity,
      lineNumbers: qa('.markdown-body > div.language-js .line-numbers-wrapper .line-number').map((s) => s.textContent),
      highlighted: !!q('.markdown-body div.language-js .vp-line.highlighted'),
      diffAdd: !!q('.markdown-body .vp-line.diff.add'),
      focused: !!q('.markdown-body div.language-js.has-focused-lines'),
      warningTitles: qa('.markdown-body .vp-admonition.warning .vp-admonition-title').map((el) => el.textContent),
      alertDangerTitle: q('.markdown-body .vp-admonition.danger .vp-admonition-title')?.textContent,
      alertBadge: !!q('.markdown-body .vp-admonition-badge'),
      emojiTitle: /[💡⚠️🚨ℹ️❗]/.test(q('.markdown-body .vp-admonition .vp-admonition-title')?.textContent || '')
    };
  });

  check('分割线颜色为 VitePress divider', snap.hrColor === 'rgb(226, 226, 227)', snap.hrColor);
  check('分割线间距为 32px', snap.hrMargin === '32px', snap.hrMargin);
  check('[[toc]] 使用 nav.table-of-contents', snap.tocNav, String(snap.tocNav));
  check('[[toc]] 无本地「目录」标题', !snap.tocTitle, String(snap.tocTitle));
  check('[[toc]] 只列 h2/h3', snap.tocLinks.join(',') === '#二级标题,#三级标题', snap.tocLinks.join(','));
  check('tip 容器类名为 custom-block tip', snap.tipClass, String(snap.tipClass));
  check('tip 自定义标题内联 Markdown 生效', snap.tipTitle === '自定义提示', snap.tipTitle);
  check('tip 边框为优化后柔绿 #bcdcc9', snap.tipBorder === 'rgb(188, 220, 201)', snap.tipBorder);
  check('tip 背景为优化后柔绿 #eef7f2', snap.tipBg === 'rgb(238, 247, 242)', snap.tipBg);
  check('tip 图标为灯泡', /M9 18h6/.test(snap.tipMask || ''), (snap.tipMask || '').slice(0, 70));
  check('info 边框为优化后冷灰蓝 #a9b8c9', snap.infoBorder === 'rgb(169, 184, 201)', snap.infoBorder);
  check('info 图标为圆圈 i', /%3Ccircle|circle/.test(snap.infoMask || ''), (snap.infoMask || '').slice(0, 70));
  check('warning 边框为优化后柔黄 #d8bc85', snap.warningBorder === 'rgb(216, 188, 133)', snap.warningBorder);
  check('danger 边框为优化后柔红 #d8a0a0', snap.dangerBorder === 'rgb(216, 160, 160)', snap.dangerBorder);
  check('details 支持 {open} 且类名对齐', snap.detailsOpen && snap.detailsClass, `${snap.detailsOpen}/${snap.detailsClass}`);
  check('raw 内部 Markdown 仍解析', snap.rawParsed, String(snap.rawParsed));
  check('code-group 标签页标题', snap.tabs.join(',') === 'a.js,b.ts', snap.tabs.join(','));
  check('code-group 面板数 2', snap.panels === 2, String(snap.panels));
  check('code-group 激活条为品牌绿', snap.activeTabBar === 'rgb(66, 184, 131)', snap.activeTabBar);
  check('代码块背景为 VitePress #f6f6f7', snap.codeBg === 'rgb(246, 246, 247)', snap.codeBg);
  check('代码块显示语言标签', snap.codeLang === 'js', snap.codeLang);
  check('代码块有复制按钮', snap.copyBtn, String(snap.copyBtn));
  check('复制按钮默认隐藏', snap.copyOpacity === '0', snap.copyOpacity);
  check('行号从 5 开始', snap.lineNumbers.join(',') === '5,6', snap.lineNumbers.join(','));
  check('{} 与 [!code highlight] 行高亮生效', snap.highlighted, String(snap.highlighted));
  check('[!code ++] 生成 diff add', snap.diffAdd, String(snap.diffAdd));
  check('[!code focus] 生成聚焦容器', snap.focused, String(snap.focused));
  check('GitHub Alert 自定义标题生效', snap.warningTitles.includes('自定义警告标题'), snap.warningTitles.join(','));
  check('GitHub Alert [!DANGER] 标题走站点 labels', snap.alertDangerTitle === '警告', snap.alertDangerTitle);
  check('GitHub Alert 无英文徽章', !snap.alertBadge, String(snap.alertBadge));
  check('GitHub Alert 标题无 emoji', !snap.emojiTitle, String(snap.emojiTitle));

  await page.hover('.markdown-body div.language-js');
  await page.waitForTimeout(350);
  const hoverOpacity = await page.evaluate(() => getComputedStyle(document.querySelector('.markdown-body div.language-js > button.copy')).opacity);
  check('悬浮代码块显示复制按钮', hoverOpacity === '1', hoverOpacity);

  await page.click('.markdown-body div.language-js > button.copy');
  await page.waitForTimeout(100);
  const copied = await page.evaluate(() => document.querySelector('.markdown-body div.language-js > button.copy').classList.contains('copied'));
  check('复制按钮点击后显示已复制', copied, String(copied));

  // Frontmatter 嵌套 YAML 保真：打开对话框改标题，保存后嵌套数组仍在。
  const fmSource = [
    '---',
    'title: 旧标题',
    'description: 描述',
    'tags:',
    '  - threejs',
    '  - vitepress',
    '# 注释保留',
    '---',
    '',
    '# 正文'
  ].join('\n');
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, fmSource);
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('[data-action="insert:frontmatter"]').click());
  await page.waitForTimeout(150);
  const fmExtra = await page.inputValue('#fmExtra');
  check('Frontmatter 对话框原样保留嵌套 YAML', fmExtra.includes('tags:\n  - threejs\n  - vitepress\n# 注释保留'), JSON.stringify(fmExtra));
  await page.fill('#fmTitle', '新标题');
  await page.click('#btnFrontmatterSave');
  await page.waitForTimeout(150);
  const fmAfter = await page.evaluate(() => window.__cmView.state.doc.toString());
  check('保存后嵌套 YAML 未退化', fmAfter.includes('  - threejs') && fmAfter.includes('  - vitepress') && fmAfter.includes('# 注释保留'), fmAfter.slice(0, 120));
  check('保存后标题已更新', fmAfter.includes('title: 新标题'), fmAfter.slice(0, 60));

  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  // 截图：回到完整语法样例
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, source);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((el) => el.remove()));
  await page.locator('#previewPane').screenshot({ path: path.resolve(__dirname, 'vitepress-parity.png') });
  await page.evaluate(() => {
    const preview = document.getElementById('preview');
    if (preview) preview.scrollTop = preview.scrollHeight;
  });
  await page.waitForTimeout(150);
  await page.locator('#previewPane').screenshot({ path: path.resolve(__dirname, 'vitepress-parity-code.png') });

  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail ? ' (' + r.detail + ')' : ''}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} 通过`);
  console.log('截图：tools/vitepress-parity.png、tools/vitepress-parity-code.png');
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})();
