// 分时探针：启动后每 200ms 测一次点击响应延迟，找出"点不动"的时间窗口
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => {
    window.__diag = [];
    const longDoc = Array.from({ length: 700 }, (_, i) =>
      `## 第 ${i} 节\n\n${'文字'.repeat(30)}\n\n\`\`\`js\nconst x${i} = ${i};\n\`\`\`\n`).join('\n');
    const bigTree = Array.from({ length: 400 }, (_, i) => ({ name: `笔记-${i}.md`, path: `C:/ws/笔记-${i}.md`, type: 'file' }));
    const sessionFiles = ['C:/ws/a.md', 'C:/ws/b.md', 'C:/ws/c.md'];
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
    // 分时采样：从导航开始每 200ms 用 rAF 测一帧耗时
    window.__frameGaps = [];
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      window.__frameGaps.push({ t: Math.round(now), gap: Math.round(now - last) });
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await page.waitForFunction(() => window.__diag.some((x) => x.includes('bootstrap done')), null, { timeout: 15000 });
  const bootAt = await page.evaluate(() => Math.round(performance.now()));
  await page.waitForTimeout(4000);

  const gaps = await page.evaluate(() => window.__frameGaps.filter((x) => x.gap > 60));
  console.log('bootstrap done @', bootAt, 'ms');
  console.log('== 帧间隔 > 60ms 的时刻（卡顿窗口）==');
  console.table(gaps);

  // 分时段点击延迟：用 MessageChannel 测事件循环响应
  const samples = [];
  for (let at = 200; at <= 4000; at += 400) {
    const latency = await page.evaluate(async (target) => {
      const wait = Math.max(0, target - performance.now());
      await new Promise((r) => setTimeout(r, wait));
      const btn = document.querySelector('button[data-cmd="bold"]') || document.querySelector('.tool-btn');
      if (!btn) return -1;
      // 测：触发点击到下一个宏任务能执行的时间（反映主线程忙碌）
      const t = performance.now();
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
      return Math.round(performance.now() - t);
    }, at);
    samples.push({ at, latency });
  }
  console.log('== 分时点击延迟 ==');
  console.table(samples);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
