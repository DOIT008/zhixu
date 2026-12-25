// 终极版效果图：真实窗口渲染（亮色 / 暗色 / 绿柔 / 设置弹窗头部）
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const config = {
    editor: { viewMode: 'preview', theme: 'light' },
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
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '::: info 关于保存',
  '切换标签或关闭窗口前会自动落盘，无需手动保存。',
  ':::',
  '',
  '::: warning 发布前检查',
  '请确认仓库分支与工作流名称一致，避免构建失败。',
  ':::',
  '',
  '::: danger 危险操作',
  '删除文件夹会连同其中的草稿一并移除，此操作不可撤销。',
  ':::',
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

const ULTIMATE_CSS = path.resolve(__dirname, 'ultimate-reading.css');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  const shots = [];

  async function capture(key, theme, opts = {}) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    await page.addInitScript(INIT);
    await page.goto(url);
    await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
    await page.evaluate(([md, themeName]) => {
      const c = window.__cmView;
      c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
      document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
      document.body.classList.add('reading-ultimate', 'mode-preview');
      document.body.classList.remove('theme-light', 'theme-dark', 'theme-sepia');
      if (themeName !== 'light') document.body.classList.add('theme-' + themeName);
    }, [SAMPLE, theme]);
    await page.addStyleTag({ path: ULTIMATE_CSS });
    await page.waitForTimeout(300);
    if (opts.scrollTo) {
      await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (el) document.getElementById('preview').scrollTop = Math.max(0, el.offsetTop - 90);
      }, opts.scrollTo);
      await page.waitForTimeout(180);
    }
    if (opts.modal) {
      await page.evaluate(() => {
        const m = document.getElementById('settingsModal');
        m.classList.add('open');
        m.style.display = 'flex';
      });
      await page.waitForTimeout(250);
    }
    const png = path.join(__dirname, `ultimate-${key}.png`);
    await page.screenshot({ path: png });
    shots.push({ key, png, ...opts });
    await page.close();
  }

  await capture('light', 'light', { title: '亮色 · 象牙纸页', note: '宋体标题 / 黑体正文 / 楷体引文；页边柔光与纤维肌理' });
  await capture('calls', 'light', { title: '提示块 · 实心圆徽章', note: '方案③ 同色实心圆镂空符号，四色语义统一；表格与代码块同纸色系', scrollTo: '.vp-admonition.tip' });
  await capture('dark', 'dark', { title: '暗色 · 暖墨纸', note: '冷玻璃外框包住暖墨内页，琥珀色标与暖白字，夜读不刺眼' });
  await capture('sepia', 'sepia', { title: '绿柔 · 宣纸绿', note: '延续护眼绿柔主题，青绿章节色标与柔和纸面' });
  await capture('modal', 'light', { title: '弹窗头部 · 同族退阶', note: '标题 18px/650、说明 13px 同族弱化，间距 4px，与表单左基线对齐', modal: true });

  const cards = shots.map(s => `
    <section class="row">
      <div class="label">
        <div><h4>${s.title}</h4><p>${s.note}</p></div>
      </div>
      <figure><img src="data:image/png;base64,${fs.readFileSync(s.png).toString('base64')}"></figure>
    </section>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    body { margin: 0; padding: 26px 30px 34px; background: #e9eef4; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; color: #0f172a; }
    h1 { font-size: 21px; margin: 0 0 5px; letter-spacing: -.01em; }
    p.lead { margin: 0 0 20px; color: #64748b; font-size: 12.5px; line-height: 1.7; }
    .row { display: grid; grid-template-columns: 240px 1fr; gap: 20px; align-items: start; background: #fff; border: 1px solid #dde4ed; border-radius: 14px; padding: 16px 20px; margin-bottom: 16px; }
    .label h4 { margin: 0 0 6px; font-size: 14.5px; }
    .label p { margin: 0; font-size: 12px; line-height: 1.7; color: #64748b; }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
    figure img { display: block; width: 100%; }
  </style></head><body>
    <h1>知序 · 终极版阅读体验</h1>
    <p class="lead">纸页 × 字体 × 排版 × 提示图标 × 弹窗文案，同一套设计语言贯通三套主题。截图取自真实运行界面。</p>
    ${cards}
  </body></html>`;
  fs.writeFileSync(path.join(__dirname, 'ultimate-final.html'), html);
  const b2 = await chromium.launch({ headless: true });
  const page = await b2.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'ultimate-final.png'), fullPage: true });
  await b2.close();
  await browser.close();
  console.log('ultimate done');
})();
