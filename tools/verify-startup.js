// 启动性能回归：真实负载下首屏不卡——Shiki 延迟加载、IPC 并行、扫描延后
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  ok ? pass++ : fail++;
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.addInitScript(() => {
    window.__diag = [];
    window.__longTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__longTasks.push({ t: Math.round(e.startTime), dur: Math.round(e.duration) });
      }).observe({ entryTypes: ['longtask'] });
    } catch (_) {}
    const longDoc = Array.from({ length: 700 }, (_, i) =>
      `## 第 ${i} 节\n\n${'文字'.repeat(30)}\n\n\`\`\`js\nconst x${i} = ${i};\n\`\`\`\n`).join('\n');
    const bigTree = Array.from({ length: 400 }, (_, i) => ({ name: `笔记-${i}.md`, path: `C:/ws/笔记-${i}.md`, type: 'file' }));
    const sessionFiles = ['C:/ws/a.md', 'C:/ws/b.md', 'C:/ws/c.md', 'C:/ws/d.md', 'C:/ws/e.md'];
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__TAURI__ = {
      core: {
        invoke: async (n, pl) => {
          const name = (pl && pl.name) || n;
          if (name === 'diagLog') { window.__diag.push(String((pl && pl.args && pl.args[0]) || '')); return true; }
          if (name === 'grantPath') return true;
          if (name === 'getConfig') { await delay(12); return { editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws', session: { files: sessionFiles, activePath: sessionFiles[0] } }; }
          if (name === 'restoreWorkspace') { await delay(18); return 'C:/ws'; }
          if (name === 'getTree') { await delay(45); return bigTree; }
          if (name === 'getGithubConfig') { await delay(20); return { owner: 'u', repo: 'r', token: 't' }; }
          if (name === 'readFile') { await delay(25); return { path: (pl && pl.args && pl.args[0]) || 'C:/ws/a.md', content: longDoc }; }
          if (name === 'scanPublishChanges') { await delay(600); return { changes: [] }; }
          if (name === 'takeOpenFiles') return [];
          return String(name).startsWith('get') ? [] : null;
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {} }) },
    };
  });

  const t0 = Date.now();
  await page.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await page.waitForFunction(() => window.__diag.some((x) => x.includes('bootstrap done')), null, { timeout: 15000 });
  const bootMs = Date.now() - t0;
  // Shiki 就绪与发布扫描都发生在启动之后，等它们出现再统一取时间线
  await page.waitForFunction(() => window.__diag.some((x) => x.includes('shiki ready')) && window.__diag.some((x) => x.includes('scanPublishMarks: before')), null, { timeout: 15000 });
  const diag = await page.evaluate(() => window.__diag);

  // 1. 首屏时机：bootstrap 在 1s 内完成（真实负载：5 文档 + 400 节点树）
  check('真实负载 bootstrap < 1s', bootMs < 1000, `${bootMs}ms`);
  // 2. 首屏预览用正则：preview rendered 明显早于 shiki ready
  const previewAt = diag.find((x) => x.includes('preview rendered'));
  const shikiAt = diag.find((x) => x.includes('shiki ready'));
  const ms = (s) => s ? Number((s.match(/\+(\d+)ms/) || [])[1]) : NaN;
  check('首屏渲染早于 Shiki 就绪', Number.isFinite(ms(previewAt)) && ms(previewAt) < ms(shikiAt),
    `preview=${ms(previewAt)}ms shiki=${ms(shikiAt)}ms`);
  // 3. IPC 并行：workspace/github 合并为一步
  check('启动 IPC 已并行', diag.some((x) => x.includes('workspace/github IPC loaded')), '');
  // 4. 扫描延后：scan 在 bootstrap 之后 2s 以上
  const scanAt = diag.find((x) => x.includes('scanPublishMarks: before'));
  check('发布扫描延后到启动 2s 后', Number.isFinite(ms(scanAt)) && ms(scanAt) > ms(diag.find((x) => x.includes('bootstrap done'))) + 2000,
    `scan=${ms(scanAt)}ms`);

  // 5. 分时点击延迟：启动后 0-3s 内点击响应 < 150ms（旧版首屏 259ms 长任务卡住）
  const latencies = [];
  for (let at = 250; at <= 3000; at += 550) {
    const latency = await page.evaluate(async (target) => {
      const wait = Math.max(0, target - performance.now());
      await new Promise((r) => setTimeout(r, wait));
      const btn = document.querySelector('button[data-cmd="bold"]') || document.querySelector('.tool-btn');
      const t = performance.now();
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
      return Math.round(performance.now() - t);
    }, at);
    latencies.push(latency);
  }
  const worst = Math.max(...latencies);
  check('启动 3s 内点击不卡（<180ms）', worst < 180, `最差 ${worst}ms / ${latencies.join(',')}ms`);

  check('无页面错误', errors.length === 0, errors.join('; '));
  await browser.close();
  console.log(`\n结果: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
