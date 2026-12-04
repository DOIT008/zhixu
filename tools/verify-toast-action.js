// 验证发布成功 toast 的"打开线上"按钮可点击（pointer-events 回归）
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  let openedUrl = null;
  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'split', theme: 'light' },
      workspace: '/ws',
      github: { owner: 'DOIT008', repo: 'threejs-kb', token: 'tk', branch: 'main', siteUrl: 'https://kb.example.com' },
    };
    window.__OPENED__ = [];
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const table = {
            getConfig: () => config,
            saveConfig: (cfg) => { Object.assign(config, cfg || {}); return config; },
            restoreWorkspace: () => null,
            getGithubConfig: () => config.github,
            openExternal: (url) => { window.__OPENED__.push(url); return Promise.resolve(); },
            listRecentFiles: () => [],
            readFile: () => '# t\n正文',
            getWorkspace: () => '/ws',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](payload && payload.args ? payload.args[0] : undefined) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(600);

  // 直接调用应用的 toastWithAction 不可行（IIFE 内部），改为模拟同样的 DOM 结构
  // 关键验证：.toast.show 的 pointer-events 是否为 auto（决定按钮能否接收点击）
  await page.evaluate(() => {
    const el = document.getElementById('toast');
    el.innerHTML = '<span class="toast-icon"></span><span>已发布 1 个文件，构建已触发</span>'
      + '<button class="toast-action" id="toastActionBtn">打开线上 →</button>';
    el.className = 'toast show success';
    document.getElementById('toastActionBtn').addEventListener('click', () => {
      window.__OPENED__.push('https://kb.example.com/');
    });
  });

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });

  const pe = await page.evaluate(() => getComputedStyle(document.getElementById('toast')).pointerEvents);
  check('toast.show 可接收鼠标事件', pe === 'auto', `pointer-events=${pe}`);

  // 真实点击按钮（Playwright 会检测元素是否被 pointer-events 阻断）
  let clickErr = null;
  try {
    await page.click('#toastActionBtn', { timeout: 3000 });
  } catch (e) {
    clickErr = e.message.split('\n')[0];
  }
  check('按钮可点击', !clickErr, clickErr || '');

  const opened = await page.evaluate(() => window.__OPENED__);
  check('点击触发回调', opened.includes('https://kb.example.com/'), JSON.stringify(opened));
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
