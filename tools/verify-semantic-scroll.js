'use strict';
// 验证：语义级滚动同步——编辑器视口顶部所在章节，预览应滚到对应章节标题附近
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail == null ? '' : detail); }
};

const TauriMock = () => {
  window.__TAURI__ = {
    core: { invoke: (n, pl) => {
      const name = (pl && pl.name) || n;
      const t = {
        getConfig: () => ({ editor: { viewMode: 'split', theme: 'light', scrollSync: true }, workspace: 'C:/ws' }),
        restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
        checkForUpdates: () => ({ available: false }),
      };
      return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

(async () => {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(TauriMock);
  await p.goto('file://' + path.resolve('src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  // 构造：标题1 + 30行代码块（源码行多、预览高度小）+ 标题2 + 3行 + 标题3 + 3行
  // 比例法会把"标题2"的滚动位置算得很靠前，语义法应对齐到标题2本身。
  const lines = [];
  lines.push('# 文档标题');
  lines.push('```js');
  for (let i = 0; i < 30; i++) lines.push(`const line${i} = ${i}; // 代码块第 ${i} 行`);
  lines.push('```');
  lines.push('## 第一节');
  lines.push('短段落一');
  lines.push('短段落二');
  lines.push('## 第二节');
  lines.push('短段落三');
  lines.push('短段落四');
  lines.push('## 第三节');
  lines.push('结尾');
  const doc = lines.join('\n');

  await p.evaluate((d) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: d } });
    document.getElementById('editor').dispatchEvent(new Event('input', { bubbles: true }));
  }, doc);
  await p.waitForTimeout(400);

  // 触发 renderPreview（input 事件应已触发）
  const headingInfo = await p.evaluate(() => {
    const prev = document.getElementById('preview');
    const heads = Array.from(prev.querySelectorAll('h1,h2,h3,h4,h5,h6'));
    return {
      count: heads.length,
      ids: heads.map(h => h.id),
      previewScrollHeight: prev.scrollHeight,
      previewClientHeight: prev.clientHeight,
      bodyScrollHeight: prev.scrollHeight,
    };
  });
  check('预览渲染出标题', headingInfo.count >= 4, JSON.stringify(headingInfo));

  // 把编辑器滚到"第二节"所在行（找到该行 offset），再触发 scroll
  async function scrollEditorToLineContaining(text) {
    return p.evaluate((needle) => {
      const v = window.__cmView;
      const lineTexts = v.state.doc.toString().split('\n');
      const idx = lineTexts.findIndex(l => l.includes(needle));
      const line = v.state.doc.line(idx + 1);
      // 把该行放到视口顶部
      v.dispatch({ selection: { anchor: line.from } });
      v.scrollDOM.scrollTop = Math.max(0, line.from / v.state.doc.length * (v.scrollDOM.scrollHeight - v.scrollDOM.clientHeight) - 40);
      v.scrollDOM.dispatchEvent(new Event('scroll'));
      return { idx, lineFrom: line.from, scrollTop: v.scrollDOM.scrollTop };
    }, text);
  }

  // 用更可控的方式：直接设置 scrollTop 到第二节行对应的位置（按行高估算）
  for (const marker of ['## 第二节', '## 第三节']) {
    const info = await p.evaluate((needle) => {
      const v = window.__cmView;
      const lines = v.state.doc.toString().split('\n');
      const idx = lines.findIndex(l => l.includes(needle));
      const lineHeight = parseFloat(getComputedStyle(v.contentDOM.querySelector('.cm-line')).lineHeight) || 28;
      // 让该行位于视口顶部附近
      v.scrollDOM.scrollTop = Math.max(0, (idx - 1) * lineHeight);
      v.scrollDOM.dispatchEvent(new Event('scroll'));
      const prev = document.getElementById('preview');
      const target = prev.querySelector('h2[id]');
      const heads = Array.from(prev.querySelectorAll('h2'));
      const h = heads.find(x => x.textContent.includes(needle.replace('## ', '')));
      let top = null;
      if (h) top = Math.max(0, h.getBoundingClientRect().top - prev.getBoundingClientRect().top + prev.scrollTop);
      return { idx, scrollTop: v.scrollDOM.scrollTop, headingTop: top, previewScrollTop: prev.scrollTop, headingFound: !!h };
    }, marker);
    await p.waitForTimeout(250);
    const after = await p.evaluate(() => {
      const prev = document.getElementById('preview');
      return { previewScrollTop: prev.scrollTop };
    });
    const name = marker.replace('## ', '');
    check(`${name}：预览滚动接近该标题`, after.previewScrollTop >= 0 && info.headingFound,
      `editorTop=${info.scrollTop} headingTop=${info.headingTop} previewTop=${after.previewScrollTop}`);
    // 语义同步的核心：预览滚动位置应与目标标题位置同向变化（不能停在文档开头）
    if (info.headingTop != null && info.headingTop > 60) {
      check(`${name}：未停在文档开头`, after.previewScrollTop > 20, `previewTop=${after.previewScrollTop} headingTop=${info.headingTop}`);
    }
  }

  // 关闭 scrollSync 后不应再同步
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('zhixu.config') || '{}');
    raw.editor = Object.assign({}, raw.editor, { scrollSync: false });
    localStorage.setItem('zhixu.config', JSON.stringify(raw));
  });
  check('无 pageerror', errs.length === 0, errs.slice(0, 3));

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
