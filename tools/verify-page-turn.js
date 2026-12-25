// 验证文档切换的 A/B 平面过渡：纸页横移 / 墨迹显影 / 无动画，持久化，且无 3D 翻页
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const INIT = () => {
  const ws = 'C:/ws';
  const config = {
    editor: { viewMode: 'split', theme: 'light', readingStyle: 'scroll', paperDecor: true, switchEffect: 'slide' },
    workspace: ws,
    session: { files: [ws + '/a.md', ws + '/b.md'], activePath: ws + '/a.md' },
  };
  const docs = {
    [ws + '/a.md']: '# 标题 A\n\n这是 A 文档。\n\n## 小节一\n内容一\n',
    [ws + '/b.md']: '# 标题 B\n\n这是 B 文档。\n',
  };
  window.__TAURI__ = {
    core: { invoke: (rawName, payload) => {
      const n = (payload && payload.name) || rawName;
      const a = (payload && payload.args) || [];
      if (n === 'saveConfig') {
        const c = a[0] || payload;
        if (c && c.editor) config.editor = Object.assign({}, config.editor, c.editor);
        return Promise.resolve(config);
      }
      const t = {
        getConfig: () => config,
        restoreWorkspace: () => ws, getWorkspace: () => ws, getCurrentWorkspace: () => ws,
        getDefaultSaveDir: () => ws, getTree: () => [], listRecentFiles: () => [],
        getGithubConfig: () => null, saveGithubConfig: () => null,
        readFile: (p) => ({ path: p, content: docs[p] || '' }),
        writeFile: () => true, getWallpaperTint: () => null,
        listDrafts: () => [], checkForUpdates: () => ({ available: false }),
        getHistory: () => [], searchDocuments: () => [],
      };
      return Promise.resolve(t[n] ? t[n](...a) : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
    } },
    event: { listen: () => Promise.resolve(() => {}) },
    window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
  };
};

(async () => {
  const css = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'renderer', 'styles.css'), 'utf8');
  check('样式表已移除 3D 翻页关键帧与透视',
    !/book-3d-|rotateY|perspective:\s*1800px/.test(css));

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => document.querySelectorAll('#tabbar .tab').length === 2, null, { timeout: 8000 });
  await page.waitForTimeout(200);

  const anim = () => page.evaluate(() => {
    const p = document.getElementById('preview');
    const cs = getComputedStyle(p);
    const ghost = document.querySelector('#previewBody > .book-page-ghost');
    return {
      cls: p.className,
      name: cs.animationName,
      duration: cs.animationDuration,
      ghost: ghost ? ghost.className : '',
      ghostAnim: ghost ? getComputedStyle(ghost).animationName : '',
      ghostHasOldTitle: !!(ghost && ghost.textContent.includes('标题 A')),
    };
  });

  console.log('== A · 纸页横移（默认） ==');
  await page.click('#tabbar .tab:nth-child(2)');
  const fwd = await anim();
  check('向前横移：新页从右侧滑入', fwd.cls.includes('book-in-next') && fwd.name === 'pageSlideInNext', JSON.stringify(fwd));
  check('旧页快照存在且向左轻移淡出', fwd.ghost.includes('fx-slide out-next') && fwd.ghostAnim === 'pageSlideOutNext' && fwd.ghostHasOldTitle, JSON.stringify(fwd));

  await page.waitForTimeout(500);
  const settled = await anim();
  check('动画结束后移除翻页层与动画类', !settled.ghost && !/book-in-(next|prev|ink)/.test(settled.cls), JSON.stringify(settled));

  await page.click('#tabbar .tab:nth-child(1)');
  const back = await anim();
  check('返回上一文档为反向横移', back.ghost.includes('fx-slide out-prev') && back.ghostAnim === 'pageSlideOutPrev' && back.cls.includes('book-in-prev'), JSON.stringify(back));
  await page.waitForTimeout(500);

  async function saveSettings(mutate) {
    await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
    await page.waitForTimeout(260);
    await page.evaluate(mutate);
    await page.evaluate(() => document.getElementById('btnSettingsSave').click());
    await page.waitForFunction(() => !document.getElementById('settingsModal').classList.contains('open'), null, { timeout: 4000 });
    await page.waitForTimeout(200);
  }

  console.log('\n== B · 墨迹显影 ==');
  await saveSettings(() => { document.getElementById('switchEffectSelect').value = 'ink'; });
  await page.click('#tabbar .tab:nth-child(2)');
  const ink = await anim();
  check('墨迹显影：新页柔和显影、旧页淡出',
    ink.cls.includes('book-in-ink') && ink.name === 'pageInkIn' && ink.ghost.includes('fx-ink out-next') && ink.ghostAnim === 'pageInkOut',
    JSON.stringify(ink));
  const cfgInk = await page.evaluate(async () => (await window.__TAURI__.core.invoke('getConfig')).editor);
  check('墨迹显影已持久化', cfgInk.switchEffect === 'ink', JSON.stringify(cfgInk));
  await page.waitForTimeout(500);

  console.log('\n== 经典模式与无动画 ==');
  await saveSettings(() => {
    document.getElementById('readingStyleSelect').value = 'classic';
    document.getElementById('switchEffectSelect').value = 'slide';
  });
  await page.click('#tabbar .tab:nth-child(1)');
  const classic = await anim();
  check('经典模式同样是平面横移（无 3D）',
    classic.cls.includes('book-in-prev') && classic.name === 'pageSlideInPrev' && !classic.name.includes('3d'),
    JSON.stringify(classic));
  await page.waitForTimeout(500);

  await saveSettings(() => { document.getElementById('switchEffectSelect').value = 'none'; });
  await page.click('#tabbar .tab:nth-child(2)');
  const off = await anim();
  check('选择无动画后无动画类与快照', !/book-in-(next|prev|ink)/.test(off.cls) && !off.ghost, JSON.stringify(off));
  const cfgOff = await page.evaluate(async () => (await window.__TAURI__.core.invoke('getConfig')).editor);
  check('无动画设置已持久化', cfgOff.switchEffect === 'none', JSON.stringify(cfgOff));

  check('三档选项齐全', await page.evaluate(() =>
    [...document.querySelectorAll('#switchEffectSelect option')].map(o => o.value).join(',') === 'slide,ink,none'));

  check('无未捕获 JS 错误', errors.length === 0, errors.join('; '));

  console.log(`\n${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
