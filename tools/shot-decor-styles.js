// 实机效果图：单字体族 + A 纸张物理感 / B 书刊结构 / C 沉浸 / D 藏书印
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
  '## 留给文字的呼吸',
  '',
  '当纸页有了压痕与纹理，当章节有了序号与停顿，阅读便从「看屏幕」变成「翻一页」。',
  '',
  '愿每一段文字，都有它该有的呼吸。',
  '',
  '## 排版与特殊语法',
  '',
  '[[toc]]',
  '',
  '行内 ==重点句==、~~旧方案~~ 与 [外部文档](https://example.com) 同样收进纸色系。',
  '',
  '- [x] 书脊压痕与帘纹纸',
  '- [ ] 长文夜间阅读优化',
  '',
  '::: tip 提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '::: info 信息',
  '所有特殊语法都继承当前阅读风格的纸色与主题色标。',
  ':::',
  '',
  '::: warning 注意',
  '切换主题时，提示块四色会自动降饱和以贴合纸面。',
  ':::',
  '',
  '::: danger 危险',
  '这一步会清除本地草稿，请先确认已备份。',
  ':::',
  '',
  '::: details 展开查看细节 {open}',
  '折叠块也改用纸签细边，不再是一块突兀的亮色卡片。',
  ':::',
  '',
  '::: code-group',
  '',
  '```js [npm]',
  'npm install zhixu',
  '```',
  '',
  '```ts [pnpm]',
  'pnpm add zhixu',
  '```',
  '',
  ':::',
  '',
  '```js title="save.js" :line-numbers {2}',
  'function save(path, content) { // [!code highlight]',
  '  return write(path, content); // [!code ++]',
  '  return oldWrite(path); // [!code --]',
  '}',
  '```',
  '',
  '$E = mc^2$',
  '',
  '$$',
  '\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}',
  '$$',
].join('\n');

const ART = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="190" viewBox="0 0 560 190">
    <rect width="560" height="190" fill="#e8e2d4"/>
    <rect x="0" y="0" width="560" height="190" fill="none" stroke="#cfc5b1" stroke-width="1"/>
    <path d="M40 150 Q170 60 280 118 T520 66" fill="none" stroke="#b99a6b" stroke-width="2"/>
    <path d="M40 166 Q180 96 300 140 T520 104" fill="none" stroke="#cbb89a" stroke-width="1"/>
    <circle cx="420" cy="52" r="22" fill="#d9c8a9" opacity="0.7"/>
    <rect x="46" y="42" width="66" height="66" fill="none" stroke="#b99a6b" stroke-width="1"/>
  </svg>`
);

const STYLES = [
  ['scroll', 'B 宣纸书卷', '全宋体 · 书脊压痕 + 帘纹纸；自动题头、章节编号、三线表、代码插页、进度线、页脚落款'],
  ['modern', 'C 现代书刊', '全黑体 · 题头与编号同族；首字下沉与绿色色标保留，三线表与纸签行内代码统一材质'],
  ['manuscript', 'D 典藏手稿（含藏书印演示）', '全仿宋 · 古籍纸 + 双线页框 + 朱砂；右下藏书印取文档首字，默认关、可开关'],
  ['night', 'E 夜读暖墨', '全宋体 · 深暖褐底 + 琥珀光晕；夜读行距与低对比装饰，长文不刺眼'],
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const shots = [];

  for (const [key, title, note] of STYLES) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1520 }, deviceScaleFactor: 1 });
    await page.addInitScript(INIT);
    await page.goto(url);
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.evaluate((md) => {
      const c = window.__cmView;
      c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
      document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
      document.body.classList.add('mode-preview');
    }, SAMPLE);
    await page.addStyleTag({ path: path.join(__dirname, 'decor-preview.css') });
    // 等待应用自身的延迟渲染稳定后，再注入装饰 DOM，避免被覆盖
    await page.waitForTimeout(500);
    await page.evaluate(([md, style, art]) => {
      const preview = document.getElementById('preview');
      preview.innerHTML = window.MarkdownRender.render(md);
      document.body.classList.remove('reading-scroll', 'reading-modern', 'reading-manuscript', 'reading-night');
      document.body.classList.add('reading-' + style);

      // 全程展开纸页，便于完整呈现全部装饰
      preview.style.overflow = 'visible';
      preview.style.height = 'auto';
      preview.style.maxHeight = 'none';
      let el = preview.parentElement;
      while (el && el !== document.documentElement) {
        el.style.overflow = 'visible';
        el.style.height = 'auto';
        el.style.maxHeight = 'none';
        el.style.minHeight = '0';
        el = el.parentElement;
      }
      document.body.style.height = 'auto';

      // C · 页顶 1px 阅读进度线
      const progress = document.createElement('div');
      progress.className = 'book-progress';
      progress.innerHTML = '<i></i>';
      preview.prepend(progress);

      const words = (md.match(/[\u4e00-\u9fa5]/g) || []).length + (md.match(/[A-Za-z0-9_]+/g) || []).length;
      const minutes = Math.max(1, Math.round(words / 350));

      // B · 自动元信息题头（替代写死的品牌眉标）
      const meta = document.createElement('div');
      meta.className = 'book-meta';
      meta.textContent = `随笔 · ${words.toLocaleString('zh-CN')} 字 · 约 ${minutes} 分钟 · 更新于 12-25`;
      const h1 = preview.querySelector('h1');
      if (h1) h1.before(meta);

      // A · 图片纸边示例
      const figure = document.createElement('figure');
      figure.innerHTML = `<img src="${art}" alt="纸页示意"><figcaption>图 1 · 纸页的边缘与折光</figcaption>`;
      const h2 = preview.querySelector('h2');
      if (h2) h2.after(figure);

      // C · 页脚落款
      const colophon = document.createElement('footer');
      colophon.className = 'book-colophon';
      colophon.innerHTML = `<span>❖</span><em>全文完 · ${words.toLocaleString('zh-CN')} 字 · 约 ${minutes} 分钟</em>`;
      preview.append(colophon);

      // D · 藏书印（仅典藏手稿演示）
      if (style === 'manuscript') {
        const seal = document.createElement('div');
        seal.className = 'book-seal';
        seal.textContent = '知';
        preview.append(seal);
      }
    }, [SAMPLE, key, ART]);
    await page.waitForTimeout(120);
    const png = path.join(__dirname, `decor-${key}.png`);
    await page.screenshot({ path: png, fullPage: true });
    if (key === 'scroll') {
      const padShots = [];
      for (const px of [40, 48, 56, 62]) {
        await page.addStyleTag({ content: `body.reading-scroll #preview { padding-left: ${px}px !important; padding-right: ${px}px !important; }` });
        await page.waitForTimeout(60);
        const clip = await page.evaluate(() => {
          const r = document.getElementById('preview').getBoundingClientRect();
          return { x: Math.max(0, r.left - 24), y: Math.max(0, r.top - 16), width: Math.min(1280, r.width + 48), height: 880 };
        });
        const p = path.join(__dirname, `padding-${px}.png`);
        await page.screenshot({ path: p, clip });
        const line = Math.round(760 - px * 2);
        padShots.push({ px, line, p });
      }
      const padHtml = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
        body { margin: 0; padding: 24px 30px 32px; background: #e9eef4; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
        h1 { font-size: 20px; margin: 0 0 5px; }
        p.lead { margin: 0 0 18px; color: #64748b; font-size: 12.5px; }
        .row { display: grid; grid-template-columns: 210px 1fr; gap: 18px; align-items: start; background: #fff; border: 1px solid #dde4ed; border-radius: 14px; padding: 14px 18px; margin-bottom: 14px; }
        .label h4 { margin: 0 0 6px; font-size: 14px; }
        .label p { margin: 0; font-size: 12px; line-height: 1.7; color: #64748b; }
        figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
        figure img { display: block; width: 100%; }
      </style></head><body>
        <h1>纸页左右内边距 · 四档实机对比</h1>
        <p class="lead">纸页宽度固定 760px，仅改变左右内边距；观察正文行宽、左右留白与书脊压痕的距离。</p>
        ${padShots.map(s => `<section class="row"><div class="label"><h4>左右 ${s.px}px</h4><p>正文行宽 ${s.line}px<br>约 ${Math.round(s.line / 16)} 字 / 行<br>占纸页 ${(s.px * 2 / 760 * 100).toFixed(1)}%</p></div><figure><img src="data:image/png;base64,${fs.readFileSync(s.p).toString('base64')}"></figure></section>`).join('')}
      </body></html>`;
      fs.writeFileSync(path.join(__dirname, 'padding-compare.html'), padHtml);
      const bp = await chromium.launch({ headless: true });
      const pp = await bp.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
      await pp.setContent(padHtml);
      await pp.waitForTimeout(250);
      await pp.screenshot({ path: path.join(__dirname, 'padding-compare.png'), fullPage: true });
      await bp.close();
    }
    if (key === 'manuscript' || key === 'night') {
      const rect = await page.evaluate(() => {
        const hs = [...document.querySelectorAll('#preview h2')];
        const h = hs.find(x => x.textContent.includes('排版与特殊语法'));
        const r = document.getElementById('preview').getBoundingClientRect();
        const hr = h.getBoundingClientRect();
        return { left: r.left, right: r.right, top: hr.top, bottom: r.bottom };
      });
      await page.setViewportSize({ width: 1280, height: Math.ceil(rect.bottom + 80) });
      await page.waitForTimeout(80);
      const clip = {
        x: Math.max(0, rect.left - 12), y: Math.max(0, rect.top - 36),
        width: Math.min(1280, rect.right - rect.left + 24),
        height: Math.min(1900, rect.bottom - rect.top + 80),
      };
      await page.screenshot({ path: path.join(__dirname, `decor-${key}-vp.png`), clip });
    }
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
    <h1>知序 · 纸页装饰终极版效果图（预览稿，尚未合入正式代码）</h1>
    <p class="lead">单字体族（代码除外）+ A 纸张物理感 / B 书刊结构 / C 阅读沉浸 / D 藏书印 + 全套 VitePress 特殊语法（提示块 / 折叠 / 代码组 / 行号与 diff / 目录 / 公式 / 任务列表 / 高亮）逐套适配。以下为真实运行界面渲染，整页完整展示。</p>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'decor-styles-final.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'decor-styles-final.png'), fullPage: true });
  await b2.close();
  await browser.close();
  console.log('decor styles shot done');
})();
