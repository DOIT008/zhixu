// 书刊级阅读体验方案：纸张肌理 × 字体搭配 × 排版节奏，真实预览面板渲染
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
        getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
        restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => config.github,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '',
        getWallpaperTint: () => null, listDrafts: () => [], checkForUpdates: () => ({ available: false }),
        getHistory: () => [], searchDocuments: () => [],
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
  '> 好的写作工具不该打扰你，只该在你更需要专注的时候，恰如其分地出现。',
  '',
  '## 为什么做它',
  '',
  '写作者真正需要的，是一个不抢戏的界面：目录随文件实时更新，预览所见即所得，发布前自动体检。剩下的时间，都还给文字本身。',
  '',
  '这不是一套功能清单，而是一种关于专注的立场。每一次排版、每一行留白，都在回答同一个问题：如何让读与写都慢下来一点。',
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
  '',
  '---',
  '',
  '愿每一段文字，都有它该有的呼吸。',
].join('\n');

// 纸张肌理：极淡纤维噪点 + 边缘柔光内阴影
const GRAIN = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'0.055\'/%3E%3C/svg%3E")';

const VARIANTS = {
  A: { title: '现状（对照）', note: '工具感：无衬线、标题下划线、正文贴边、行距偏紧', css: '' },

  B: {
    title: '宣纸书卷 · 思源宋体',
    note: '暖白宣纸 + 极淡纤维肌理；Georgia × Noto Serif SC 全衬线；段首缩进 2em、无下划线标题、楷体引文',
    css: `
      #preview {
        background-color: #f8f4ea;
        background-image: ${GRAIN}, linear-gradient(90deg, rgba(160,135,95,.06), transparent 8%, transparent 92%, rgba(160,135,95,.06));
        font-family: Georgia, "Noto Serif SC", "Songti SC", serif;
        font-size: 16.5px; line-height: 2.08; letter-spacing: .028em;
        color: #362e24; padding: 36px 34px 72px;
        max-width: 760px; margin: 0 auto;
      }
      #preview h1, #preview h2, #preview h3, #preview h4 {
        font-family: Georgia, "Noto Serif SC", serif; color: #241d15;
        border: 0; padding: 0; letter-spacing: .03em; font-weight: 600;
      }
      #preview h1 { font-size: 1.9em; text-align: center; margin: 0 0 .45em; line-height: 1.35; }
      #preview h1::before { content: '· 知 序 ·'; display: block; font-size: .38em; letter-spacing: .5em; color: #9a7b4f; margin-bottom: .9em; font-weight: 400; }
      #preview h1::after { content: ''; display: block; width: 56px; height: 1px; background: #b99a6b; margin: .7em auto 0; }
      #preview h2 { font-size: 1.34em; margin: 1.85em 0 .7em; padding-left: .65em; border-left: 3px solid #b99a6b; }
      #preview h3 { font-size: 1.14em; margin: 1.45em 0 .5em; color: #7a5c34; }
      #preview > p { text-indent: 2em; margin: .9em 0; }
      #preview p:first-of-type { text-indent: 2em; }
      #preview ul, #preview ol { padding-left: 1.6em; }
      #preview li { margin: .35em 0; }
      #preview blockquote {
        margin: 1.6em 0; padding: .55em 1.2em; border: 0;
        border-top: 1px solid rgba(160,135,95,.35); border-bottom: 1px solid rgba(160,135,95,.35);
        background: rgba(185,154,107,.07); color: #6b573c; text-align: center;
        font-family: KaiTi, "Noto Serif SC", serif; font-size: 1.06em;
      }
      #preview blockquote p { text-indent: 0; }
      #preview code { background: rgba(160,135,95,.13); color: #7a5b2a; border-radius: 3px; padding: .06em .35em; font-size: .88em; }
      #preview div[class*="language-"], #preview pre { background: #f1ebdc !important; border: 1px solid rgba(160,135,95,.25); }
      #preview table { border-color: rgba(160,135,95,.38); font-size: .94em; }
      #preview th { background: rgba(185,154,107,.14); font-weight: 600; color: #4a3a26; }
      #preview hr { border: 0; text-align: center; height: 1.6em; }
      #preview hr::after { content: '❖'; color: #b99a6b; font-size: .9em; letter-spacing: 0; }
    `,
  },

  C: {
    title: '现代书刊 · 宋体标题 + 黑体正文',
    note: '象牙白纸页带轻边框与投影；标题 Noto Serif SC、正文无衬线；首字下沉、章节色标、引文楷体 — 最耐看',
    css: `
      #preview {
        background-color: #fcfbf8;
        background-image: ${GRAIN};
        font-family: "Microsoft YaHei", "Noto Sans SC", sans-serif;
        font-size: 16px; line-height: 1.98; letter-spacing: .012em;
        color: #30363f; padding: 40px 40px 76px;
        max-width: 720px; margin: 16px auto 0;
        box-shadow: 0 1px 2px rgba(15,23,42,.04), 0 8px 30px rgba(15,23,42,.06);
        border: 1px solid rgba(15,23,42,.06); border-radius: 4px;
      }
      #preview h1, #preview h2, #preview h3 {
        font-family: Georgia, "Noto Serif SC", serif; color: #18202c;
        border: 0; padding: 0; letter-spacing: .01em; font-weight: 600;
      }
      #preview h1 { font-size: 1.95em; line-height: 1.3; margin: 0 0 .8em; }
      #preview h1::before { content: 'ESSAY'; display: block; font-family: Georgia, serif; font-size: .34em; letter-spacing: .3em; color: #0f9d68; margin-bottom: 1em; font-weight: 600; }
      #preview h2 { font-size: 1.32em; margin: 1.95em 0 .7em; }
      #preview h2::before { content: ''; display: inline-block; width: 20px; height: 2px; background: #0f9d68; vertical-align: .32em; margin-right: .55em; border-radius: 1px; }
      #preview h3 { font-size: 1.12em; margin: 1.45em 0 .5em; }
      #preview > p { margin: .9em 0; }
      #preview > p:first-of-type::first-letter {
        font-family: Georgia, "Noto Serif SC", serif; font-size: 3.1em; float: left;
        line-height: .9; padding: .06em .14em 0 0; color: #0b7a50; font-weight: 600;
      }
      #preview blockquote {
        margin: 1.6em 0; padding: .6em 1.2em; border: 0; border-left: 3px solid #0f9d68;
        background: #f2f8f4; color: #48605a; border-radius: 0 6px 6px 0;
        font-family: KaiTi, "Noto Serif SC", serif; font-size: 1.08em;
      }
      #preview blockquote p { margin: 0; }
      #preview code { background: #eef3f0; color: #0b6b47; border-radius: 4px; padding: .1em .4em; font-size: .88em; }
      #preview div[class*="language-"], #preview pre { background: #f5f7f8 !important; border: 1px solid #e6eaee; }
      #preview table { border-color: #e5e9ee; font-size: .94em; }
      #preview th { background: #f1f6f3; font-weight: 600; }
      #preview hr { border: 0; height: 1px; background: linear-gradient(90deg, transparent, #d8dfe5 20%, #d8dfe5 80%, transparent); margin: 2em 0; }
    `,
  },

  D: {
    title: '典藏手稿 · 楷体 + 仿宋',
    note: '米黄古籍纸 + 双线页框；标题 KaiTi 楷体、正文 FangSong 仿宋；朱砂点缀、段首缩进、菱形分隔 — 仪式感最强',
    css: `
      #preview {
        background-color: #f3ead6;
        background-image: ${GRAIN}, linear-gradient(90deg, rgba(139,69,19,.05), transparent 7%, transparent 93%, rgba(139,69,19,.05));
        font-family: Georgia, FangSong, "FangSong_GB2312", "Noto Serif SC", serif;
        font-size: 17px; line-height: 2.12; letter-spacing: .04em;
        color: #3a2d20; padding: 34px 42px 72px;
        max-width: 760px; margin: 0 auto;
        box-shadow: inset 0 0 0 6px #f3ead6, inset 0 0 0 7px rgba(160,110,65,.35);
      }
      #preview h1, #preview h2, #preview h3 {
        font-family: KaiTi, "Noto Serif SC", serif; color: #2a1c12;
        border: 0; padding: 0; letter-spacing: .06em; font-weight: 400;
      }
      #preview h1 { font-size: 2em; text-align: center; margin: 0 0 .5em; }
      #preview h1::before { content: '知 序 手 稿'; display: block; font-size: .36em; letter-spacing: .45em; color: #a8422c; margin-bottom: .9em; }
      #preview h1::after { content: ''; display: block; width: 40px; height: 2px; background: #a8422c; margin: .65em auto 0; }
      #preview h2 { font-size: 1.38em; margin: 1.8em 0 .7em; color: #8c3524; }
      #preview h2::before { content: '◆'; font-size: .52em; vertical-align: .25em; margin-right: .55em; color: #a8422c; }
      #preview h3 { font-size: 1.14em; margin: 1.4em 0 .5em; color: #5c3b26; }
      #preview > p { text-indent: 2em; margin: .9em 0; }
      #preview ul, #preview ol { padding-left: 1.8em; }
      #preview blockquote {
        margin: 1.6em 0; padding: .5em 1.1em; border: 0;
        border-left: 2px solid #a8422c; background: rgba(168,66,44,.06);
        color: #7a4a34; font-family: KaiTi, serif; font-size: 1.1em;
      }
      #preview blockquote p { text-indent: 0; }
      #preview code { background: rgba(168,66,44,.10); color: #8c3524; border-radius: 3px; padding: .06em .34em; font-size: .88em; }
      #preview div[class*="language-"], #preview pre { background: #ece0c8 !important; border: 1px solid rgba(160,110,65,.3); }
      #preview table { border-color: rgba(160,110,65,.4); font-size: .94em; }
      #preview th { background: rgba(168,66,44,.10); color: #6b2d1e; font-weight: 600; }
      #preview hr { border: 0; text-align: center; height: 1.6em; }
      #preview hr::after { content: '◇  ◇  ◇'; color: #a8422c; letter-spacing: .3em; }
    `,
  },

  E: {
    title: '夜读 · 暖墨纸',
    note: '深暖褐底 + 纸纹 + 琥珀光晕；思源宋体书刊排版，段首缩进、楷体引文，夜间长文不刺眼',
    css: `
      #preview {
        background-color: #1b1712;
        background-image: ${GRAIN}, radial-gradient(ellipse at 50% 0%, rgba(217,164,91,.07), transparent 65%);
        font-family: Georgia, "Noto Serif SC", serif;
        font-size: 16.5px; line-height: 2.06; letter-spacing: .025em;
        color: #ddd2be; padding: 36px 34px 72px;
        max-width: 760px; margin: 0 auto;
      }
      #preview h1, #preview h2, #preview h3 {
        font-family: Georgia, "Noto Serif SC", serif; color: #f2e6d0;
        border: 0; padding: 0; letter-spacing: .02em; font-weight: 600;
      }
      #preview h1 { font-size: 1.9em; text-align: center; margin: 0 0 .45em; }
      #preview h1::before { content: '· 夜 读 ·'; display: block; font-size: .38em; letter-spacing: .5em; color: #c99652; margin-bottom: .9em; font-weight: 400; }
      #preview h1::after { content: ''; display: block; width: 48px; height: 1px; background: #c99652; margin: .7em auto 0; }
      #preview h2 { font-size: 1.34em; margin: 1.85em 0 .7em; padding-left: .6em; border-left: 3px solid #c99652; }
      #preview h3 { font-size: 1.14em; margin: 1.45em 0 .5em; color: #d9a45b; }
      #preview > p { text-indent: 2em; margin: .9em 0; }
      #preview ul, #preview ol { padding-left: 1.6em; }
      #preview blockquote {
        margin: 1.6em 0; padding: .55em 1.2em; border: 0;
        border-top: 1px solid rgba(217,164,91,.3); border-bottom: 1px solid rgba(217,164,91,.3);
        background: rgba(217,164,91,.06); color: #cbb894; text-align: center;
        font-family: KaiTi, "Noto Serif SC", serif; font-size: 1.06em;
      }
      #preview blockquote p { text-indent: 0; }
      #preview code { background: rgba(217,164,91,.14); color: #e8b877; border-radius: 3px; padding: .06em .35em; font-size: .88em; }
      #preview div[class*="language-"], #preview pre { background: #241e17 !important; border: 1px solid rgba(217,164,91,.2); }
      #preview table { border-color: rgba(217,164,91,.25); font-size: .94em; }
      #preview th { background: rgba(217,164,91,.10); color: #e8b877; font-weight: 600; }
      #preview hr { border: 0; text-align: center; height: 1.6em; }
      #preview hr::after { content: '❖'; color: #c99652; }
    `,
  },
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const shots = [];
  const outDir = path.join(__dirname, 'preview-shots');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  for (const key of Object.keys(VARIANTS)) {
    const v = VARIANTS[key];
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(INIT);
    await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.waitForTimeout(250);
    await page.evaluate((md) => {
      const c = window.__cmView;
      c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
      document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
    }, SAMPLE);
    await page.waitForTimeout(300);
    if (v.css) await page.addStyleTag({ content: v.css });
    await page.waitForTimeout(350);
    const el = await page.$('#preview');
    const png = path.join(outDir, `book-${key}.png`);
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
    <h1>书刊级阅读体验 · 纸张 × 字体 × 排版</h1>
    <p class="lead">同一篇样例文档，在真实预览面板中渲染。系统已装 Noto Serif SC、KaiTi、FangSong、Georgia，故字体搭配均可真实呈现。</p>
    ${cards}
  </body></html>`;
  const outHtml = path.join(__dirname, 'preview-book-emph.html');
  fs.writeFileSync(outHtml, html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1.5 });
  await page.setContent(html);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, 'preview-book-emph.png'), fullPage: true });
  await b2.close();
  console.log('done');
})();
