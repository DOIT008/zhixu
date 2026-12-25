// 验证 15 组纸色下 VitePress 特殊语法（提示块 / 代码标题 / 代码组 / 折叠块 / 目录）清晰可辨，且不回退历史修复
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

const SAMPLE = [
  '# 纸色与 VitePress 语法',
  '',
  '::: tip 写作提示',
  '好的排版不是装饰，而是让读者把注意力留给内容本身。',
  ':::',
  '',
  '::: info 版本说明',
  '本次同步了纸色字族与语义容器配色。',
  ':::',
  '',
  '::: warning 注意',
  '夜读暖墨与经典模式下不适用纸色选择。',
  ':::',
  '',
  '::: danger 危险',
  '清空工作区前请先确认备份。',
  ':::',
  '',
  '::: note 备注',
  '正文保持单一字族，代码保留等宽。',
  ':::',
  '',
  '```ts title="main.ts"',
  'const paper = "xuewu";',
  '```',
  '',
  '::: details 展开查看',
  '折叠内容同样跟随纸色。',
  ':::',
  '',
  '::: code-group',
  '',
  '```ts [配置 A]',
  'const a = 1;',
  '```',
  '',
  '```ts [配置 B]',
  'const b = 2;',
  '```',
  '',
  ':::',
  '',
  '> 引文同样跟随纸色与字族。',
  '',
  '| 能力 | 状态 |',
  '| --- | --- |',
  '| 语义色 | 就绪 |',
  '',
  '正文与 `inline` 代码。',
].join('\n');

function rgb(s) {
  const m = String(s).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\)|rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  if (m[1]) return [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255];
  return [Number(m[4]), Number(m[5]), Number(m[6])];
}
function dist(a, b) {
  if (!a || !b) return 0;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function contrast(a, b) {
  const lum = (c) => {
    const v = c.map(x => { const s = x / 255; return s <= .03928 ? s / 12.92 : Math.pow((s + .055) / 1.055, 2.4); });
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  };
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'preview', theme: 'light', readingStyle: 'scroll', paperColor: 'xuewu' },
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
  await page.waitForTimeout(250);

  const read = () => page.evaluate(() => {
    const out = { paper: getComputedStyle(document.getElementById('preview')).backgroundColor, boxes: {} };
    for (const t of ['tip', 'info', 'warning', 'danger', 'note']) {
      const el = document.querySelector('#preview .vp-admonition.' + t);
      const title = el && el.querySelector('.vp-admonition-title');
      out.boxes[t] = el ? {
        bg: getComputedStyle(el).backgroundColor,
        title: title ? getComputedStyle(title).color : '',
        body: getComputedStyle(el).color,
        shadow: getComputedStyle(el).boxShadow,
      } : null;
    }
    const codeTitle = document.querySelector('#preview .vp-code-title');
    out.codeTitle = codeTitle ? {
      bg: getComputedStyle(codeTitle).backgroundColor,
      border: getComputedStyle(codeTitle).borderTopColor,
      color: getComputedStyle(codeTitle).color,
    } : null;
    const details = document.querySelector('#preview .vp-details.custom-block.details');
    out.details = details ? { bg: getComputedStyle(details).backgroundColor, border: getComputedStyle(details).borderTopColor } : null;
    const code = document.querySelector('#preview :not(pre) > code');
    out.codeFont = code ? getComputedStyle(code).fontFamily : 'MISSING';
    const table = document.querySelector('#preview table');
    const pv = document.getElementById('preview');
    const pcs = getComputedStyle(pv);
    out.tableDisplay = table ? getComputedStyle(table).display : 'MISSING';
    out.tableWidth = table ? table.getBoundingClientRect().width : 0;
    out.contentWidth = pv.clientWidth - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight);
    const lang = document.querySelector('#preview .vp-code-block .lang');
    out.langPos = lang ? getComputedStyle(lang).position : 'MISSING';
    const radius = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).borderRadius : 'MISSING'; };
    const tipEl = document.querySelector('#preview .vp-admonition.tip');
    out.tipBorder = tipEl ? {
      top: getComputedStyle(tipEl).borderTopWidth,
      left: getComputedStyle(tipEl).borderLeftWidth,
      right: getComputedStyle(tipEl).borderRightWidth,
      bottom: getComputedStyle(tipEl).borderBottomWidth,
      shadow: getComputedStyle(tipEl).boxShadow,
    } : null;
    out.radii = {
      paper: radius('#preview'),
      tip: radius('#preview .vp-admonition.tip'),
      details: radius('#preview .vp-details.custom-block.details'),
      codeTitle: radius('#preview .vp-code-title'),
      codeBlock: radius('#preview .vp-code-block'),
      inlineCode: radius('#preview :not(pre) > code'),
      tabs: radius('#preview .vp-code-group .tabs'),
      blockquote: radius('#preview blockquote'),
    };
    return out;
  });

  await page.evaluate(() => document.querySelector('[data-cmd="settings"]')?.click());
  await page.waitForTimeout(180);

  console.log('== 浅色纸（15 组）：细线圆角提示块 + 其余直角 + 表格撑满 ==');
  const keys = await page.evaluate(() => [...document.querySelectorAll('#paperColorPicker .paper-chip')].map(e => e.dataset.paper));
  check('纸色选择器共 15 组', keys.length === 15, keys.join(','));
  for (const key of keys) {
    await page.evaluate((k) => document.querySelector(`#paperColorPicker .paper-chip[data-paper="${k}"]`).click(), key);
    await page.waitForTimeout(60);
    const r = await read();
    const paper = rgb(r.paper);
    const types = ['tip', 'info', 'warning', 'danger'];
    const bgs = types.map(t => rgb(r.boxes[t].bg));
    const titles = types.map(t => r.boxes[t].title);
    const vis = bgs.every(b => dist(b, paper) > 8);
    const distinct = new Set(bgs.map(b => b.map(Math.round).join(','))).size === 4;
    const readable = types.every(t => contrast(rgb(r.boxes[t].title), paper) >= 4.5 && contrast(rgb(r.boxes[t].body), paper) >= 7);
    check(`纸色 ${key}：四类语义容器清晰区分`, vis && distinct, JSON.stringify({ bgs, titles }));
    check(`纸色 ${key}：标题与正文对比达标`, readable, JSON.stringify(titles));
    check(`纸色 ${key}：提示块 1px 细线 border + 6px 圆角，无左侧粗色块`,
      r.radii.tip === '6px' && r.tipBorder && r.tipBorder.top === '1px' && r.tipBorder.left === '1px'
      && r.tipBorder.right === '1px' && r.tipBorder.bottom === '1px' && r.tipBorder.shadow === 'none',
      JSON.stringify({ radius: r.radii.tip, border: r.tipBorder }));
    check(`纸色 ${key}：其余预览容器全部直角`,
      Object.entries(r.radii).filter(([k]) => k !== 'tip').every(([, v]) => v === '0px'),
      JSON.stringify(r.radii));
    check(`纸色 ${key}：代码标题与折叠块有明确底色`,
      dist(rgb(r.codeTitle.bg), paper) > 6 && dist(rgb(r.details.bg), paper) > 4,
      JSON.stringify({ codeTitle: r.codeTitle, details: r.details }));
    check(`纸色 ${key}：表格自然撑满整行`,
      r.tableDisplay === 'table' && r.tableWidth >= r.contentWidth * 0.95,
      JSON.stringify({ display: r.tableDisplay, tableWidth: r.tableWidth, contentWidth: r.contentWidth }));
    check(`纸色 ${key}：历史修复未回退（等宽代码 / 语言角标）`,
      /mono|Consolas|SF Mono/i.test(r.codeFont) && r.langPos === 'absolute',
      JSON.stringify({ codeFont: r.codeFont, langPos: r.langPos }));
  }

  const custom = await page.evaluate(() => {
    const t = document.querySelector('#preview table');
    t.style.width = '62%';
    const pv = document.getElementById('preview');
    const cs = getComputedStyle(pv);
    const cw = pv.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { w: t.getBoundingClientRect().width, cw };
  });
  check('表格有特别设定宽度时尊重设定', Math.abs(custom.w - custom.cw * 0.62) < 4, JSON.stringify(custom));
  await page.evaluate(() => { document.querySelector('#preview table').style.width = ''; });

  console.log('\n== 深色纸：细线圆角提示块 + 表格撑满 ==');
  await page.evaluate(() => document.getElementById('btnToggleTheme').click());
  await page.waitForTimeout(200);
  const dark = await read();
  const dp = rgb(dark.paper);
  const darkBgs = ['tip', 'info', 'warning', 'danger'].map(t => rgb(dark.boxes[t].bg));
  const darkTitles = ['tip', 'info', 'warning', 'danger'].map(t => dark.boxes[t].title);
  check('深色纸下四类语义容器清晰区分',
    darkBgs.every(b => dist(b, dp) > 8) && new Set(darkBgs.map(b => b.map(Math.round).join(','))).size === 4,
    JSON.stringify({ paper: dark.paper, bgs: darkBgs, titles: darkTitles }));
  check('深色纸下提示块标题与正文对比达标',
    ['tip', 'info', 'warning', 'danger'].every(t => contrast(rgb(dark.boxes[t].title), dp) >= 4.5 && contrast(rgb(dark.boxes[t].body), dp) >= 7),
    JSON.stringify(darkTitles));
  check('深色纸下提示块同样 1px 细线 border + 6px 圆角，其余直角',
    dark.radii.tip === '6px' && dark.tipBorder && dark.tipBorder.top === '1px' && dark.tipBorder.left === '1px'
    && dark.tipBorder.shadow === 'none'
    && Object.entries(dark.radii).filter(([k]) => k !== 'tip').every(([, v]) => v === '0px'),
    JSON.stringify({ radii: dark.radii, border: dark.tipBorder }));
  check('深色纸下表格同样自然撑满整行',
    dark.tableDisplay === 'table' && dark.tableWidth >= dark.contentWidth * 0.95,
    JSON.stringify({ display: dark.tableDisplay, tableWidth: dark.tableWidth, contentWidth: dark.contentWidth }));

  check('全程无未捕获 JS 错误', errors.length === 0, errors.join(' | '));
  console.log(`\nVitePress 语法可见性验证：${pass}/${pass + fail} 通过`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
