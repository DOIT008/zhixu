// 验证四套书刊阅读风格 + 经典排版：默认、切换、持久化、纸页样式、宽度联动、暗色主题兼容
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const SAMPLE = [
  '# 知序：一支安静的笔',
  '',
  '> 好的写作工具不该打扰你，只该在你更需要专注的时候，恰如其分地出现。',
  '',
  '## 为什么做它',
  '',
  '写作者真正需要的，是一个不抢戏的界面。',
  '',
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, paperColor: 'yuanxuan' },
      workspace: '',
    };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        if (n === 'saveConfig') {
          const cfg = payload && payload.args ? payload.args[0] : null;
          if (cfg) Object.assign(config, cfg);
          return Promise.resolve(config);
        }
        const table = {
          getConfig: () => config,
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '',
          getWallpaperTint: () => null, listDrafts: () => [], checkForUpdates: () => ({ available: false }),
          getHistory: () => [], searchDocuments: () => [],
        };
        return Promise.resolve(table[n] ? table[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate((md) => {
    const c = window.__cmView;
    c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: md } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
  }, SAMPLE);
  await page.waitForTimeout(200);

  const bodyClasses = () => page.evaluate(() => Array.from(document.body.classList).filter(c => c.startsWith('reading-')));
  const previewStyle = () => page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById('preview'));
    return {
      bg: cs.backgroundColor, font: cs.fontFamily, lineHeight: cs.lineHeight,
      maxWidth: cs.maxWidth, marginTop: cs.marginTop, borderRadius: cs.borderRadius,
      h1Before: getComputedStyle(document.querySelector('#preview h1'), '::before').content,
      h1Color: getComputedStyle(document.querySelector('#preview h1')).color,
      h1Font: getComputedStyle(document.querySelector('#preview h1')).fontFamily,
      quoteFont: getComputedStyle(document.querySelector('#preview blockquote')).fontFamily,
      vpBrand: cs.getPropertyValue('--vp-c-brand-1').trim(),
      tipMask: getComputedStyle(document.querySelector('#preview .vp-admonition.tip .vp-admonition-title'), '::before').maskImage,
    };
  });

  console.log('== 默认与设置项 ==');
  check('默认启用宣纸书卷', (await bodyClasses()).join() === 'reading-scroll', JSON.stringify(await bodyClasses()));
  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(150);
  const sel = await page.evaluate(() => {
    const s = document.getElementById('readingStyleSelect');
    return s ? { value: s.value, options: Array.from(s.options).map(o => o.value) } : null;
  });
  check('设置弹窗含阅读风格下拉', !!sel, JSON.stringify(sel));
  check('下拉含四套书刊 + 经典', sel && sel.options.join() === 'scroll,modern,manuscript,night,classic', sel && sel.options.join());
  check('下拉当前值为 scroll', sel && sel.value === 'scroll', sel && sel.value);

  // 通过真实 UI 切换并保存
  async function choose(style) {
    await page.evaluate(() => {
      const m = document.getElementById('settingsModal');
      if (!m.classList.contains('open')) document.querySelector('[data-cmd="settings"]').click();
    });
    // openSettings 内部 await getGithubConfig 后才回填下拉，等它完成再改值
    await page.waitForTimeout(220);
    await page.evaluate((s) => {
      document.getElementById('readingStyleSelect').value = s;
    }, style);
    await page.evaluate(() => document.getElementById('btnSettingsSave').click());
    await page.waitForFunction(() => !document.getElementById('settingsModal').classList.contains('open'), null, { timeout: 4000 });
    await page.waitForTimeout(80);
    return { classes: await bodyClasses(), style: await previewStyle() };
  }

  console.log('\n== 四套书刊风格切换 ==');
  const modern = await choose('modern');
  check('现代书刊 class 正确', modern.classes.join() === 'reading-modern', modern.classes.join());
  check('现代书刊纸面随当前纸色', modern.style.bg === 'rgb(245, 247, 248)', modern.style.bg);
  check('现代书刊字体随纸色主题（雪雾白·黑体）', /YaHei|Noto Sans SC/.test(modern.style.font), modern.style.font);
  check('现代书刊标题同族墨色', modern.style.h1Color === 'rgb(46, 52, 59)', modern.style.h1Color);

  const manuscript = await choose('manuscript');
  check('典藏手稿 class 正确', manuscript.classes.join() === 'reading-manuscript', manuscript.classes.join());
  check('典藏手稿纸面随当前纸色', manuscript.style.bg === 'rgb(245, 247, 248)', manuscript.style.bg);
  check('典藏手稿字体随纸色主题且标题正文同族', /YaHei|Noto Sans SC/.test(manuscript.style.h1Font) && manuscript.style.h1Font === manuscript.style.font, `${manuscript.style.h1Font} | ${manuscript.style.font}`);
  check('典藏手稿去掉写死品牌眉标', manuscript.style.h1Before === 'none', manuscript.style.h1Before);

  const night = await choose('night');
  check('夜读暖墨 class 正确', night.classes.join() === 'reading-night', night.classes.join());
  check('夜读暖墨深暖褐底', night.style.bg === 'rgb(27, 23, 18)', night.style.bg);
  check('夜读暖墨琥珀色标', night.style.vpBrand === '#d9a45b', night.style.vpBrand);

  const scroll = await choose('scroll');
  check('宣纸书卷 class 正确', scroll.classes.join() === 'reading-scroll', scroll.classes.join());
  check('宣纸书卷纸面随当前纸色', scroll.style.bg === 'rgb(245, 247, 248)', scroll.style.bg);
  check('宣纸书卷字体随纸色主题（单一字族）', /YaHei|Noto Sans SC/.test(scroll.style.font), scroll.style.font);
  check('宣纸书卷引文与正文同族', scroll.style.quoteFont === scroll.style.font, scroll.style.quoteFont);
  check('宣纸书卷纸页直角与衬底边距', scroll.style.borderRadius === '0px' && scroll.style.marginTop === '24px', JSON.stringify(scroll.style));
  check('书刊风格提示块使用实心圆徽章图标', /evenodd/.test(scroll.style.tipMask), scroll.style.tipMask.slice(0, 120));
  check('纸页宽度跟随正文宽度设置', scroll.style.maxWidth === '760px', scroll.style.maxWidth);

  console.log('\n== 经典模式与持久化 ==');
  const classic = await choose('classic');
  check('经典模式无 reading-* class', classic.classes.length === 0, classic.classes.join());
  check('经典模式恢复 VitePress 绿品牌色', classic.style.vpBrand === '#42b883', classic.style.vpBrand);
  check('经典模式保留原 VitePress 提示块图标', !/evenodd/.test(classic.style.tipMask), classic.style.tipMask.slice(0, 120));
  await choose('scroll');
  const saved = await page.evaluate(async () => {
    const res = await window.__TAURI__.core.invoke('getConfig');
    return res.editor.readingStyle;
  });
  check('阅读风格已持久化到配置', saved === 'scroll', saved);

  console.log('\n== 暗色主题下的亮纸兼容 ==');
  await page.evaluate(() => {
    document.body.classList.add('theme-dark');
    document.body.classList.remove('theme-sepia');
  });
  await page.waitForTimeout(100);
  const darkScroll = await previewStyle();
  check('暗色主题下采用纸色对的深色纸', darkScroll.bg === 'rgb(34, 40, 49)', darkScroll.bg);
  check('暗色主题下提示块仍用纸色系变量', darkScroll.vpBrand === '#b3c6d8', darkScroll.vpBrand);

  check('无 JS 错误', errors.length === 0, errors.join('; '));
  console.log(`\n${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
