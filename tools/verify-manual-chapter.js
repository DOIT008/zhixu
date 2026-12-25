// 验证标题自带手写编号时不重复插入自动章节编号、计数器同步，以及提示块 1px 细线 border + 6px 圆角
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const SAMPLE = [
  '# 排查手册',
  '',
  '## 11 环境准备',
  '内容',
  '',
  '## 12 找不到某个 addon 模块',
  '检查导入路径是不是 `three/addons/...`。',
  '',
  '::: tip 最后的建议',
  '遇到问题时，先把代码简化到最小可复现。',
  ':::',
  '',
  '## 自动编号章节',
  '内容',
  '',
  '## 第 20 章 收尾',
  '内容',
  '',
  '## 又一个自动章节',
  '内容',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'preview', theme: 'light', readingStyle: 'scroll', paperColor: 'xuewu' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (raw, p) => {
        const n = (p && p.name) || raw;
        if (n === 'saveConfig') { const c = p && p.args ? p.args[0] : null; if (c) Object.assign(config, c); return Promise.resolve(config); }
        const t = { getConfig: () => config, restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '', getWallpaperTint: () => null,
          listDrafts: () => [], checkForUpdates: () => ({ available: false }), getHistory: () => [], searchDocuments: () => [] };
        return Promise.resolve(t[n] ? t[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((md) => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
  }, SAMPLE);
  await page.waitForTimeout(350);

  const read = () => page.evaluate(() => {
    const hs = [...document.querySelectorAll('#preview h2')].map(h => {
      const cs = getComputedStyle(h, '::before');
      return { text: h.textContent, manual: h.classList.contains('manual-chapter'),
        counterSet: h.style.counterSet, before: cs.content, beforeDisplay: cs.display };
    });
    const tip = document.querySelector('#preview .vp-admonition.tip');
    return { hs, tipLeft: tip ? getComputedStyle(tip).borderLeftWidth : 'MISSING',
      tipTop: tip ? getComputedStyle(tip).borderTopWidth : 'MISSING',
      tipShadow: tip ? getComputedStyle(tip).boxShadow : 'MISSING',
      tipRadius: tip ? getComputedStyle(tip).borderRadius : 'MISSING' };
  });

  const keys = await page.evaluate(() => {
    document.querySelector('[data-cmd="settings"]')?.click();
    return [...document.querySelectorAll('#paperColorPicker .paper-chip')].map(e => e.dataset.paper);
  });
  await page.waitForTimeout(150);

  for (const key of keys) {
    await page.evaluate((k) => document.querySelector(`#paperColorPicker .paper-chip[data-paper="${k}"]`).click(), key);
    await page.waitForTimeout(40);
    const r = await read();
    const manual = r.hs.filter(h => h.manual);
    const auto = r.hs.filter(h => !h.manual);
    check(`纸色 ${key}：手写编号标题不重复插入自动编号`,
      manual.length === 3 && manual.every(h => h.beforeDisplay === 'none' && h.before === 'none'),
      JSON.stringify(manual));
    // 部分纸色（自然米白 / 云朵白 / 极简雾白 / 纯白）本身用装饰短线或完全不显示章节编号
    const autoWithCounter = auto.filter(h => h.before.includes('counter(book-chapter'));
    check(`纸色 ${key}：未手写编号的标题保持原纸色装饰`,
      auto.length === 2 && auto.every(h => !h.manual && h.counterSet === ''),
      JSON.stringify(auto));
    if (autoWithCounter.length) {
      check(`纸色 ${key}：自动编号计数器正常递增`,
        autoWithCounter.length === 2 && manual.every(h => h.beforeDisplay === 'none' && h.before === 'none'),
        JSON.stringify({ auto: auto.map(h => h.before), manual: manual.map(h => h.before) }));
    }
    check(`纸色 ${key}：计数器同步到手写编号`,
      manual[0].counterSet === 'book-chapter 11' && manual[1].counterSet === 'book-chapter 12' && manual[2].counterSet === 'book-chapter 20',
      JSON.stringify(manual.map(h => h.counterSet)));
    check(`纸色 ${key}：提示块 1px 细线 border + 6px 圆角，无粗色块`,
      r.tipLeft === '1px' && r.tipTop === '1px' && r.tipShadow === 'none' && r.tipRadius === '6px',
      JSON.stringify({ left: r.tipLeft, top: r.tipTop, shadow: r.tipShadow, radius: r.tipRadius }));
  }

  check('全程无未捕获 JS 错误', errors.length === 0, errors.join(' | '));
  console.log(`\n手写编号与细线圆角验证：${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
