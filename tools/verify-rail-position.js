// 验证：标题导轨在仅预览模式下跟随正文右边缘；滚动条淡化生效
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
  // 1) 仅预览 + 760px：导轨应在正文盒子右侧约 12px，明显离开窗口边缘
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '760px', 'preview');
    const g = await geom(page);
    check('导轨已渲染章节', g.ticks >= 3, `${g.ticks} 根`);
    check('760px 限宽时导轨紧贴正文右缘', g.railRight - g.previewRight > 4 && g.railRight - g.previewRight < 22, `正文右缘 ${g.previewRight.toFixed(0)}，导轨 ${g.railRight.toFixed(0)}，差 ${(g.railRight - g.previewRight).toFixed(0)}px`);
    check('导轨不再贴窗口最右边', g.bodyRight - g.railRight > 60, `距预览区右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 2) 仅预览 + 铺满（100%）：导轨贴回容器右缘
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '100%', 'preview');
    const g = await geom(page);
    check('铺满时正文占满容器', g.bodyWidth - g.previewWidth < 2, `容器 ${g.bodyWidth.toFixed(0)} / 正文 ${g.previewWidth.toFixed(0)}`);
    check('铺满时导轨贴右', g.bodyRight - g.railRight < 20, `距右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 3) 仅预览 + 窗口比限宽还窄：max() 兜底，导轨仍在右侧
  {
    const { browser, page } = await boot({ width: 640, height: 800 }, '760px', 'preview');
    const g = await geom(page);
    check('窄窗口下导轨不越过正文左移', g.railRight >= g.previewRight - 14, `正文右缘 ${g.previewRight.toFixed(0)}，导轨 ${g.railRight.toFixed(0)}`);
    await browser.close();
  }

  // 4) 分屏模式：保持贴右
  {
    const { browser, page } = await boot({ width: 1400, height: 900 }, '760px', 'split');
    const g = await geom(page);
    check('分屏模式导轨仍贴右', g.bodyRight - g.railRight < 20, `距右缘 ${(g.bodyRight - g.railRight).toFixed(0)}px`);
    await browser.close();
  }

  // 5) 滚动条：默认隐藏、鼠标移入滚动区域才显形
  {
    const { browser, page } = await boot({ width: 1000, height: 700 }, '760px', 'split');
    const css = require('fs').readFileSync(path.resolve(__dirname, '../src/renderer/styles.css'), 'utf8');
    const sb = (() => {
      return {
        hasWidth7: /::-webkit-scrollbar\s*\{\s*width:\s*7px/.test(css),
        hiddenByDefault: /::-webkit-scrollbar-thumb\s*\{\s*background:\s*transparent/.test(css),
        hoverReveal: /:is\([^)]*\):hover::-webkit-scrollbar-thumb\s*\{\s*background:\s*rgba/.test(css),
        editorHover: /#editor:hover::-webkit-scrollbar-thumb\s*\{\s*background:\s*rgba/.test(css),
        thumbHover: /::-webkit-scrollbar-thumb:hover\s*\{\s*background:\s*rgba/.test(css),
        darkHover: /body\.theme-dark :is\([^)]*\):hover::-webkit-scrollbar-thumb/.test(css)
      };
    })();
    check('滚动条宽度收窄为 7px', sb.hasWidth7);
    check('滚动条默认完全隐藏', sb.hiddenByDefault);
    check('鼠标移入滚动区域后显形', sb.hoverReveal);
    check('编辑区单独适配 hover 显形', sb.editorHover);
    check('抓住滑块时进一步加深', sb.thumbHover);
    check('暗色主题 hover 后单独提亮', sb.darkHover);
    await browser.close();
  }

  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
