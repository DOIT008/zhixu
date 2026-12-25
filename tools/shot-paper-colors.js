// 纸色方案实机示例（仅预览，不改正式样式）
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll', paperDecor: true },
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
  '行内代码 `zhixu.exe` 与表格共存于同一行：',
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

// 纸色板：paper / ink / accent / accentStrong / hair / laid / spine / soft / vpAlt
const PALETTES = [
  {
    key: 'mibei', name: '米黄 · 试卷纸', tag: '对齐你发的参考图',
    note: '主色 #F0E9D6，暖黄偏灰、不刺眼；配棕金标与深褐墨，怀旧试卷感最浓。',
    vars: {
      paper: '#f0e9d6', ink: '#362e24', accent: '#b08b55', strong: '#8a6738',
      hair: 'rgba(150, 118, 72, .26)', laid: 'rgba(150, 118, 72, .030)',
      spine: 'rgba(130, 98, 56, .13)', soft: 'rgba(176, 139, 85, .08)', alt: '#e8dfc8',
    },
  },
  {
    key: 'danqing', name: '淡青 · 竹纸', tag: '清润护眼',
    note: '主色 #E9F0EB，极淡青绿；配竹青色标与墨绿字，长时间读最清爽。',
    vars: {
      paper: '#e9f0eb', ink: '#2a3832', accent: '#4f8c76', strong: '#35705c',
      hair: 'rgba(63, 122, 100, .24)', laid: 'rgba(63, 122, 100, .022)',
      spine: 'rgba(50, 100, 82, .10)', soft: 'rgba(79, 140, 118, .07)', alt: '#dfe9e3',
    },
  },
  {
    key: 'xiangya', name: '象牙 · 宣纸', tag: '当前默认',
    note: '主色 #F8F4EA，保留现有暖白宣纸与琥珀金，作为对照基准。',
    vars: {
      paper: '#f8f4ea', ink: '#362e24', accent: '#b99a6b', strong: '#8c6d3f',
      hair: 'rgba(160, 135, 95, .28)', laid: 'rgba(160, 135, 95, .032)',
      spine: 'rgba(140, 109, 63, .15)', soft: 'rgba(185, 154, 107, .08)', alt: '#f3ecdd',
    },
  },
  {
    key: 'suhui', name: '素灰 · 棉纸', tag: '中性克制',
    note: '主色 #EEF0ED，无彩色倾向；配灰青色标，最像印在棉纸上的排印稿。',
    vars: {
      paper: '#eef0ed', ink: '#2f3332', accent: '#73837e', strong: '#4f625c',
      hair: 'rgba(90, 110, 104, .24)', laid: 'rgba(90, 110, 104, .022)',
      spine: 'rgba(70, 90, 84, .11)', soft: 'rgba(115, 131, 126, .07)', alt: '#e4e6e2',
    },
  },
  {
    key: 'ouhe', name: '藕荷 · 浅笺', tag: '柔和书卷',
    note: '主色 #F3EAE9，极浅灰粉；配藕荷色标，温柔但不甜腻。',
    vars: {
      paper: '#f3eae9', ink: '#3a2e30', accent: '#a57c84', strong: '#855d66',
      hair: 'rgba(150, 105, 115, .24)', laid: 'rgba(150, 105, 115, .022)',
      spine: 'rgba(130, 88, 98, .10)', soft: 'rgba(165, 124, 132, .07)', alt: '#eadddc',
    },
  },
];

function overrideCss(p) {
  const v = p.vars;
  const sel = 'body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview';
  return `${sel} {
    --decor-paper: ${v.paper};
    --decor-ink: ${v.ink};
    --decor-accent: ${v.accent};
    --decor-accent-strong: ${v.strong};
    --decor-hair: ${v.hair};
    --decor-laid: ${v.laid};
    --decor-spine: ${v.spine};
    --decor-soft: ${v.soft};
    --vp-c-bg-alt: ${v.alt};
    --vp-c-brand-1: ${v.strong}; --vp-c-brand-2: ${v.accent}; --vp-c-brand-soft: ${v.soft};
    background-color: ${v.paper} !important;
    background-image:
      linear-gradient(90deg, transparent 0 10px, var(--decor-spine) 11px, rgba(255,255,255,.28) 13px, transparent 15px),
      repeating-linear-gradient(0deg, transparent 0 7px, var(--decor-laid) 7px 8px),
      var(--book-grain),
      linear-gradient(90deg, ${v.laid}, transparent 8%, transparent 92%, ${v.laid}) !important;
  }
  ${sel} h2 { border-left-color: ${v.strong} !important; }
  ${sel} .vp-admonition { background-color: ${v.soft} !important; }
  body:not(.no-book-decor).reading-manuscript #preview {
    box-shadow: inset 0 0 0 6px ${v.paper}, inset 0 0 0 7px ${v.hair}, inset 0 0 26px ${v.laid}, inset -1px 0 0 rgba(255,255,255,.5), 0 8px 30px rgba(15,23,42,.07) !important;
  }`;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const shots = [];

  for (const p of PALETTES) {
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
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: overrideCss(p) });
    await page.evaluate((md) => {
      const preview = document.getElementById('preview');
      preview.innerHTML = window.MarkdownRender.render(md);
      preview.style.overflow = 'visible';
      preview.style.height = 'auto';
      preview.style.maxHeight = 'none';
      let el = preview.parentElement;
      while (el && el !== document.documentElement) {
        el.style.overflow = 'visible'; el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.minHeight = '0';
        el = el.parentElement;
      }
      document.body.style.height = 'auto';
      // 沿用应用自身的装饰结构，确保示例与正式效果一致
      if (!preview.querySelector('.book-progress')) {
        const progress = document.createElement('div');
        progress.className = 'book-progress';
        progress.innerHTML = '<i style="width:38%"></i>';
        (preview.parentElement || preview).prepend(progress);
      }
      if (!preview.querySelector('.book-meta')) {
        const meta = document.createElement('div');
        meta.className = 'book-meta';
        meta.textContent = '随笔 · 328 字 · 约 1 分钟 · 更新于 12-25';
        const h1 = preview.querySelector('h1');
        if (h1) h1.before(meta);
      }
      if (!preview.querySelector('.book-colophon')) {
        const colophon = document.createElement('footer');
        colophon.className = 'book-colophon';
        colophon.innerHTML = '<span>❖</span><em>全文完 · 328 字 · 约 1 分钟</em>';
        preview.append(colophon);
      }
    }, SAMPLE);
    await page.waitForTimeout(160);
    const clip = await page.evaluate(() => {
      const r = document.getElementById('preview').getBoundingClientRect();
      return { x: Math.max(0, r.left - 28), y: Math.max(0, r.top - 16), width: Math.min(1280, r.width + 56), height: Math.min(1500, r.height + 32) };
    });
    const png = path.join(__dirname, `paper-${p.key}.png`);
    await page.screenshot({ path: png, clip });
    const stripPng = path.join(__dirname, `paper-strip-${p.key}.png`);
    await page.screenshot({ path: stripPng, clip: { x: clip.x, y: clip.y, width: clip.width, height: Math.min(780, clip.height) } });
    shots.push({ ...p, png, stripPng });
    await page.close();
  }

  // 色卡条 + 实机示例合成对比页
  const swatches = shots.map(s => `
    <div class="swatch">
      <div class="chip" style="background:${s.vars.paper};border-color:${s.vars.hair}"></div>
      <div><b>${s.name}</b><span>${s.vars.paper.toUpperCase()}</span></div>
      <em>${s.tag}</em>
    </div>`).join('');

  const columns = shots.map(s => `
    <div class="col">
      <div class="chip" style="background:${s.vars.paper};border-color:${s.vars.hair}"></div>
      <h4>${s.name}</h4>
      <p class="tag">${s.tag} · ${s.vars.paper.toUpperCase()}</p>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.stripPng).toString('base64')}"></figure>
    </div>`).join('');

  const cards = shots.map(s => `
    <section class="row">
      <div class="label">
        <div class="chip" style="background:${s.vars.paper};border-color:${s.vars.hair}"></div>
        <h4>${s.name}</h4>
        <p class="tag">${s.tag}</p>
        <p>${s.note}</p>
        <dl>
          <dt>纸面</dt><dd>${s.vars.paper.toUpperCase()}</dd>
          <dt>墨色</dt><dd>${s.vars.ink.toUpperCase()}</dd>
          <dt>色标</dt><dd>${s.vars.strong.toUpperCase()}</dd>
        </dl>
      </div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');

  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    body { margin: 0; padding: 26px 32px 36px; background: #e9eef4; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
    h1 { font-size: 21px; margin: 0 0 5px; }
    p.lead { margin: 0 0 16px; color: #64748b; font-size: 12.5px; line-height: 1.7; }
    .columns { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 20px; }
    .col { background: #fff; border: 1px solid #dde4ed; border-radius: 10px; padding: 10px; }
    .col .chip { height: 26px; margin-bottom: 8px; }
    .col h4 { margin: 0 0 2px; font-size: 12.5px; }
    .col .tag { margin: 0 0 8px; font-size: 10.5px; color: #64748b; font-family: Consolas, monospace; }
    .col figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; }
    .col figure img { display: block; width: 100%; }
    .palette { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
    .swatch { background: #fff; border: 1px solid #dde4ed; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
    .chip { width: 100%; height: 38px; border: 1px solid; border-radius: 6px; }
    .swatch b { font-size: 12.5px; display: block; }
    .swatch span { font-size: 11px; color: #64748b; font-family: Consolas, monospace; }
    .swatch em { font-size: 10.5px; color: #94a3b8; font-style: normal; }
    .row { display: grid; grid-template-columns: 230px 1fr; gap: 18px; align-items: start; background: #fff; border: 1px solid #dde4ed; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; }
    .label .chip { width: 100%; height: 44px; margin-bottom: 10px; }
    .label h4 { margin: 0 0 3px; font-size: 14px; }
    .label .tag { margin: 0 0 8px; font-size: 11px; color: #0f9d68; }
    .label p { margin: 0 0 10px; font-size: 12px; line-height: 1.7; color: #64748b; }
    dl { margin: 0; display: grid; grid-template-columns: 38px 1fr; gap: 3px 8px; font-size: 11px; }
    dt { color: #94a3b8; } dd { margin: 0; font-family: Consolas, monospace; color: #334155; }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>纸色方案 · 真实界面示例</h1>
    <p class="lead">参考图（米黄试卷纸）实测主色约 #F0E9D6。以下五组均为当前正式界面的真实渲染，仅替换纸面与配套色标，字体、字号、内边距与装饰结构完全一致，便于直接比较。</p>
    <div class="columns">${columns}</div>
    <div class="palette">${swatches}</div>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'paper-colors-preview.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'paper-colors-strip.png'), clip: { x: 0, y: 0, width: 1360, height: 700 } });
  await b2.close();
  await browser.close();
  console.log('paper color shots done');
})();
