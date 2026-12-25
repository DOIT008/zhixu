// 实机效果图：设置 → 阅读风格 四套书刊排版（真实窗口渲染）
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll' },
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
  '- 目录树与大纲双导航，长文档不再迷失',
  '- 快照与草稿双保险，误删误关都能找回',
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
  '愿每一段文字，都有它该有的呼吸。',
].join('\n');

const STYLES = [
  ['scroll', 'B 宣纸书卷 · 默认', '暖白宣纸 + 纤维肌理；Georgia × Noto Serif SC 全衬线；段首缩进、楷体居中引文、金色细线'],
  ['modern', 'C 现代书刊', '象牙白纸页带轻边框投影；宋体标题 + 黑体正文；首字下沉、绿色色标、楷体引文'],
  ['manuscript', 'D 典藏手稿', '米黄古籍纸 + 双线页框；楷体标题 + 仿宋正文；朱砂点缀、段首缩进、菱形分隔'],
  ['night', 'E 夜读暖墨', '深暖褐底 + 纸纹 + 琥珀光晕；思源宋体书刊排版，夜读不刺眼'],
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const shots = [];

  for (const [key, title, note] of STYLES) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
    await page.addInitScript(INIT);
    await page.goto(url);
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.evaluate(([md, style]) => {
      const c = window.__cmView;
      c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
      document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
      document.body.classList.add('mode-preview');
      document.body.classList.remove('reading-scroll', 'reading-modern', 'reading-manuscript', 'reading-night');
      document.body.classList.add('reading-' + style);
    }, [SAMPLE, key]);
    await page.waitForTimeout(250);
    const png = path.join(__dirname, `reading-${key}.png`);
    await page.screenshot({ path: png });
    shots.push({ title, note, png });
    await page.close();
  }

  const cards = shots.map(s => `
    <section class="row">
      <div class="label"><h4>${s.title}</h4><p>${s.note}</p></div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    body { margin: 0; padding: 24px 30px 32px; background: #e9eef4; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
    h1 { font-size: 20px; margin: 0 0 5px; }
    p.lead { margin: 0 0 18px; color: #64748b; font-size: 12.5px; }
    .row { display: grid; grid-template-columns: 240px 1fr; gap: 18px; align-items: start; background: #fff; border: 1px solid #dde4ed; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; }
    .label h4 { margin: 0 0 6px; font-size: 14px; }
    .label p { margin: 0; font-size: 12px; line-height: 1.7; color: #64748b; }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>知序 · 四套书刊阅读风格（已正式落地）</h1>
    <p class="lead">设置 → 视图 → 阅读风格，随时切换；默认宣纸书卷，另可切回经典 VitePress 排版。以下为真实运行界面。</p>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'reading-styles-final.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'reading-styles-final.png'), fullPage: true });
  await b2.close();
  await browser.close();
  console.log('reading styles shot done');
})();
