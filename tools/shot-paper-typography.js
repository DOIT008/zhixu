// 15 组纸色 × 专属精致排版：实机效果图 + 交互预览页 + 15 项设置面板模拟
// 仅写入 tools/ 预览产物，不改动 src/ 正式代码。
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { SCHEMES, buildTypographyCss } = require('./paper-typography-data');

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

const img64 = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, f)).toString('base64');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const page = await browser.newPage({ viewport: { width: 1280, height: 1600 }, deviceScaleFactor: 1 });
  await page.addInitScript(INIT);
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.addStyleTag({ content: buildTypographyCss() });
  await page.evaluate((md) => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
    document.body.classList.add('mode-preview', 'reading-scroll');
  }, SAMPLE);
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const preview = document.getElementById('preview');
    preview.style.overflow = 'visible'; preview.style.height = 'auto'; preview.style.maxHeight = 'none';
    let el = preview.parentElement;
    while (el && el !== document.documentElement) {
      el.style.overflow = 'visible'; el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.minHeight = '0';
      el = el.parentElement;
    }
    document.body.style.height = 'auto';
  });

  for (const s of SCHEMES) {
    for (const dark of [false, true]) {
      await page.evaluate(([k, d]) => {
        document.body.dataset.paper = k;
        document.body.classList.toggle('theme-dark', d);
        document.body.classList.toggle('theme-sepia', false);
      }, [s.key, dark]);
      await page.waitForTimeout(90);
      const clip = await page.evaluate(() => {
        const r = document.getElementById('preview').getBoundingClientRect();
        return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 10), width: Math.min(1280, r.width + 32), height: Math.min(1400, r.height + 20) };
      });
      await page.screenshot({ path: path.join(__dirname, `typo-${s.key}-${dark ? 'dark' : 'light'}.png`), clip });
    }
  }

  async function buildGrid(list, dark, title, lead, outName) {
    const tiles = list.map(s => {
      const f = `typo-${s.key}-${dark ? 'dark' : 'light'}.png`;
      const hex = dark ? s.dark : s.light;
      const name = dark ? s.darkName : s.name;
      return `<div class="tile">
        <div class="head"><b>${s.num} · ${name}</b><span>${hex}</span><em>${s.layout}</em></div>
        <p class="desc">${s.layoutDesc}</p>
        <figure><img src="${img64(f)}"></figure>
      </div>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
      body{margin:0;padding:22px 24px 28px;background:#e9eef4;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:#0f172a}
      h1{font-size:20px;margin:0 0 5px}p.lead{margin:0 0 16px;font-size:12.5px;color:#64748b}
      .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
      .tile{background:#fff;border:1px solid #dde4ed;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px}
      .head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .head b{font-size:12px}.head span{font-size:10.5px;color:#64748b;font-family:Consolas,monospace}
      .head em{font-style:normal;font-size:9.5px;background:#e8f0fe;color:#1d4ed8;padding:1px 6px;border-radius:999px}
      .desc{margin:0;font-size:9.5px;color:#64748b;line-height:1.45;min-height:28px}
      figure{margin:0;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden}
      figure img{display:block;width:100%}
    </style></head><body><h1>${title}</h1><p class="lead">${lead}</p><div class="grid">${tiles}</div></body></html>`;
    fs.writeFileSync(path.join(__dirname, outName.replace('.png', '.html')), html);
    const b2 = await chromium.launch({ headless: true });
    const p2 = await b2.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
    await p2.setContent(html);
    await p2.waitForTimeout(250);
    await p2.screenshot({ path: path.join(__dirname, outName), fullPage: true });
    await b2.close();
  }

  await buildGrid(SCHEMES.slice(0, 8), false, '01–08 · 浅色纸 × 专属精致排版', '字族由阅读风格统一控制（代码除外），每组拥有独立的题头装饰、章节编号、正文行距与表格线型；同一篇文档，15 种排印气质。', 'typo-light-01-08.png');
  await buildGrid(SCHEMES.slice(8), false, '09–15 · 浅色纸 × 专属精致排版', '含新增 15 纯白 #FFFFFF；配色、纹理与排版同步适配，字号与 48px 内边距保持不变。', 'typo-light-09-15.png');
  await buildGrid(SCHEMES.slice(0, 8), true, '01–08 · 深色纸 × 专属精致排版', '切到暗色主题自动取每组深色纸，排版骨架保持一致，墨色与色标反相适配。', 'typo-dark-01-08.png');
  await buildGrid(SCHEMES.slice(8), true, '09–15 · 深色纸 × 专属精致排版', '含新增 15 纯白对应的「纯墨灰 #1C1E20」夜读纸面。', 'typo-dark-09-15.png');

  // 交互预览页：15 项切换 + 亮/暗切换 + 1:1 大图与规格表
  const buttons = SCHEMES.map(s => `<button class="tab" data-key="${s.key}" data-light="${s.light}" data-dark="${s.dark}"><b>${s.num} ${s.name}</b><i>${s.layout}</i></button>`).join('');
  const interactive = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box}body{margin:0;background:#e8edf4;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:#0f172a}
    header{padding:18px 24px 14px;background:#fff;border-bottom:1px solid #dde4ed}
    h1{font-size:19px;margin:0 0 4px}.lead{font-size:12.5px;color:#64748b;margin:0}
    .bar{display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap}
    .toggle{margin-left:auto;display:flex;border:1px solid #d5dde8;border-radius:8px;overflow:hidden}
    .toggle button{border:0;background:#fff;padding:6px 14px;font-size:12px;cursor:pointer;color:#475569}
    .toggle button.on{background:#0f172a;color:#fff}
    .tabs{display:flex;gap:7px;flex-wrap:wrap;padding:12px 24px 0}
    .tab{border:1px solid #d9e1ec;background:#fff;border-radius:8px;padding:7px 11px;cursor:pointer;text-align:left;min-width:126px}
    .tab b{display:block;font-size:12px}.tab i{display:block;font-style:normal;font-size:10px;color:#64748b;margin-top:2px}
    .tab.on{border:2px solid #2563eb;padding:6px 10px;background:#eff6ff}
    main{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;padding:16px 24px 28px;align-items:start}
    .stage{background:#fff;border:1px solid #dde4ed;border-radius:10px;padding:14px}
    .stage img{display:block;width:100%;max-width:800px;margin:0 auto;border:1px solid #e2e8f0;border-radius:6px}
    .side{background:#fff;border:1px solid #dde4ed;border-radius:10px;padding:16px}
    .side h2{font-size:15px;margin:0 0 4px}.side .sub{font-size:11.5px;color:#64748b;margin:0 0 14px}
    .side dl{margin:0;font-size:12px}.side dt{font-size:10.5px;color:#64748b;margin-top:12px}
    .side dd{margin:4px 0 0;line-height:1.6}.side code{font-family:Consolas,monospace;background:#f1f5f9;padding:1px 5px;border-radius:4px}
    .sw{display:flex;gap:8px;margin-top:6px}.sw span{flex:1;height:34px;border-radius:6px;border:1px solid #dde4ed;display:flex;align-items:center;justify-content:center;font-size:10px;font-family:Consolas,monospace}
  </style></head><body>
    <header><h1>15 组纸色 × 专属精致排版 · 交互预览</h1><p class="lead">同一篇文档在 15 组纸色与排印方案中的真实渲染，可切换亮 / 暗主题；点击左侧色卡查看 1:1 大图与规格。</p>
      <div class="bar"><div class="toggle"><button id="btnLight" class="on">浅色纸</button><button id="btnDark">深色纸</button></div></div>
    </header>
    <div class="tabs" id="tabs">${buttons}</div>
    <main><div class="stage"><img id="stageImg" alt="纸页排版效果"></div>
      <aside class="side"><h2 id="sTitle"></h2><p class="sub" id="sSub"></p>
        <dl><dt>浅色纸 / 深色纸</dt><dd id="sHex"></dd><dt>排版气质</dt><dd id="sLayout"></dd><dt>专属排版细节</dt><dd id="sDesc"></dd><dt>色板</dt><dd class="sw" id="sSw"></dd></dl>
      </aside></main>
    <script>
      const DATA = ${JSON.stringify(SCHEMES.map(s => ({ num:s.num, key:s.key, name:s.name, darkName:s.darkName, light:s.light, dark:s.dark, layout:s.layout, layoutDesc:s.layoutDesc, desc:s.desc, badge:s.badge, accent:s.lightVars.accent, strong:s.lightVars.strong })))};
      let dark = false, cur = 'xuewu';
      function render(){
        const s = DATA.find(x => x.key === cur);
        document.getElementById('stageImg').src = 'typo-' + cur + '-' + (dark ? 'dark' : 'light') + '.png';
        document.getElementById('sTitle').textContent = s.num + ' · ' + (dark ? s.darkName : s.name) + (s.badge ? '  ' + s.badge : '');
        document.getElementById('sSub').textContent = s.desc;
        document.getElementById('sHex').innerHTML = '<code>' + s.light + '</code> / <code>' + s.dark + '</code>';
        document.getElementById('sLayout').textContent = s.layout;
        document.getElementById('sDesc').textContent = s.layoutDesc;
        document.getElementById('sSw').innerHTML = '<span style="background:' + s.light + '">' + s.light + '</span><span style="background:' + s.accent + ';color:#fff">' + s.accent + '</span><span style="background:' + s.dark + ';color:#fff">' + s.dark + '</span>';
        document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.key === cur));
        document.getElementById('btnLight').classList.toggle('on', !dark);
        document.getElementById('btnDark').classList.toggle('on', dark);
      }
      document.getElementById('tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if(b){ cur = b.dataset.key; render(); }});
      document.getElementById('btnLight').onclick = () => { dark = false; render(); };
      document.getElementById('btnDark').onclick = () => { dark = true; render(); };
      render();
    </script></body></html>`;
  fs.writeFileSync(path.join(__dirname, 'paper-typography-preview.html'), interactive);

  // 设置面板：15 项选择器模拟（仅注入 DOM，不改正式代码）
  const sp = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await sp.addInitScript(INIT);
  await sp.goto(url);
  await sp.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await sp.evaluate(async () => {
    document.querySelector('[data-cmd="settings"]')?.click();
    await new Promise(r => setTimeout(r, 300));
    document.querySelector('.settings-nav-item[data-nav="reading"]')?.click();
    await new Promise(r => setTimeout(r, 150));
  });
  await sp.evaluate((list) => {
    const picker = document.getElementById('paperColorPicker');
    if (!picker) return;
    picker.innerHTML = list.map((s, i) => `<button type="button" class="paper-chip${i === 6 ? ' selected' : ''}" data-paper="${s.key}" role="radio" aria-checked="${i === 6}">
      <span class="paper-chip-head"><b>${s.num} · ${s.name} × ${s.darkName}</b>${s.badge ? `<em>${s.badge}</em>` : ''}<span class="paper-chip-current">当前选择</span></span>
      <span class="paper-chip-pair">
        <span class="paper-tile light" style="--tile:${s.light}"><b>Aa</b><i>${s.name}</i><small>${s.light}</small></span>
        <span class="paper-tile dark" style="--tile:${s.dark}"><b>Aa</b><i>${s.darkName}</i><small>${s.dark}</small></span>
      </span>
      <span class="paper-chip-desc">${s.layout} · ${s.layoutDesc}</span>
    </button>`).join('');
    document.getElementById('settingsContent').scrollTop = 90;
  }, SCHEMES);
  await sp.waitForTimeout(220);
  await sp.screenshot({ path: path.join(__dirname, 'settings-paper-picker-15.png') });

  await browser.close();
  console.log('typography preview shots done: 15 schemes × 2 themes');
})();
