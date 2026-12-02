// 端到端验证：发布扫描失败时弹窗显示真实错误而非 undefined
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  const ERR = '连接 GitHub 失败：os error 10060（网络超时）';
  await page.addInitScript((errMsg) => {
    const config = {
      editor: { viewMode: 'split', theme: 'light' },
      workspace: '/ws',
      github: { owner: 'test', repo: 'repo', token: 'tk', branch: 'main' },
    };
    window.__TAURI__ = {
      core: {
        // 模拟 Rust Err(String)：reject 一个纯字符串而非 Error 对象
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          if (n === 'scanPublishChanges') return Promise.reject(errMsg);
          const table = {
            getConfig: () => config,
            saveConfig: (cfg) => { Object.assign(config, cfg || {}); return config; },
            restoreWorkspace: () => null,
            getGithubConfig: () => config.github,
            listRecentFiles: () => [],
            readFile: () => '# t\n正文',
            getWorkspace: () => '/ws',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  }, ERR);

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(600);

  // 点击发布按钮触发对话框
  await page.click('#btnPublishNow');
  await page.waitForTimeout(600);

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });

  const modalOpen = await page.evaluate(() => document.getElementById('publishModal')?.classList.contains('open'));
  check('发布弹窗已打开', modalOpen);
  if (modalOpen) {
    const desc = await page.evaluate(() => document.getElementById('publishDesc')?.textContent || '');
    const listText = await page.evaluate(() => document.getElementById('publishList')?.textContent || '');
    check('描述显示扫描失败', desc.includes('扫描失败'), desc);
    check('列表显示真实错误', listText.includes('os error 10060'), listText.trim());
    check('列表无 undefined', !listText.includes('undefined'), listText.trim());
  }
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
