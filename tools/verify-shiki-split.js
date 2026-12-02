// 验证 Shiki 拆包：首屏只加载高频语言，空闲注入长尾语言后仍可离线高亮
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

(async () => {
  const vendorDir = path.resolve(__dirname, '..', 'src', 'renderer', 'vendor');
  const coreSize = fs.statSync(path.join(vendorDir, 'shiki.js')).size;
  const extraSize = fs.statSync(path.join(vendorDir, 'shiki-extra.js')).size;
  check('核心包明显小于长尾包', coreSize < extraSize, `${Math.round(coreSize / 1024)}KB vs ${Math.round(extraSize / 1024)}KB`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript(() => {
    // 让空闲加载可控：先挂起 requestIdleCallback，验证首屏后再手动触发。
    window.__idleCbs = [];
    window.requestIdleCallback = (cb) => { window.__idleCbs.push(cb); return window.__idleCbs.length; };
    window.cancelIdleCallback = () => {};
    window.__flushIdle = () => {
      const cbs = window.__idleCbs.splice(0);
      cbs.forEach((cb) => cb({ didTimeout: false, timeRemaining: () => 50 }));
    };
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
          readFile: () => '',
          getWorkspace: () => '',
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  // 新方案：Shiki 主包在首屏后的空闲时段注入。测试里空闲回调被挂起，
  // 先触发一次让主包加载并 ready，再验证拆包行为。
  // 主包经 runWhenIdle → 空闲回调注入，回调在 bootstrap 推进中才陆续入队；
  // 轮询 flush 直到 bundle 出现即停，避免过早 flush 漏掉尚未入队的回调。
  await page.evaluate(() => {
    window.__autoFlush = setInterval(() => {
      if (window.ShikiBundle) { clearInterval(window.__autoFlush); return; }
      if (window.__idleCbs && window.__idleCbs.length) window.__flushIdle();
    }, 100);
  });
  await page.waitForFunction(() => !!window.ShikiBundle, null, { timeout: 15000 });
  await page.waitForFunction(() => window.ShikiBundle.isReady && window.ShikiBundle.isReady(), null, { timeout: 15000 });

  const before = await page.evaluate(() => ({
    count: window.ShikiBundle.supportedLanguages().length,
    extraLoaded: !!window.ShikiExtraLangs,
  }));
  check('首屏已加载核心语言', before.count >= 15, before.count);
  check('首屏未加载长尾语言包', !before.extraLoaded);

  // 长尾包经 2.5s 启动宽限期后才调度，继续轮询 flush 直到注入完成
  await page.evaluate(() => {
    window.__autoFlush = setInterval(() => {
      if (window.ShikiExtraLangs) { clearInterval(window.__autoFlush); return; }
      if (window.__idleCbs && window.__idleCbs.length) window.__flushIdle();
    }, 100);
  });
  await page.waitForFunction(() => !!window.ShikiExtraLangs, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const fullCount = await page.evaluate(() => window.ShikiBundle.supportedLanguages().length);
  check('长尾语言注入后语言数增加', fullCount > before.count, `${before.count} → ${fullCount}`);

  // 长尾语言真实高亮
  await page.evaluate(() => {
    const src = '```perl\nmy $x = 42;\nprint $x;\n```\n\n```scala\nval x = 42\n```';
    const target = document.querySelector('#previewBody .markdown-body');
    target.innerHTML = window.MarkdownRender.render(src);
  });
  await page.waitForTimeout(150);
  const toks = await page.evaluate(() => {
    const blocks = Array.from(document.querySelectorAll('#previewBody .markdown-body div[class*="language-"]'));
    return blocks.map((b) => ({
      lang: b.className.match(/language-([\w-]+)/)?.[1],
      n: b.querySelectorAll('.shiki-tok').length,
    }));
  });
  check('Perl 代码块有真实 token', toks.some((t) => t.lang === 'perl' && t.n > 0), JSON.stringify(toks));
  check('Scala 代码块有真实 token', toks.some((t) => t.lang === 'scala' && t.n > 0), JSON.stringify(toks));
  check('无页面错误', errors.length === 0, errors.join(' | '));

  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
