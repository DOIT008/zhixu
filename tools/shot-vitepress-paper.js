// 生成 VitePress 语法增强后的实机效果图（浅色雪雾白 / 纯白 / 极简雾白 + 深色月影灰）
const { chromium } = require('playwright');
const path = require('path');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll', paperColor: 'xuewu', paperDecor: true },
    workspace: '',
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const table = {
        getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '',
        getWallpaperTint: () => null, listDrafts: () => [], checkForUpdates: () => ({ available: false }),
        getHistory: () => [], searchDocuments: () => [],
      };
      return Promise.resolve(table[n] ? table[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

const SAMPLE = [
  '# VitePress 语法在纸色下的辨识度',
  '',
  '> 语义色由纸面派生，提示块、代码标题与折叠块都能一眼认出，同时保留每组纸色的专属线型。',
  '',
  '## 自定义容器',
  '',
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '::: info 版本说明',
  '本次同步了纸色字族与语义容器配色，浅 / 深纸自动切换。',
  ':::',
  '',
  '::: warning 注意',
  '夜读暖墨与经典模式下不适用纸色选择。',
  ':::',
  '',
  '::: danger 危险',
  '清空工作区前请先确认备份。',
  ':::',
  '',
  '```ts title="paper.ts"',
  'const paper = "xuewu";',
  'console.log(paper);',
  '```',
  '',
  '::: details 展开查看',
  '折叠内容同样跟随纸色与语义色标。',
  ':::',
  '',
  '| 项目 | 状态 |',
  '| --- | --- |',
  '| 字族同步 | 就绪 |',
  '| 语法辨识 | 增强 |',
  '',
  '正文保持单字族，行内代码 `const` 仍使用等宽体。',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1180, height: 1400 }, deviceScaleFactor: 1 });
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((md) => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
  }, SAMPLE);

  const cases = [
    ['xuewu', false, 'vitepress-xuewu-light.png'],
    ['chunbai', false, 'vitepress-chunbai-light.png'],
    ['jijian', false, 'vitepress-jijian-light.png'],
    ['xuewu', true, 'vitepress-xuewu-dark.png'],
  ];
  for (const [key, dark, file] of cases) {
    await page.evaluate(({ k, d, md }) => {
      document.body.classList.toggle('theme-dark', d);
      document.body.dataset.paper = k;
      const pv = document.getElementById('preview');
      pv.innerHTML = window.MarkdownRender.render(md);
      pv.scrollLeft = 0;
    }, { k: key, d: dark, md: SAMPLE });
    await page.waitForTimeout(100);
    await page.locator('#preview').screenshot({ path: path.join(__dirname, file) });
    console.log('shot', file);
  }
  await browser.close();
})();
