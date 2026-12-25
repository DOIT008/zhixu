// 验证预览字体单独控制：15 个选项、覆盖纸色字族、编辑器等宽不变、实时预览同步、持久化
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const INIT = () => {
  const config = {
    editor: { viewMode: 'split', theme: 'light', readingStyle: 'scroll', paperColor: 'bohe', previewFont: 'follow' },
    workspace: '',
  };
  window.__TAURI__ = {
    core: { invoke: (raw, p) => {
      const n = (p && p.name) || raw;
      if (n === 'saveConfig') {
        const c = p && p.args ? p.args[0] : null;
        if (c) Object.assign(config, c);
        return Promise.resolve(config);
      }
      const t = { getConfig: () => config, restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
        listRecentFiles: () => [], readFile: () => '', getWorkspace: () => '', getWallpaperTint: () => null,
        listDrafts: () => [], checkForUpdates: () => ({ available: false }), getHistory: () => [], searchDocuments: () => [] };
      return Promise.resolve(t[n] ? t[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.evaluate(() => {
    const md = '# 预览字体测试\n\n正文段落。\n\n> 引文\n\n`inline` 代码。\n';
    window.__cmView.dispatch({ changes: { from: 0, to: window.__cmView.state.doc.length, insert: md } });
    document.getElementById('preview').innerHTML = window.MarkdownRender.render(md);
  });
  await page.waitForTimeout(250);

  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(220);
  await page.click('.settings-nav-item[data-nav="reading"]');

  const read = () => page.evaluate(() => {
    const pv = document.getElementById('preview');
    const cs = getComputedStyle(pv);
    return {
      preview: cs.fontFamily,
      h1: getComputedStyle(pv.querySelector('h1')).fontFamily,
      p: getComputedStyle(pv.querySelector('p')).fontFamily,
      code: getComputedStyle(pv.querySelector(':not(pre) > code')).fontFamily,
      editor: getComputedStyle(document.getElementById('editor')).fontFamily,
      live: getComputedStyle(document.getElementById('paperLiveSheet')).fontFamily,
      dataset: document.body.dataset.previewFont || '',
      override: getComputedStyle(document.documentElement).getPropertyValue('--preview-font-override').trim(),
    };
  });

  const opts = await page.evaluate(() => [...document.querySelectorAll('#previewFontSelect option')].map(o => o.value));
  check('共 20 个预览字体选项（跟随纸色 + 18 款 + 系统默认）', opts.length === 20, opts.join(','));
  check('本机未安装字体已隐藏且可用字体提示完整', await page.evaluate(() =>
    [...document.querySelectorAll('#previewFontSelect option[data-check]')].some(o => o.hidden)
    && ![...document.querySelectorAll('#previewFontSelect option')].some(o => o.textContent.includes('未安装'))
    && document.getElementById('previewFontAvail').textContent.includes('LXGW WenKai')));

  // 自定义下拉：限高滚动、分组标题、勾选当前项、不显示未安装项
  await page.click('#fontDropdownTrigger');
  await page.waitForTimeout(80);
  const dd = await page.evaluate(() => {
    const m = document.querySelector('.font-dropdown-menu');
    const r = m.getBoundingClientRect();
    return {
      open: m.classList.contains('open'),
      height: r.height,
      bottom: r.bottom,
      viewport: innerHeight,
      options: [...m.querySelectorAll('.fd-option')].map(b => b.dataset.value),
      groups: [...m.querySelectorAll('.fd-group')].map(g => g.textContent),
      selected: m.querySelector('.fd-option.selected')?.dataset.value,
      hiddenLeak: [...m.querySelectorAll('.fd-option')].some(b =>
        [...document.querySelectorAll('#previewFontSelect option')].some(o => o.value === b.dataset.value && o.hidden)),
    };
  });
  check('自定义下拉限高且在视口内', dd.open && dd.height <= 340 && dd.bottom <= dd.viewport, JSON.stringify(dd));
  check('自定义下拉分组清晰、仅列已安装字体且勾选当前项',
    dd.groups.length >= 4 && dd.options.length === 17 && !dd.hiddenLeak && dd.selected === 'follow',
    JSON.stringify(dd));
  await page.click('.font-dropdown-menu .fd-option[data-value="kai"]');
  await page.waitForTimeout(80);
  check('点击自定义下拉项同步原生 select 与按钮文案并收起', await page.evaluate(() =>
    document.getElementById('previewFontSelect').value === 'kai'
    && document.getElementById('fontDropdownTrigger').textContent.includes('KaiTi')
    && !document.querySelector('.font-dropdown-menu').classList.contains('open')));
  await page.evaluate(() => { document.getElementById('previewFontSelect').value = 'follow'; });

  const follow = await read();
  check('跟随纸色时使用纸色自带字族（薄荷雾白 = 楷体）', /KaiTi/.test(follow.preview) && /KaiTi/.test(follow.h1), JSON.stringify(follow));
  check('跟随纸色时实时预览同步为纸色字族', /KaiTi/.test(follow.live), follow.live);

  async function saveFont(font) {
    await page.evaluate((f) => {
      document.getElementById('previewFontSelect').value = f;
      document.getElementById('btnSettingsSave').click();
    }, font);
    await page.waitForFunction(() => !document.getElementById('settingsModal').classList.contains('open'), null, { timeout: 4000 });
    await page.waitForTimeout(140);
    return read();
  }
  async function openSettings() {
    await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
    await page.waitForTimeout(220);
  }

  for (const [font, expect] of [
    ['song', 'SimSun'], ['yahei', 'Microsoft YaHei'], ['fang', 'FangSong'],
    ['kai', 'KaiTi'], ['lxgw', 'LXGW WenKai'], ['lxgwzk', 'LXGW ZhenKai Slab GB'],
    ['fzround', 'FZLanTingYuanS-M-GB'], ['fzhei', 'FZLTHProS'],
    ['fzsong', 'FZLanTingSongS-GB'], ['fzyousong', 'FZYouSongJS 509R'],
    ['system', 'Segoe UI'],
  ]) {
    const r = await saveFont(font);
    check(`选 ${font}：预览页标题/正文/实时预览统一为 ${expect}`,
      r.dataset === font && r.override.includes(expect) && r.preview.includes(expect)
      && r.h1.includes(expect) && r.p.includes(expect) && r.live.includes(expect),
      JSON.stringify(r));
    check(`选 ${font}：行内代码仍等宽、编辑器不受影响`,
      /mono|Consolas|SF Mono/i.test(r.code) && /mono|Consolas|SF Mono/i.test(r.editor),
      JSON.stringify({ code: r.code, editor: r.editor }));
    const cfg = await page.evaluate(async () => (await window.__TAURI__.core.invoke('getConfig')).editor);
    check(`选 ${font}：配置已持久化`, cfg.previewFont === font, JSON.stringify(cfg));
    await openSettings();
  }

  const back = await saveFont('follow');
  check('切回跟随纸色恢复纸色字族且清除覆盖',
    !back.dataset && !back.override && /KaiTi/.test(back.preview) && /KaiTi/.test(back.live),
    JSON.stringify(back));

  check('全程无未捕获 JS 错误', errors.length === 0, errors.join(' | '));
  console.log(`\n预览字体控制验证：${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
