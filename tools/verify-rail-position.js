// 验证：标题导轨跟随正文右缘（预览容器内侧 22px，避开滚动条）；滚动条常驻可见、滚动时加深
const { chromium } = require('playwright');
const path = require('path');

const URL = 'file://' + path.resolve(__dirname, '../src/renderer/index.html');
const DOC = ['# 安装', '', '全局安装 codesign-mcp。', '', '## 代码示例', '', '```bash', 'npm i -g codesign-mcp', '```', '', '## qoder 配置', '', '```json', '{ "mcpServers": {} }', '```'].join('\n');
let pass = 0, fail = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`);
  ok ? pass++ : fail++;
};

async function boot(viewport, widthVar, mode) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport });
  await page.addInitScript((doc) => {
    window.__TAURI__ = {
      core: { invoke: (rn, p) => {
        const n = (p && p.name) || rn;
        const t = {
          getConfig: () => ({ editor: { viewMode: 'split' }, workspace: '' }),
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => doc, getWorkspace: () => '',
          checkForUpdates: () => ({ available: false })
        };
        return Promise.resolve(t[n] ? t[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onCloseRequested() {} }) }
    };
  }, DOC);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((text) => {
    const view = window.__cmView;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, DOC);
  await page.waitForTimeout(250);
  await page.evaluate(({ widthVar, mode }) => {
    document.body.classList.remove('mode-split', 'mode-editor', 'mode-preview');
    document.body.classList.add('mode-' + mode);
    document.documentElement.style.setProperty('--preview-max-width', widthVar);
  }, { widthVar, mode });
  await page.waitForTimeout(450); // 等 right 过渡完成
  return { browser, page };
}

const geom = (page) => page.evaluate(() => {
  const b = document.getElementById('previewBody').getBoundingClientRect();
  const p = document.getElementById('preview').getBoundingClientRect();
  const r = document.getElementById('previewOutline').getBoundingClientRect();
  return { bodyRight: b.right, bodyWidth: b.width, previewRight: p.right, previewWidth: p.width, railRight: r.right, ticks: document.querySelectorAll('.rail-tick').length };
});

(async () => {
  // 1) 仅预览 + 760px：导轨跟随正文右缘、留在预览容器内侧 22px（避开 9px 滚动条）
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '760px', 'preview');
    const g = await geom(page);
    check('导轨已渲染章节', g.ticks >= 3, `${g.ticks} 根`);
    check('760px 限宽时导轨贴近正文右缘内侧', g.previewRight - g.railRight >= 14 && g.previewRight - g.railRight <= 30, `正文右缘 ${g.previewRight.toFixed(0)}，导轨 ${g.railRight.toFixed(0)}，差 ${(g.previewRight - g.railRight).toFixed(0)}px`);
    check('导轨不再贴窗口最右边', g.bodyRight - g.railRight > 60, `距预览区右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 2) 仅预览 + 铺满（100%）：导轨贴回容器右缘内侧
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '100%', 'preview');
    const g = await geom(page);
    check('铺满时正文占满容器', g.bodyWidth - g.previewWidth < 2, `容器 ${g.bodyWidth.toFixed(0)} / 正文 ${g.previewWidth.toFixed(0)}`);
    check('铺满时导轨贴右（内侧 22px）', g.bodyRight - g.railRight >= 14 && g.bodyRight - g.railRight <= 30, `距右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 3) 仅预览 + 窗口比限宽还窄：max() 兜底，导轨仍在正文右侧内侧
  {
    const { browser, page } = await boot({ width: 640, height: 800 }, '760px', 'preview');
    const g = await geom(page);
    check('窄窗口下导轨不越过正文左移', g.previewRight - g.railRight >= 14 && g.previewRight - g.railRight <= 30, `正文右缘 ${g.previewRight.toFixed(0)}，导轨 ${g.railRight.toFixed(0)}`);
    await browser.close();
  }

  // 4) 分屏模式：保持贴右
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '760px', 'split');
    const g = await geom(page);
    check('分屏模式导轨仍贴右（内侧 22px）', g.bodyRight - g.railRight >= 14 && g.bodyRight - g.railRight <= 30, `距右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 5) 滚动条：常驻可见（好抓好拖），滚动中/靠边时加深
  {
    const { browser, page } = await boot({ width: 1000, height: 700 }, '760px', 'split');
    const css = require('fs').readFileSync(path.resolve(__dirname, '../src/renderer/styles.css'), 'utf8');
    const sb = (() => {
      return {
        hasWidth9: /::-webkit-scrollbar\s*\{\s*width:\s*9px/.test(css),
        thumbVisibleByDefault: /::-webkit-scrollbar-thumb\s*\{\s*background:\s*rgba/.test(css),
        scrollActiveDarkens: /\.scroll-active::-webkit-scrollbar-thumb/.test(css),
        editorScrollbar: /#editor::-webkit-scrollbar-thumb\s*\{\s*background:\s*rgba/.test(css),
        thumbHoverDarkens: /::-webkit-scrollbar-thumb:hover\s*\{\s*background:\s*rgba/.test(css),
        darkThemeVariant: /body\.theme-dark\s*::-webkit-scrollbar-thumb\s*\{\s*background:\s*rgba/.test(css)
      };
    })();
    check('全局滚动条宽度 9px', sb.hasWidth9);
    check('滑块默认常驻可见', sb.thumbVisibleByDefault);
    check('滚动中滑块加深', sb.scrollActiveDarkens);
    check('编辑区滚动条单独样式', sb.editorScrollbar);
    check('抓住滑块时进一步加深', sb.thumbHoverDarkens);
    check('暗色主题滑块单独提亮', sb.darkThemeVariant);
    await browser.close();
  }

  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
