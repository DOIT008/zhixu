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
            getConfig: () => ({ editor: { viewMode: 'split', theme: 'light', windowMaterial: 'acrylic' }, workspace: 'C:/ws' }),
            restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => null,
            listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
            checkForUpdates: () => ({ available: false }), takeOpenFiles: () => [],
            getWallpaperTint: () => '#86d7f0'
          };
          return Promise.resolve(typeof t[name] === 'function' ? t[name]() : (String(name).startsWith('get') ? [] : null));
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

  console.log('\n== 材质开关：三种模式的 effects 映射 ==');
  const modes = await page.evaluate(async () => {
    const call = (m) => window.mdStudio.applyWindowMaterial(m).then(() => {
      window.__effectCalls.push({ probe: m });
      return window.__effectCalls[window.__effectCalls.length - 2].effects;
    });
    const solid = await call('solid');
    const mica = await call('mica');
    const acrylic = await call('acrylic');
    return { solid, mica, acrylic };
  });
  check('solid → 空 effects（清空系统效果）', JSON.stringify(modes.solid) === JSON.stringify([]), JSON.stringify(modes.solid));
  check('mica → 仅 mica', JSON.stringify(modes.mica) === JSON.stringify(['mica']), JSON.stringify(modes.mica));
  check('acrylic → acrylic 优先 + mica 回退', JSON.stringify(modes.acrylic) === JSON.stringify(['acrylic', 'mica']), JSON.stringify(modes.acrylic));

  console.log('\n== CSS 磨砂玻璃质感（亮色） ==');
  const styleOf = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter, border: cs.borderBottomColor || cs.borderColor, borderBottomWidth: cs.borderBottomWidth, borderTopWidth: cs.borderTopWidth, shadow: cs.boxShadow };
  }, sel);
  // Chromium 将 color-mix() 序列化为 color(srgb R G B / alpha) 而非 rgba(...)，两种格式都要兼容
  const semi = (bg) => {
    if (!bg) return false;
    if (/rgba\([^)]*,\s*0?\.\d+\)/.test(bg)) return true;
    const m = bg.match(/color\(srgb [\d.]+ [\d.]+ [\d.]+ \/ (0?\.\d+|1)\)/);
    return !!m && Number(m[1]) < 1;
  };
  const alphaOf = (bg) => {
    if (!bg) return 0;
    let m = bg.match(/rgba\([^)]*,\s*(0?\.\d+|1)\)/);
    if (m) return Number(m[1]);
    m = bg.match(/color\(srgb [\d.]+ [\d.]+ [\d.]+ \/ (0?\.\d+|1)\)/);
    return m ? Number(m[1]) : 0;
  };
  const blurred = (b) => !!b && b !== 'none' && /blur\(/.test(b);
  const blurPxOf = (b) => { const m = (b || '').match(/blur\(([\d.]+)px\)/); return m ? Number(m[1]) : 0; };
  for (const [name, sel] of [['标题栏', '.titlebar'], ['工具栏', '.toolbar'], ['状态栏', '.statusbar']]) {
    const s = await styleOf(sel);
    check(name + '半透明', s && semi(s.bg), JSON.stringify(s));
    check(name + '有磨砂 blur', s && blurred(s.blur), JSON.stringify(s));
    check(name + '有描边/高光', s && !!s.shadow && s.shadow !== 'none', JSON.stringify(s));
  }
  const titlebar = await styleOf('.titlebar');
  const toolbar = await styleOf('.toolbar');
  const statusbar = await styleOf('.statusbar');
  const mainGutter = await styleOf('.main');
  const sidebarGlass = await styleOf('#sidebar');
  const glassAlpha = (s) => s ? alphaOf(s.bg) : 0;
  check('标题栏透明度适中（0.6~0.78）', titlebar && glassAlpha(titlebar) >= 0.6 && glassAlpha(titlebar) <= 0.78, JSON.stringify(titlebar));
  check('标题栏与工具栏之间无分隔线', titlebar && titlebar.borderBottomWidth === '0px', JSON.stringify(titlebar));
  for (const [name, s] of [['工具栏', toolbar], ['状态栏', statusbar], ['面板间隙', mainGutter]]) {
    check(name + '透明度适中（0.6~0.78）', s && glassAlpha(s) >= 0.6 && glassAlpha(s) <= 0.78, JSON.stringify(s));
  }
  check('目录区更透一档（alpha 0.02~0.18）', sidebarGlass && glassAlpha(sidebarGlass) >= 0.02 && glassAlpha(sidebarGlass) <= 0.18, JSON.stringify(sidebarGlass));
  check('目录区轻磨砂（blur 4~8px）', sidebarGlass && blurPxOf(sidebarGlass.blur) >= 4 && blurPxOf(sidebarGlass.blur) <= 8, JSON.stringify(sidebarGlass));
  check('目录区有描边/高光', sidebarGlass && sidebarGlass.shadow !== 'none', JSON.stringify(sidebarGlass));
  check('工具栏下方无白线', toolbar && toolbar.borderBottomWidth === '0px', JSON.stringify(toolbar));
  check('状态栏上方无白线', statusbar && statusbar.borderTopWidth === '0px', JSON.stringify(statusbar));
  check('顶栏/工具栏/状态栏/间隙同色', [titlebar, toolbar, statusbar, mainGutter].every(s => s && s.bg === titlebar.bg), JSON.stringify([titlebar, toolbar, statusbar, mainGutter].map(s => s && s.bg)));

  console.log('\n== 壁纸感知 tint ==');
  await page.waitForTimeout(1500); // 等 requestIdleCallback 读取壁纸主色
  const tintState = await page.evaluate(() => ({
    varValue: document.documentElement.style.getPropertyValue('--wallpaper-tint'),
    titlebarBg: getComputedStyle(document.querySelector('.titlebar')).backgroundColor
  }));
  check('壁纸主色写入 --wallpaper-tint', tintState.varValue.trim().toLowerCase() === '#86d7f0', JSON.stringify(tintState.varValue));
  check('chrome 区叠上 tint（不再是无 tint 的纯白）', tintState.titlebarBg !== 'rgba(255, 255, 255, 0.7)', tintState.titlebarBg);
  for (const [name, sel] of [['编辑区', '#editorPane'], ['预览区', '#previewPane']]) {
    const s = await styleOf(sel);
    check(name + '实色', s && !semi(s.bg), JSON.stringify(s));
    check(name + '无 blur', s && !blurred(s.blur), JSON.stringify(s));
  }
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('body 透明（透出系统材质）', bodyBg === 'rgba(0, 0, 0, 0)' || bodyBg === 'transparent', bodyBg);
  const beforeDisplay = await page.evaluate(() => getComputedStyle(document.body, '::before').display);
  check('模拟渐变底已隐藏（交给系统材质）', beforeDisplay === 'none', beforeDisplay);

  console.log('\n== 菜单 / 下拉框磨砂 ==');
  await page.evaluate(() => {
    document.getElementById('appMenu').classList.add('open');
    document.querySelector('#topmenu .menu-group[data-menu="edit"]').classList.add('open');
  });
  for (const [name, sel] of [
    ['主菜单', '#appMenuPanel'],
    ['编辑下拉', '#topmenu .menu-group[data-menu="edit"] > .dropdown'],
    ['格式选择下拉', '#styleSelect .custom-select-menu']
  ]) {
    const s = await styleOf(sel);
    check(name + '白色实底', s && s.bg === 'rgb(255, 255, 255)', JSON.stringify(s));
    check(name + '无背景模糊', s && !blurred(s.blur), JSON.stringify(s));
  }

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
    const menu = await styleOf('#appMenuPanel');
    const dropdown = await styleOf('#topmenu .menu-group[data-menu="edit"] > .dropdown');
    check(theme + '：目录区更透一档+轻磨砂', sidebar && alphaOf(sidebar.bg) >= 0.02 && alphaOf(sidebar.bg) <= 0.18 && blurPxOf(sidebar.blur) >= 4 && blurPxOf(sidebar.blur) <= 8 && sidebar.shadow !== 'none', JSON.stringify(sidebar));
    check(theme + '：编辑区实色', editor && !semi(editor.bg), JSON.stringify(editor));
    check(theme + '：预览区实色', preview && !semi(preview.bg), JSON.stringify(preview));
    const expectedMenuBg = { dark: 'rgb(26, 31, 41)', sepia: 'rgb(250, 246, 230)', light: 'rgb(255, 255, 255)' }[theme];
    check(theme + '：菜单实色底', menu && menu.bg === expectedMenuBg && !blurred(menu.blur), JSON.stringify(menu));
    check(theme + '：下拉实色底', dropdown && dropdown.bg === expectedMenuBg && !blurred(dropdown.blur), JSON.stringify(dropdown));
  }

  console.log('\n== 无页面错误 ==');
  check('无页面错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
