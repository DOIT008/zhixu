// 验证书刊纸页装饰层：内边距、动态题头/进度线/落款、藏书印、开关回退、单字体族、特殊语法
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
  '写作者真正需要的，是一个不抢戏的界面：目录随文件实时更新，预览所见即所得，发布前自动体检。',
  '',
  '| 项目 | 说明 |',
  '| --- | --- |',
  '| 目录 | 实时更新 |',
  '| 快照 | 双保险 |',
  '',
  '```ts',
  'const x: number = 1;',
  '```',
  '',
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '## 排版与特殊语法',
  '',
  '行内代码 `inline`，数学 $E = mc^2$。',
].join('\n');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'solid', previewWidth: 760, readingStyle: 'scroll', paperDecor: true, bookSeal: false },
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
    window.__cmView.dispatch({ changes: { from: 0, to: window.__cmView.state.doc.length, insert: md } });
  }, SAMPLE);
  await page.waitForFunction(() => !!document.querySelector('#preview h2') && !!document.querySelector('#previewBody .book-progress'), null, { timeout: 5000 });

  const read = () => page.evaluate(() => {
    const p = document.getElementById('preview');
    const cs = getComputedStyle(p);
    const q = (s) => document.querySelector(s);
    const fam = (s) => { const el = q(s); return el ? getComputedStyle(el).fontFamily : ''; };
    return {
      bodyClass: document.body.className,
      padding: cs.padding,
      marginTop: cs.marginTop,
      bgImage: cs.backgroundImage,
      font: fam('#preview > p'),
      h1Font: fam('#preview h1'),
      h2Font: fam('#preview h2'),
      quoteFont: fam('#preview blockquote'),
      thFont: fam('#preview th'),
      tipFont: fam('#preview .vp-admonition-title'),
      codeFont: fam('#preview .vp-code-block code'),
      h1Before: getComputedStyle(q('#preview h1'), '::before').content,
      h2Before: getComputedStyle(q('#preview h2'), '::before').content,
      h2CounterReset: cs.counterReset,
      tableBorderTop: getComputedStyle(q('#preview table')).borderTopWidth,
      tableBorderLeft: getComputedStyle(q('#preview table')).borderLeftWidth,
      tableTdBorderRight: getComputedStyle(q('#preview td')).borderRightWidth,
      codeLang: getComputedStyle(q('#preview .vp-code-block .lang')).position,
      codeBg: getComputedStyle(q('#preview .vp-code-block code')).backgroundColor,
      langTop: getComputedStyle(q('#preview .vp-code-block .lang')).top,
      langRight: getComputedStyle(q('#preview .vp-code-block .lang')).right,
      tableWidth: q('#preview table') ? getComputedStyle(q('#preview table')).width : '',
      progressPos: q('#previewBody .book-progress') ? getComputedStyle(q('#previewBody .book-progress')).position : '',
      bgAttach: cs.backgroundAttachment,
      imgBorder: q('#preview img') ? getComputedStyle(q('#preview img')).borderTopWidth : null,
      meta: q('#preview .book-meta') ? q('#preview .book-meta').textContent : '',
      colophon: q('#preview .book-colophon') ? q('#preview .book-colophon').textContent : '',
      progressBar: q('#previewBody .book-progress > i') ? q('#previewBody .book-progress > i').style.width : '',
      seal: q('#preview .book-seal') ? q('#preview .book-seal').textContent : '',
    };
  });

  console.log('== 默认装饰层 ==');
  const def = await read();
  check('内边距收紧为 48px 左右 / 48px 上 / 76px 下', def.padding === '48px 48px 76px', def.padding);
  check('纸页外边距 24px', def.marginTop === '24px', def.marginTop);
  check('书脊压痕 + 帘纹纸 + 纤维噪点已生效', /linear-gradient/.test(def.bgImage) && /repeating-linear-gradient/.test(def.bgImage), def.bgImage.slice(0, 120));
  check('去写死品牌眉标', def.h1Before === 'none', def.h1Before);
  check('章节自动编号（CSS counter）', def.h2CounterReset.includes('book-chapter') && def.h2Before.includes('book-chapter'), `${def.h2CounterReset} | ${def.h2Before}`);
  check('自动元信息题头含字数与阅读时长', /随笔 · [\d,]+ 字 · 约 \d+ 分钟 · 更新于 \d{2}-\d{2}/.test(def.meta), def.meta);
  check('页脚落款含字数', /全文完 · [\d,]+ 字 · 约 \d+ 分钟/.test(def.colophon), def.colophon);
  check('顶部进度线存在并已计算宽度', def.progressBar !== '', def.progressBar);
  check('三线表去竖线', def.tableBorderTop !== '0px' && def.tableTdBorderRight === '0px', `${def.tableBorderTop} / ${def.tableTdBorderRight}`);
  check('代码语言角标绝对定位且在右上角', def.codeLang === 'absolute' && def.langRight === '8px' && parseFloat(def.langTop) < 8, `${def.codeLang} ${def.langTop}/${def.langRight}`);
  check('代码块内 code 无额外背景', def.codeBg === 'rgba(0, 0, 0, 0)', def.codeBg);
  check('三线表自然撑满内容宽度', parseFloat(def.tableWidth) > 500, def.tableWidth);
  check('进度线固定在预览面板顶边（不穿插正文）', def.progressPos === 'absolute', def.progressPos);
  check('背景附着为 scroll（滚动无阻尼重绘）', def.bgAttach.split(',')[0].trim() === 'scroll', def.bgAttach);
  check('单字体族：正文/标题/引文/表格/提示块一致',
    new Set([def.font, def.h1Font, def.h2Font, def.quoteFont, def.thFont, def.tipFont]).size === 1,
    JSON.stringify([def.font, def.h1Font, def.h2Font, def.quoteFont, def.thFont, def.tipFont]));
  check('代码保留等宽字体', /mono|Consolas|Menlo|Code/i.test(def.codeFont), def.codeFont);

  console.log('\n== 阅读进度线滚动 ==');
  const before = await page.evaluate(() => {
    const p = document.getElementById('preview');
    p.style.overflow = 'auto'; p.style.maxHeight = '300px';
    p.scrollTop = p.scrollHeight;
    p.dispatchEvent(new Event('scroll'));
    return p.parentElement.querySelector('.book-progress > i').style.width;
  });
  await page.waitForTimeout(80);
  check('滚到底部进度线推进到 100%', parseFloat(before) === 100, before);
  await page.evaluate(() => {
    const p = document.getElementById('preview');
    p.style.overflow = ''; p.style.maxHeight = '';
    p.scrollTop = 0;
  });

  // 设置弹窗辅助
  async function saveSettings(mutate) {
    await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
    await page.waitForTimeout(260);
    await page.evaluate(mutate);
    await page.evaluate(() => document.getElementById('btnSettingsSave').click());
    await page.waitForFunction(() => !document.getElementById('settingsModal').classList.contains('open'), null, { timeout: 4000 });
    await page.waitForTimeout(180);
  }

  console.log('\n== 装饰开关与藏书印 ==');
  await saveSettings(() => {
    document.getElementById('readingStyleSelect').value = 'manuscript';
    document.getElementById('bookSealEnabled').checked = true;
  });
  const sealOn = await read();
  check('典藏手稿开启藏书印后出现', sealOn.seal === '知', sealOn.seal);
  check('典藏手稿内边距 50px', sealOn.padding.includes('50px'), sealOn.padding);

  await saveSettings(() => { document.getElementById('bookSealEnabled').checked = false; });
  const sealOff = await read();
  check('关闭藏书印后消失', sealOff.seal === '', sealOff.seal);

  await saveSettings(() => { document.getElementById('paperDecorEnabled').checked = false; });
  const off = await read();
  check('关闭装饰时 body 带 no-book-decor', off.bodyClass.includes('no-book-decor'), off.bodyClass);
  check('关闭装饰时动态题头/落款/进度线移除', !off.meta && !off.colophon && !off.progressBar, `${off.meta}|${off.colophon}|${off.progressBar}`);
  check('关闭装饰时回退基础纸页内边距', off.padding !== '44px 50px 76px', off.padding);
  check('关闭装饰时恢复写死眉标', off.h1Before.includes('知'), off.h1Before);

  await saveSettings(() => {
    document.getElementById('paperDecorEnabled').checked = true;
    document.getElementById('readingStyleSelect').value = 'classic';
  });
  const classic = await read();
  check('经典模式同样不注入装饰 DOM', !classic.meta && !classic.colophon && !classic.progressBar, `${classic.meta}|${classic.colophon}|${classic.progressBar}`);

  const saved = await page.evaluate(async () => {
    const res = await window.__TAURI__.core.invoke('getConfig');
    return res.editor;
  });
  check('装饰与藏书印开关已持久化', saved.paperDecor === true && saved.bookSeal === false && saved.readingStyle === 'classic', JSON.stringify(saved));
  check('无未捕获 JS 错误', errors.length === 0, errors.join('; '));

  console.log(`\n${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
