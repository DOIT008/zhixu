// 生成亮色/暗色截图，目视确认中性磨砂玻璃效果
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const table = {
          getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '',
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length,
      insert: '# 2026 工作日报\n\n## 11.23~11.28\n1. 文旅卡管理端线上导出问题解决\n2. 审计大屏领导驾驶舱搭建\n3. 审计大屏领导驾驶舱细节优化\n\n## 11.30~12.03\n1. 体育健康管理端解决选择不了经纬度的问题\n2. 新能源重卡梳理新需求和改动范围' } });
    const p = document.getElementById('preview');
    if (p) p.innerHTML = '<h1>2026 工作日报</h1><h2>11.23~11.28</h2><ol><li>文旅卡管理端线上导出问题解决</li><li>审计大屏领导驾驶舱搭建</li><li>审计大屏领导驾驶舱细节优化</li></ol><h2>11.30~12.03</h2><ol><li>体育健康管理端解决选择不了经纬度的问题</li><li>新能源重卡梳理新需求和改动范围</li></ol>';
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'neutral-light.png') });

  await page.evaluate(() => document.body.classList.add('theme-dark'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'neutral-dark.png') });

  await browser.close();
  console.log('截图已生成: neutral-light.png / neutral-dark.png');
})();
