// 验证系统窗口材质（Mica/Acrylic）配置与 CSS 分层：
// 1) 配置透明 + 权限；2) setEffects 调用参数；3) chrome 透明、阅读区实色；4) 三主题一致。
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
  check('窗口 transparent=true', conf.app.windows[0].transparent === true);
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
  check('优先 Mica，回退 Acrylic', JSON.stringify(calls[0] && calls[0].effects) === JSON.stringify(['mica', 'acrylic']), JSON.stringify(calls[0]));

  console.log('\n== CSS 分层（亮色） ==');
  const styleOf = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter };
  }, sel);
  const transparent = (bg) => !bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent';
  for (const [name, sel] of [['标题栏', '.titlebar'], ['工具栏', '.toolbar'], ['状态栏', '.statusbar'], ['目录区', '#sidebar']]) {
    const s = await styleOf(sel);
    check(name + '透明', s && transparent(s.bg), JSON.stringify(s));
    check(name + '无 CSS blur', s && (s.blur === 'none' || !s.blur), JSON.stringify(s));
  }
  for (const [name, sel] of [['编辑区', '#editorPane'], ['预览区', '#previewPane']]) {
    const s = await styleOf(sel);
    check(name + '实色', s && !transparent(s.bg), JSON.stringify(s));
  }
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('body 透明', transparent(bodyBg), bodyBg);
  const beforeDisplay = await page.evaluate(() => getComputedStyle(document.body, '::before').display);
  check('模拟渐变底已隐藏', beforeDisplay === 'none', beforeDisplay);

  console.log('\n== 主题切换分层保持 ==');
  for (const theme of ['dark', 'sepia', 'light']) {
    await page.evaluate((t) => {
      document.body.classList.remove('theme-light', 'theme-dark', 'theme-sepia');
      document.body.classList.add('theme-' + t);
    }, theme);
    await page.waitForTimeout(30);
    const sidebar = await styleOf('#sidebar');
    const editor = await styleOf('#editorPane');
    const preview = await styleOf('#previewPane');
    check(theme + '：目录区透明', sidebar && transparent(sidebar.bg), JSON.stringify(sidebar));
    check(theme + '：编辑区实色', editor && !transparent(editor.bg), JSON.stringify(editor));
    check(theme + '：预览区实色', preview && !transparent(preview.bg), JSON.stringify(preview));
  }

  console.log('\n== 无页面错误 ==');
  check('无页面错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
