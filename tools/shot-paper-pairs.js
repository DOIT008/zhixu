// 实机效果图：八组浅色纸 × 深色纸 + 新版设置卡片选择器
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll', paperColor: 'xuewu', paperDecor: true },
    workspace: '',
    github: { owner: 'DOIT008', repo: 'zhixu', branch: 'main', pathPrefix: 'docs', workflow: 'deploy.yml' },
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const table = {
        getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => config.github,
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
  '# 知序：一支安静的笔',
  '',
  '> 好的写作工具不该打扰你，只该在你更需要专注的时候，恰如其分地出现。',
  '',
  '## 为什么做它',
  '',
  '写作者真正需要的，是一个不抢戏的界面：目录随文件实时更新，预览所见即所得，发布前自动体检。剩下的时间，都还给文字本身。',
  '',
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '| 功能 | 状态 |',
  '| --- | --- |',
  '| 实时预览 | 就绪 |',
  '| 版本历史 | 就绪 |',
  '',
  '```js',
  'function save(path, content) {',
  '  return write(path, content);',
  '}',
  '```',
  '',
  '---',
  '',
  '## 留给文字的呼吸',
  '',
  '当纸页有了压痕与纹理，当章节有了序号与停顿，阅读便从「看屏幕」变成「翻一页」。',
  '',
  '愿每一段文字，都有它该有的呼吸。',
].join('\n');

const PAIRS = [
  ['07', 'xuewu', '雪雾白', '月影灰', '#F5F7F8', '#222831', '重点推荐'],
  ['08', 'yunduo', '云朵白', '雾霾蓝', '#F9FAFA', '#263440', ''],
  ['09', 'yangpi', '羊皮白', '深岩灰', '#F4F2EC', '#292A28', '最适合长期阅读'],
  ['10', 'yinshuang', '银霜白', '银石灰', '#F2F4F5', '#272C31', ''],
  ['11', 'bohe', '薄荷雾白', '森林墨灰', '#F3F7F4', '#222B27', '最有个性'],
  ['12', 'xiangbin', '香槟白', '午夜咖灰', '#F7F4EE', '#2B2926', '最有高级感'],
  ['13', 'jiguang', '极光雾白', '深空蓝灰', '#F5F7FA', '#202936', ''],
  ['14', 'zhenzhu', '珍珠白', '石墨黑灰', '#F7F7F5', '#1F2122', '最简洁耐看'],
];

async function capturePair(page, key, dark, out) {
  await page.evaluate(([k, isDark]) => {
    document.body.dataset.paper = k;
    document.body.classList.toggle('theme-dark', isDark);
    document.body.classList.toggle('theme-sepia', false);
  }, [key, dark]);
  await page.waitForTimeout(120);
  const clip = await page.evaluate(() => {
    const r = document.getElementById('preview').getBoundingClientRect();
    return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 12), width: Math.min(1280, r.width + 40), height: Math.min(1500, Math.min(r.height + 24, 760)) };
  });
  await page.screenshot({ path: out, clip });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const page = await browser.newPage({ viewport: { width: 1280, height: 1500 }, deviceScaleFactor: 1 });
  await page.addInitScript(INIT);
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((md) => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
    document.body.classList.add('mode-preview', 'reading-scroll');
  }, SAMPLE);
  await page.waitForTimeout(550);
  await page.evaluate(() => {
    const preview = document.getElementById('preview');
    preview.style.overflow = 'visible';
    preview.style.height = 'auto';
    preview.style.maxHeight = 'none';
    let el = preview.parentElement;
    while (el && el !== document.documentElement) {
      el.style.overflow = 'visible'; el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.minHeight = '0';
      el = el.parentElement;
    }
    document.body.style.height = 'auto';
  });

  for (const [num, key, ln, dn, lh, dh, badge] of PAIRS) {
    await capturePair(page, key, false, path.join(__dirname, `pair-${key}-light.png`));
    await capturePair(page, key, true, path.join(__dirname, `pair-${key}-dark.png`));
  }

  async function buildGrid(dark, title, lead, outName) {
    const tiles = PAIRS.map(([num, key, ln, dn, lh, dh, badge]) => {
      const f = `pair-${key}-${dark ? 'dark' : 'light'}.png`;
      const hex = dark ? dh : lh;
      const name = dark ? dn : ln;
      return `<div class="tile">
        <div class="head"><b>${num} · ${name}</b><span>${hex}</span>${badge ? `<em>${badge}</em>` : ''}</div>
        <figure><img src="data:image/png;base64,${fs.readFileSync(path.join(__dirname, f)).toString('base64')}"></figure>
      </div>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
      body{margin:0;padding:22px 26px 28px;background:#e9eef4;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:#0f172a}
      h1{font-size:20px;margin:0 0 5px}p.lead{margin:0 0 16px;font-size:12.5px;color:#64748b}
      .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
      .tile{background:#fff;border:1px solid #dde4ed;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px}
      .head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .head b{font-size:12px}.head span{font-size:10.5px;color:#64748b;font-family:Consolas,monospace}
      .head em{font-style:normal;font-size:9.5px;background:#dcfce7;color:#15803d;padding:1px 6px;border-radius:999px}
      figure{margin:0;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden}
      figure img{display:block;width:100%}
    </style></head><body><h1>${title}</h1><p class="lead">${lead}</p><div class="grid">${tiles}</div></body></html>`;
    fs.writeFileSync(path.join(__dirname, outName.replace('.png', '.html')), html);
    const b2 = await chromium.launch({ headless: true });
    const p2 = await b2.newPage({ viewport: { width: 1400, height: 1100 }, deviceScaleFactor: 1 });
    await p2.setContent(html);
    await p2.waitForTimeout(250);
    await p2.screenshot({ path: path.join(__dirname, outName), fullPage: true });
    await b2.close();
  }

  await buildGrid(false, '八组纸色 · 浅色纸张实机效果', '07–14 按你给的色值落地，配套色标、边框、书脊压痕与 VitePress 语法同步适配；字体、字号、48px 内边距不变。', 'paper-pairs-light.png');
  await buildGrid(true, '八组纸色 · 深色纸张实机效果', '切到暗色主题后，自动取每组的深色纸；纸面与色标同步切换，夜读不刺眼。', 'paper-pairs-dark.png');

  // 设置面板：纸色卡片选择器实机截图
  const sp = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await sp.addInitScript(INIT);
  await sp.goto(url);
  await sp.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await sp.evaluate(async () => {
    document.querySelector('[data-cmd="settings"]')?.click();
    await new Promise(r => setTimeout(r, 300));
    document.querySelector('.settings-nav-item[data-nav="reading"]')?.click();
    await new Promise(r => setTimeout(r, 150));
    if (document.getElementById('settingsContent')) document.getElementById('settingsContent').scrollTop = 120;
  });
  await sp.waitForTimeout(200);
  await sp.screenshot({ path: path.join(__dirname, 'settings-paper-picker.png') });
  await browser.close();
  console.log('paper pairs shots done');
})();
