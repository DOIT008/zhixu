// 验证编辑区图片拖入：落盘调用、Markdown 引用插入、多图、提示与非图片忽略
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' };
    window.__saved = [];
    window.__TAURI__ = {
      core: {
        invoke: (rawName, payload) => {
          const n = (payload && payload.name) || rawName;
          const a = (payload && payload.args) || [];
          if (n === 'pasteImageFile') {
            const p = a[0] || {};
            window.__saved.push({ name: p.name, dataUrl: String(p.dataUrl || '').slice(0, 30) });
            return Promise.resolve({ path: 'C:/ws/images/' + p.name, relative: 'images/' + p.name, size: 4 });
          }
          const table = {
            getConfig: () => config,
            saveConfig: (c) => { Object.assign(config, c || {}); return config; },
            restoreWorkspace: () => 'C:/ws',
            getTree: () => [],
            getGithubConfig: () => null,
            saveGithubConfig: () => null,
            listRecentFiles: () => [],
            readFile: () => '起始文本\n',
            getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }),
          };
          return Promise.resolve(table[n] ? table[n](...a) : (n.startsWith('list') || n.startsWith('get') ? [] : null));
        },
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });

  const doc = () => page.evaluate(() => window.__cmView.state.doc.toString());
  const saved = () => page.evaluate(() => window.__saved.slice());
  const setDoc = (text) => page.evaluate((t) => {
    const v = window.__cmView;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
    v.dispatch({ selection: { anchor: t.length } });
  }, text);

  async function dropFiles(files) {
    return await page.evaluate((specs) => {
      const zone = document.querySelector('.editor-wrap');
      const dt = new DataTransfer();
      for (const s of specs) {
        dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], s.name, { type: s.type }));
      }
      const opts = { dataTransfer: dt, bubbles: true, cancelable: true };
      zone.dispatchEvent(new DragEvent('dragenter', opts));
      const entered = zone.classList.contains('image-drag-over');
      zone.dispatchEvent(new DragEvent('dragover', opts));
      zone.dispatchEvent(new DragEvent('drop', opts));
      return { entered, cleared: !zone.classList.contains('image-drag-over') };
    }, files);
  }

  // 1) 单张图片拖入
  await setDoc('起始文本\n');
  const r1 = await dropFiles([{ name: 'shot.png', type: 'image/png' }]);
  await page.waitForTimeout(300);
  check('拖入时显示落点提示', r1.entered);
  check('放开后清除提示', r1.cleared);
  let text = await doc();
  check('插入 Markdown 图片引用', /!\[[^\]]+\]\([^)]*shot\.png\)/.test(text), text);
  let calls = await saved();
  check('调用落盘 API 一次', calls.length === 1, JSON.stringify(calls));
  check('落盘使用原文件名', calls[0] && calls[0].name === 'shot.png');
  check('传入了 dataURL', calls[0] && calls[0].dataUrl.indexOf('data:image/') === 0);

  // 2) 多张图片一次拖入
  await setDoc('');
  await dropFiles([
    { name: 'a.png', type: 'image/png' },
    { name: 'b.jpg', type: 'image/jpeg' },
  ]);
  await page.waitForTimeout(400);
  text = await doc();
  check('多图插入两个引用', (text.match(/!\[/g) || []).length === 2, text);
  calls = await saved();
  check('多图落盘两次', calls.length === 3, JSON.stringify(calls)); // 1 张之前 + 2 张本次

  // 3) 非图片文件被忽略
  await setDoc('原样\n');
  await dropFiles([{ name: 'notes.txt', type: 'text/plain' }]);
  await page.waitForTimeout(200);
  text = await doc();
  check('非图片文件不插入', text === '原样\n', text);
  check('非图片不触发落盘', (await saved()).length === 3);

  // 4) 无运行时错误
  check('无页面错误', errors.length === 0, errors.join(' | '));

  console.log(`\n${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
