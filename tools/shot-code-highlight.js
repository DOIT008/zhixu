// 生成编辑区代码高亮效果截图
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const b = await chromium.launch({ headless: false });
  const p = await b.newPage({ viewport: { width: 1000, height: 720 } });
  await p.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = { getConfig: () => ({ editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' }), restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null, listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws', checkForUpdates: () => ({ available: false }) };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } }, event: { listen: () => Promise.resolve(() => {}) }, window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) } };
  });
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  const doc = [
    '```js',
    'import axios from "axios";',
    '',
    'const request = axios.create({',
    '  baseUrl: "/api", // 接口前缀',
    '  timeout: 3000',
    '});',
    '',
    '// 请求拦截',
    'request.interceptors.request.use(config => {',
    '  config.headers.token = localStorage.getItem("token");',
    '  return config;',
    '});',
    '```',
  ].join('\n');
  await p.evaluate((d) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: d } });
  }, doc);
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const el = document.querySelector('.cm-editor').getBoundingClientRect();
    return { x: el.x, y: el.y, w: el.width, h: el.height };
  });
  await p.screenshot({ path: path.resolve(__dirname, 'code-highlight.png'), clip: { x: r.x, y: r.y, width: Math.min(r.w, 720), height: Math.min(r.h, 420) } });
  console.log('saved code-highlight.png');
  await b.close();
})();
