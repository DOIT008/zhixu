// 验证 B 方案字体接入 + 弹窗透明度统一，并生成亮/暗截图
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const table = {
          getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '# 知序\n\n正文 **加粗** 与 `代码`，中文字体清晰度测试。', getWorkspace: () => '',
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForTimeout(400);

  // 注入示例文档：源码区与预览区同文，便于目视对比两栏字形是否一致
  await page.evaluate(() => {
    const v = window.__cmView;
    const doc = '# 知序 · 字体清晰度测试\n\n正文使用中文优先的无衬线字体，段落行距舒展。**加粗**、*斜体*、`行内代码` 与 [链接](https://example.com) 混排。\n\n- 列表项使用微软雅黑渲染\n- 中英文混排 Segoe UI 兜底\n\n> 引用块同样继承正文字体，保持阅读一致。';
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: doc } });
    const p = document.getElementById('previewBody') || document.querySelector('.markdown-body');
    if (p) p.innerHTML = '<h1>知序 · 字体清晰度测试</h1><p>正文使用中文优先的无衬线字体，段落行距舒展。<strong>加粗</strong>、<em>斜体</em>、<code>行内代码</code> 与 <a href="https://example.com">链接</a> 混排。</p><ul><li>列表项使用微软雅黑渲染</li><li>中英文混排 Segoe UI 兜底</li></ul><blockquote><p>引用块同样继承正文字体，保持阅读一致。</p></blockquote>';
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(__dirname, 'font-compare-light.png') });

  const results = [];
  const check = (name, cond, detail) => results.push({ name, ok: !!cond, detail });

  // 注入一个测试弹窗，读取各类浮层的计算样式
  const inject = () => {
    let wrap = document.getElementById('__verify_modal');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = '__verify_modal';
      wrap.className = 'modal-backdrop open';
      wrap.innerHTML = '<div class="modal" style="width:520px"><div class="modal-head"><div class="modal-icon accent"><svg class="icon"><use href="#i-info"></use></svg></div><div><h2>弹窗透明度一致性测试</h2><p class="desc">观察不同弹窗背景是否统一</p></div></div><div class="modal-actions"><button class="btn primary">确定</button></div></div>';
      document.body.appendChild(wrap);
    }
    let iv = document.getElementById('__verify_iv');
    if (!iv) {
      iv = document.createElement('div');
      iv.id = '__verify_iv';
      iv.className = 'modal-backdrop open image-viewer';
      iv.style.display = 'none';
      iv.innerHTML = '<div class="image-viewer-inner" style="width:300px;height:160px"><div class="image-viewer-bar">图片预览</div></div>';
      document.body.appendChild(iv);
    }
  };

  const alphaOf = (s) => {
    if (/^rgb\(/.test(s || '')) return 1; // 实色 rgb 视为 alpha=1
    const c = (s || '').match(/color\(srgb [\d.]+ [\d.]+ [\d.]+ \/ ([\d.]+)\)/);
    if (c) return Number(c[1]);
    const m = (s || '').match(/rgba\([^)]*?,\s*([\d.]+)\)/);
    return m ? parseFloat(m[1]) : null;
  };

  const light = await page.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    const root = getComputedStyle(document.documentElement);
    return {
      fontSans: root.getPropertyValue('--font-sans').trim(),
      cmFont: cs('.cm-host .cm-content').fontFamily,
      mdFont: cs('#previewBody .markdown-body, .markdown-body').fontFamily,
      cmLig: cs('.cm-host .cm-content').fontVariantLigatures,
      mdLig: cs('.markdown-body').fontVariantLigatures,
    };
  });
  check('--font-sans 已定义且中文优先', /Microsoft YaHei/.test(light.fontSans) && light.fontSans.indexOf('Microsoft YaHei') < light.fontSans.indexOf('Segoe UI'), light.fontSans);
  check('编辑区使用 --font-sans', /Microsoft YaHei/.test(light.cmFont), light.cmFont.slice(0, 46));
  check('预览区使用 --font-sans', /Microsoft YaHei/.test(light.mdFont), light.mdFont.slice(0, 46));
  check('编辑区与预览区字体一致', light.cmFont === light.mdFont, '');
  check('编辑区与预览区连字一致', light.cmLig === light.mdLig, `${light.cmLig} / ${light.mdLig}`);

  await page.evaluate(inject);
  await page.waitForTimeout(180);
  const lightBg = await page.evaluate(() => ({
    modal: getComputedStyle(document.querySelector('#__verify_modal .modal')).backgroundColor,
    viewer: getComputedStyle(document.querySelector('#__verify_iv .image-viewer-inner')).backgroundColor,
  }));
  const laM = alphaOf(lightBg.modal), laV = alphaOf(lightBg.viewer);
  check('亮色弹窗为近实色(≥0.9)', laM !== null && laM >= 0.9, lightBg.modal);
  check('书案体系：亮色弹窗与图片展台均为实色', laM === 1 && laV === 1, `${lightBg.modal} / ${lightBg.viewer}`);
  await page.screenshot({ path: path.join(__dirname, 'font-modal-light.png') });

  await page.evaluate(() => document.body.classList.add('theme-dark'));
  await page.waitForTimeout(180);
  const darkBg = await page.evaluate(() => ({
    modal: getComputedStyle(document.querySelector('#__verify_modal .modal')).backgroundColor,
    viewer: getComputedStyle(document.querySelector('#__verify_iv .image-viewer-inner')).backgroundColor,
  }));
  const daM = alphaOf(darkBg.modal), daV = alphaOf(darkBg.viewer);
  check('暗色弹窗为近实色(≥0.9)', daM !== null && daM >= 0.9, darkBg.modal);
  check('书案体系：暗色弹窗与图片展台均为实色', daM === 1 && daV === 1, `${darkBg.modal} / ${darkBg.viewer}`);
  check('明暗弹窗均为不透明纸面', laM === 1 && daM === 1, `亮 ${laM} / 暗 ${daM}`);
  await page.screenshot({ path: path.join(__dirname, 'font-modal-dark.png') });

  check('无 JS 错误', errors.length === 0, errors.join(' | '));

  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail ? ' (' + r.detail + ')' : ''}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} 通过`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})();
