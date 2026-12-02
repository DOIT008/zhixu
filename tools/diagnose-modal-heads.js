// 诊断各弹窗「标题 + 描述」的结构与排版差异，输出样式表并截图，供列出问题清单
const { chromium } = require('playwright');
const path = require('path');

const TARGETS = [
  { id: 'newFileModal', label: '新建文件(标准modal-head)' },
  { id: 'settingsModal', label: '设置(无modal-head)' },
  { id: 'playgroundModal', label: '语法演练场(无modal-head)' },
  { id: 'confirmModal', label: '确认(modal-head+detail)' },
  { id: 'updateModal', label: '检查更新(动态desc)' },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  await page.addInitScript(() => {
    const config = { editor: { viewMode: 'split', theme: 'light' }, workspace: '' };
    window.__TAURI__ = {
      core: { invoke: (rawName, payload) => {
        const n = (payload && payload.name) || rawName;
        const table = {
          getConfig: () => config, saveConfig: (c) => { Object.assign(config, c || {}); return config; },
          restoreWorkspace: () => null, getTree: () => [], getGithubConfig: () => null,
          listRecentFiles: () => [], readFile: () => '# 标题\n正文', getWorkspace: () => '',
          checkForUpdates: () => ({ available: false }),
        };
        return Promise.resolve(table[n] ? table[n]() : (n.startsWith('list') || n.startsWith('get') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });
  const url = 'file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(400);

  const rows = [];
  for (const t of TARGETS) {
    const info = await page.evaluate((id) => {
      document.querySelectorAll('.modal-backdrop').forEach(el => el.classList.remove('open'));
      const bd = document.getElementById(id);
      if (!bd) return { error: 'not found' };
      bd.classList.add('open');
      const modal = bd.querySelector('.modal');
      // 动态弹窗可能没有默认文案，补一个便于观察
      const h2 = modal.querySelector('h2');
      const desc = modal.querySelector('.desc');
      if (h2 && !h2.textContent.trim()) h2.textContent = '示例标题';
      if (desc && !desc.textContent.trim()) desc.textContent = '这是一段示例描述文字，用来观察标题与描述之间的间距、对齐与层级关系是否连贯。';
      const head = modal.querySelector('.modal-head');
      const detail = modal.querySelector('.modal-detail');
      const cs = (el) => el ? getComputedStyle(el) : null;
      const h = cs(h2), d = cs(desc), det = cs(detail);
      const rect = (el) => el ? el.getBoundingClientRect() : null;
      const rh = rect(h2), rd = rect(desc);
      return {
        hasHead: !!head,
        hasIcon: !!modal.querySelector('.modal-icon'),
        titleSize: h && h.fontSize, titleWeight: h && h.fontWeight, titleColor: h && h.color,
        titleMarginBottom: h && h.marginBottom,
        descSize: d && d.fontSize, descColor: d && d.color, descMarginTop: d && d.marginTop,
        gap: (rh && rd) ? Math.round(rd.top - rh.bottom) : null,
        titleLeft: rh && Math.round(rh.left), descLeft: rd && Math.round(rd.left),
        hasDetail: !!detail, detailColor: det && det.color,
      };
    }, t.id);
    await page.waitForTimeout(120);
    const modal = page.locator(`#${t.id} .modal`);
    if (await modal.count()) {
      await modal.screenshot({ path: path.join(__dirname, `modal-head-${t.id}.png`) });
    }
    rows.push({ label: t.label, ...info });
  }

  console.table(rows);
  await browser.close();
})();
