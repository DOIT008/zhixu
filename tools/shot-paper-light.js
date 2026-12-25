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
  { key:'mibei-light', name:'米黄 · 淡试卷', tag:'原 #F0E9D6 → 淡一档', note:'只留一点点暖米调，接近浅象牙；色标与边框同步降浓。',
    vars:{ paper:'#f8f5ee', ink:'#38332b', accent:'#b5a17f', strong:'#8c7856', hair:'rgba(150,130,95,.19)', laid:'rgba(150,130,95,.017)', spine:'rgba(130,110,78,.08)', soft:'rgba(181,161,127,.05)', alt:'#f2eee4' } },
  { key:'danqing-light', name:'淡青 · 淡竹纸', tag:'原 #E9F0EB → 淡一档', note:'青色几乎褪成雾气，只在高光与色标处可辨，最清爽。',
    vars:{ paper:'#f5f8f6', ink:'#2f3a35', accent:'#82a596', strong:'#5a7d6e', hair:'rgba(90,130,112,.17)', laid:'rgba(90,130,112,.015)', spine:'rgba(75,115,98,.07)', soft:'rgba(130,165,150,.05)', alt:'#eef3f0' } },
  { key:'xiangya-light', name:'象牙 · 淡宣纸', tag:'原 #F8F4EA → 淡一档', note:'比当前默认更亮一档，暖白几乎不可察，适合喜欢干净纸面。',
    vars:{ paper:'#fbf9f4', ink:'#37332c', accent:'#bba98a', strong:'#93805f', hair:'rgba(160,140,105,.19)', laid:'rgba(160,140,105,.016)', spine:'rgba(140,120,90,.08)', soft:'rgba(187,169,138,.05)', alt:'#f5f2e9' } },
  { key:'suhui-light', name:'素灰 · 淡棉纸', tag:'原 #EEF0ED → 淡一档', note:'近乎无色的雾白，只靠灰青细线给出边界。',
    vars:{ paper:'#f8f9f7', ink:'#313534', accent:'#98a29e', strong:'#6d7975', hair:'rgba(110,125,120,.17)', laid:'rgba(110,125,120,.015)', spine:'rgba(95,110,105,.07)', soft:'rgba(152,162,158,.05)', alt:'#f0f2ef' } },
  { key:'ouhe-light', name:'藕荷 · 淡浅笺', tag:'原 #F3EAE9 → 淡一档', note:'粉调褪到几乎看不见，只留一点温柔的灰藕色。',
    vars:{ paper:'#f9f5f4', ink:'#383031', accent:'#b39a9d', strong:'#8a7074', hair:'rgba(145,115,120,.17)', laid:'rgba(145,115,120,.015)', spine:'rgba(125,98,103,.07)', soft:'rgba(179,154,157,.05)', alt:'#f2eceb' } },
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
    const png = path.join(__dirname, `light-${p.key}.png`);
    await page.screenshot({ path: png, clip });
    const stripPng = path.join(__dirname, `light-strip-${p.key}.png`);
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
    <h1>纸色「淡一档」· 真实界面示例</h1>
    <p class="lead">在上一版基础上把纸面提亮、降饱和，并把章节色标、边框、书脊压痕与提示块底色同步减淡；字体、字号、48px 内边距与装饰结构保持不变。</p>
    <div class="columns">${columns}</div>
    <div class="palette">${swatches}</div>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'paper-light-preview.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'paper-light-strip.png'), clip: { x: 0, y: 0, width: 1360, height: 700 } });
  await b2.close();
  await browser.close();
  console.log('paper color shots done');
})();
