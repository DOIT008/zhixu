// 验证窗口材质磨砂玻璃（Acrylic 优先）：
// 1) 配置透明 + 权限；2) setEffects Acrylic 优先；3) chrome 半透明+blur+白描边、阅读区实色；4) 三主题一致。
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const root = path.resolve(__dirname, '..');
const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const caps = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/capabilities/default.json'), 'utf8'));

(async () => {
  console.log('== 配置与权限 ==');
  check('窗口 transparent=true（透出壁纸必需）', conf.app.windows[0].transparent === true);
  check('decorations=false 保留自定义标题栏', conf.app.windows[0].decorations === false);
  check('已授予 set-effects 权限', caps.permissions.includes('core:window:allow-set-effects'));

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  await page.addInitScript(() => {
    window.__effectCalls = [];
    window.__TAURI__ = {
      core: {
        invoke: (n, pl) => {
          const name = (pl && pl.name) || n;
          const t = {
            getConfig: () => ({ editor: { viewMode: 'split', theme: 'light' }, workspace: 'C:/ws' }),
            restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null,
            listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }), takeOpenFiles: () => []
          };
          return Promise.resolve(t[name] || (String(name).startsWith('get') ? [] : null));
        }
      },
      event: { listen: () => Promise.resolve(() => {}) },
      window: {
        getCurrentWindow: () => ({
          minimize() {}, toggleMaximize() {}, close() {},
          onCloseRequested() {},
          setEffects: (cfg) => { window.__effectCalls.push(cfg); return Promise.resolve(); }
        })
      }
    };
  });

  await page.goto('file://' + path.join(root, 'src/renderer/index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.waitForFunction(() => !!document.body.classList.contains('window-material'), null, { timeout: 5000 });

  console.log('\n== setEffects 调用 ==');
  const calls = await page.evaluate(() => window.__effectCalls);
  check('调用了 setEffects', calls.length >= 1, JSON.stringify(calls));
  check('Acrylic 优先、Mica 回退', JSON.stringify(calls[0] && calls[0].effects) === JSON.stringify(['acrylic', 'mica']), JSON.stringify(calls[0]));

  console.log('\n== CSS 磨砂玻璃质感（亮色） ==');
  const styleOf = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter, border: cs.borderBottomColor || cs.borderColor, shadow: cs.boxShadow };
  }, sel);
  const semi = (bg) => /rgba\([^)]*,\s*0?\.\d+\)/.test(bg || '');
  const blurred = (b) => !!b && b !== 'none' && /blur\(/.test(b);
  for (const [name, sel] of [['标题栏', '.titlebar'], ['工具栏', '.toolbar'], ['状态栏', '.statusbar'], ['目录区', '#sidebar']]) {
    const s = await styleOf(sel);
    check(name + '半透明', s && semi(s.bg), JSON.stringify(s));
    check(name + '有磨砂 blur', s && blurred(s.blur), JSON.stringify(s));
    check(name + '有描边/高光', s && !!s.shadow && s.shadow !== 'none', JSON.stringify(s));
  }
  for (const [name, sel] of [['编辑区', '#editorPane'], ['预览区', '#previewPane']]) {
    const s = await styleOf(sel);
    check(name + '实色', s && !semi(s.bg), JSON.stringify(s));
    check(name + '无 blur', s && !blurred(s.blur), JSON.stringify(s));
  }
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('body 透明（透出系统材质）', bodyBg === 'rgba(0, 0, 0, 0)' || bodyBg === 'transparent', bodyBg);
  const beforeDisplay = await page.evaluate(() => getComputedStyle(document.body, '::before').display);
  check('模拟渐变底已隐藏（交给系统材质）', beforeDisplay === 'none', beforeDisplay);

  console.log('\n== 三主题磨砂质感保持 ==');
  for (const theme of ['dark', 'sepia', 'light']) {
    await page.evaluate((t) => {
      document.body.classList.remove('theme-light', 'theme-dark', 'theme-sepia');
      document.body.classList.add('theme-' + t);
    }, theme);
    await page.waitForTimeout(30);
    const sidebar = await styleOf('#sidebar');
    const editor = await styleOf('#editorPane');
    const preview = await styleOf('#previewPane');
    check(theme + '：目录区半透明+blur', sidebar && semi(sidebar.bg) && blurred(sidebar.blur), JSON.stringify(sidebar));
    check(theme + '：编辑区实色', editor && !semi(editor.bg), JSON.stringify(editor));
    check(theme + '：预览区实色', preview && !semi(preview.bg), JSON.stringify(preview));
  }

  console.log('\n== 无页面错误 ==');
  check('无页面错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
