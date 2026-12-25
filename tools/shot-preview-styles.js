// 用真实预览面板渲染「阅读体验」5 套方案，输出效果图
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'split', theme: 'light' },
    workspace: '',
    github: { owner: 'DOIT008', repo: 'zhixu', branch: 'main', pathPrefix: 'docs', workflow: 'deploy.yml' },
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const table = {
        getConfig: () => config,
        saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        restoreWorkspace: () => null,
        getTree: () => [],
        getGithubConfig: () => config.github,
        listRecentFiles: () => [],
        readFile: () => '',
        getWorkspace: () => '',
        getWallpaperTint: () => null,
        listDrafts: () => [],
        checkForUpdates: () => ({ available: false }),
        getHistory: () => [],
        searchDocuments: () => [],
      };
      return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

const SAMPLE = [
  '# 知序：一支安静的笔',
  '',
  '> 好写作工具不该打扰你，只该在你需要时出现。',
  '',
  '## 为什么做它',
  '',
  '写作者真正需要的，是一个**不抢戏**的界面：目录随文件实时更新，预览所见即所得，发布前自动体检。剩下的时间，都还给文字本身。',
  '',
  '它做三件事：',
  '',
  '- 目录树与大纲双导航，长文档不再迷失',
  '- 快照与草稿双保险，误删误关都能找回',
  '- 一键发布到 GitHub Pages，构建状态实时可见',
  '',
  '### 一个细节',
  '',
  '行内代码 `zhixu.exe` 与表格共存于同一行，而预览永远和源码同步刷新：',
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
].join('\n');

// 5 套方案：只改 #preview 的排版与氛围
const VARIANTS = {
  A: { title: '现状（对照）', note: '工具感排版：标题带下划线，正文贴边，行距偏紧', css: '' },
  B: { title: '书卷纸张风', note: '暖纸底色、楷体标题、首字下沉、引用块大引号，像翻开一本旧书', css: `
    #preview {
      background: #faf7f1;
      font-size: 16.5px; line-height: 2.02; letter-spacing: .012em;
      padding: 30px 26px 64px; color: #3a322a;
      font-family: "KaiTi", "STKaiti", "Microsoft YaHei", serif;
      max-width: 780px; margin: 0 auto;
    }
    #preview h1, #preview h2, #preview h3 { font-family: "KaiTi", "STKaiti", "Microsoft YaHei", serif; border: 0; padding: 0; letter-spacing: .02em; }
    #preview h1 { font-size: 1.9em; margin-bottom: .8em; }
    #preview h2 { font-size: 1.45em; margin-top: 1.7em; padding-top: .5em; border-top: 1px solid rgba(180, 150, 100, .35); }
    #preview h3 { font-size: 1.18em; margin-top: 1.4em; }
    #preview p:first-of-type::first-letter { font-size: 3.1em; float: left; line-height: .92; padding: .06em .12em 0 0; color: #8a6d3b; font-weight: 700; }
    #preview blockquote { margin: 1.4em 0; padding: .2em 0 .2em 1.1em; border-left: 3px solid #c9a86a; color: #6b5c48; background: transparent; }
    #preview blockquote::before { content: '“'; font-size: 2.4em; line-height: 0; vertical-align: -.4em; color: #c9a86a; margin-right: .1em; }
    #preview code { background: rgba(180, 150, 100, .14); color: #7a5b2a; border-radius: 4px; padding: .08em .38em; }
    #preview table { border-color: rgba(180, 150, 100, .4); }
    #preview th { background: rgba(180, 150, 100, .12); }
  ` },
  C: { title: '杂志排版风', note: '眉题（kicker）+ 大标题、章节分隔纹、宽行距，版式感强', css: `
    #preview {
      background: #ffffff;
      font-size: 16px; line-height: 1.98; letter-spacing: .008em;
      padding: 34px 30px 70px; color: #2f3542;
      max-width: 760px; margin: 0 auto;
    }
    #preview h1 { font-size: 2.05em; line-height: 1.25; margin: 0 0 .35em; border: 0; padding: 0; letter-spacing: -.01em; }
    #preview h1::before { content: 'ZHIXU · 知序'; display: block; font-size: .42em; font-weight: 600; letter-spacing: .32em; color: #0f9d68; margin-bottom: .9em; }
    #preview h2 { font-size: 1.32em; margin: 2.1em 0 .7em; padding: 0; border: 0; position: relative; }
    #preview h2::before { content: ''; display: block; width: 34px; height: 3px; background: #0f9d68; border-radius: 2px; margin-bottom: .55em; }
    #preview h3 { font-size: 1.12em; margin-top: 1.5em; border: 0; padding: 0; }
    #preview p { margin: .78em 0; }
    #preview blockquote { margin: 1.5em 0; padding: .1em 0 .1em 1.2em; border-left: 3px solid #0f9d68; color: #4b5563; background: #f4faf7; border-radius: 0 8px 8px 0; }
    #preview code { background: #eef4f0; color: #0b6b47; border-radius: 5px; padding: .1em .42em; font-weight: 500; }
    #preview table th { background: #f0f7f3; }
    #preview hr { display: none; }
  ` },
  D: { title: '极简宽白风', note: '纯白底、极细分隔线、柔墨色正文、留白极多，安静克制', css: `
    #preview {
      background: #ffffff;
      font-size: 16.5px; line-height: 2.0; letter-spacing: .01em;
      padding: 40px 34px 80px; color: #374151;
      max-width: 700px; margin: 0 auto;
    }
    #preview h1 { font-size: 1.68em; margin: 0 0 .9em; border: 0; padding: 0; font-weight: 650; letter-spacing: -.005em; }
    #preview h2 { font-size: 1.24em; margin: 1.9em 0 .6em; border: 0; padding: 0; font-weight: 600; color: #1f2937; }
    #preview h2::after { content: ''; display: block; width: 100%; height: 1px; background: #eceff3; margin-top: .5em; }
    #preview h3 { font-size: 1.08em; margin-top: 1.45em; border: 0; padding: 0; font-weight: 600; }
    #preview p { margin: .85em 0; }
    #preview blockquote { margin: 1.6em 0; padding: .2em 1.1em; border-left: 2px solid #d8dee7; color: #6b7280; background: transparent; }
    #preview code { background: #f4f6f9; color: #334155; border-radius: 4px; padding: .08em .36em; }
    #preview table { border-color: #eef1f5; }
    #preview table th { background: #fafbfc; font-weight: 600; }
  ` },
  E: { title: '暖夜阅读风', note: '暖黑底、奶油色文字、琥珀点缀，夜间长文阅读不刺眼', css: `
    #preview {
      background: #1c1813;
      font-size: 16.5px; line-height: 2.0; letter-spacing: .014em;
      padding: 34px 28px 66px; color: #e6dcc9;
      max-width: 760px; margin: 0 auto;
      font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
    }
    #preview h1, #preview h2, #preview h3 { color: #f0e6d2; border: 0; padding: 0; }
    #preview h1 { font-size: 1.85em; margin-bottom: .75em; }
    #preview h2 { font-size: 1.38em; margin-top: 1.75em; }
    #preview h2::before { content: '§'; color: #d9a45b; margin-right: .45em; font-weight: 400; }
    #preview h3 { font-size: 1.16em; margin-top: 1.4em; }
    #preview p:first-of-type::first-letter { font-size: 2.9em; float: left; line-height: .9; padding: .05em .12em 0 0; color: #d9a45b; font-weight: 700; }
    #preview blockquote { margin: 1.4em 0; padding: .15em 0 .15em 1.1em; border-left: 3px solid #d9a45b; color: #cfc2a8; background: rgba(217, 164, 91, .06); }
    #preview code { background: rgba(217, 164, 91, .14); color: #e8b877; border-radius: 4px; padding: .08em .38em; }
    #preview a { color: #d9a45b; }
    #preview table th { background: rgba(217, 164, 91, .10); border-color: rgba(217, 164, 91, .25); }
    #preview table { border-color: rgba(217, 164, 91, .22); }
  ` },
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const shots = [];
  const outDir = path.join(__dirname, 'preview-shots');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  for (const key of Object.keys(VARIANTS)) {
    const v = VARIANTS[key];
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
    await page.addInitScript(INIT);
    await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.waitForTimeout(250);
    // 注入样例文档并用应用自身的渲染器渲染预览
    await page.evaluate((md) => {
      const v = window.__cmView;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: md } });
      const preview = document.getElementById('preview');
      preview.innerHTML = window.MarkdownRender.render(md);
    }, SAMPLE);
    await page.waitForTimeout(400);
    if (v.css) await page.addStyleTag({ content: v.css });
    await page.waitForTimeout(350);
    const el = await page.$('#preview');
    const png = path.join(outDir, `variant-${key}.png`);
    await el.screenshot({ path: png });
    shots.push({ key, title: v.title, note: v.note, png });
    await page.close();
  }
  await browser.close();

  const cards = shots.map(s => `
    <section class="row">
      <div class="label">
        <span class="code">${s.key}</span>
        <div><h4>${s.title}</h4><p>${s.note}</p></div>
      </div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    body { margin: 0; padding: 30px 34px 40px; background: #eef2f7; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
    h1 { font-size: 21px; margin: 0 0 6px; letter-spacing: -.01em; }
    p.lead { margin: 0 0 24px; color: #64748b; font-size: 13px; line-height: 1.7; }
    .row { display: grid; grid-template-columns: 300px 1fr; gap: 26px; align-items: center; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 24px; margin-bottom: 18px; }
    .label { display: flex; gap: 10px; align-items: flex-start; }
    .code { flex: none; width: 26px; height: 26px; border-radius: 8px; background: rgba(100,116,139,.12); display: grid; place-items: center; font-size: 13px; font-weight: 700; margin-top: 2px; }
    .label h4 { margin: 0 0 5px; font-size: 14.5px; }
    .label p { margin: 0; font-size: 12.5px; line-height: 1.65; color: #64748b; }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #eef2f7; }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>预览页阅读体验 · 5 套方案</h1>
    <p class="lead">同一篇样例文档，在真实预览面板里的渲染效果。只改排版与氛围，不动功能。</p>
    ${cards}
  </body></html>`;
  const outHtml = path.join(__dirname, 'preview-read-emph.html');
  fs.writeFileSync(outHtml, html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1.5 });
  await page.setContent(html);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, 'preview-read-emph.png'), fullPage: true });
  await b2.close();
  console.log('done');
})();
