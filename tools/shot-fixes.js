// 实机核对：代码块 / 三线表 / 顶边进度线 / 3D 翻页中间帧
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const INIT = () => {
  const ws = 'C:/ws';
  const config = {
    editor: { viewMode: 'split', theme: 'light', readingStyle: 'scroll', previewWidth: 760, paperDecor: true, pageTurn: true },
    workspace: ws,
    session: { files: [ws + '/a.md', ws + '/b.md'], activePath: ws + '/a.md' },
  };
  const docs = {
    [ws + '/a.md']: [
      '# 知序：纸页排版核对',
      '',
      '> 好的写作工具不该打扰你，只该在你更需要专注的时候，恰如其分地出现。',
      '',
      '## 为什么做它',
      '',
      '写作者真正需要的，是一个不抢戏的界面：目录随文件实时更新，预览所见即所得，发布前自动体检。剩下的时间，都还给文字本身。',
      '',
      '| 需求 | 手段 |',
      '| --- | --- |',
      '| 环形 OEE | `conic-gradient` + CSS 变量 `--pct` |',
      '| 指标条 | `width` 百分比 + `transition` |',
      '| 柱状图 | 一排 `div`，高度按数值 |',
      '| 换主题 | 改 `:root` 里的 CSS 变量 |',
      '| UI 联动 3D | 点击事件调用 `selectDeviceIn3D(id)` |',
      '| 容器自适应 | `ResizeObserver` + 容器宽高 |',
      '',
      '## 代码块核对',
      '',
      '```css',
      '.bars { display: flex; align-items: flex-end; gap: 8px; height: 120px; }',
      '.bar  { flex: 1; background: linear-gradient(var(--brand), #2a7a5a);',
      '        border-radius: 4px 4px 0 0; cursor: pointer; transition: opacity .2s; }',
      '.bar:hover { opacity: .75; }',
      '.bar.active { outline: 2px solid #fff; }',
      '```',
      '',
      '## 后续章节',
      '',
      '这是一段用于观察滚动与进度线的正文。'.repeat(12),
    ].join('\n'),
    [ws + '/b.md']: '# 另一篇文档\n\n这是 3D 翻页后的新页。\n\n## 新章节\n\n内容从这里展开。\n',
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const a = (payload && payload.args) || [];
      if (n === 'saveConfig') { const c = a[0] || payload; if (c && c.editor) config.editor = Object.assign({}, config.editor, c.editor); return Promise.resolve(config); }
      const t = {
        getConfig: () => config, restoreWorkspace: () => ws, getWorkspace: () => ws, getCurrentWorkspace: () => ws,
        getDefaultSaveDir: () => ws, getTree: () => [], listRecentFiles: () => [],
        getGithubConfig: () => null, saveGithubConfig: () => null,
        readFile: (p) => ({ path: p, content: docs[p] || '' }), writeFile: () => true,
        getWallpaperTint: () => null, listDrafts: () => [], checkForUpdates: () => ({ available: false }),
        getHistory: () => [], searchDocuments: () => [],
      };
      return Promise.resolve(t[n] ? t[n](...a) : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!document.querySelector('#preview .vp-code-block'), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'fix-check-top.png') });

  // 滚到中部验证进度线贴在面板顶边、不穿插正文
  await page.evaluate(() => { const p = document.getElementById('preview'); p.scrollTop = Math.round(p.scrollHeight * 0.38); p.dispatchEvent(new Event('scroll')); });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(__dirname, 'fix-check-scroll.png') });

  // 3D 翻页中间帧：点击第二个标签后 180ms 截取
  await page.click('#tabbar .tab:nth-child(2)');
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(__dirname, 'fix-check-3d.png') });
  await browser.close();
  console.log('fix shots done');
})();
