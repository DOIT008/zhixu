// 验证新版设置面板：左侧分类导航、右侧分组卡片、搜索过滤、开关持久化、关闭按钮
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail === undefined ? '' : detail); }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.addInitScript(() => {
    const config = {
      editor: { viewMode: 'preview', theme: 'light', windowMaterial: 'acrylic', previewWidth: 760, readingStyle: 'scroll' },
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
          getGithubConfig: () => config.github || {},
          saveGithubConfig: (g) => { config.github = g && g.args ? g.args[0] : g; return config.github; },
          getConfigRaw: () => config,
        };
        return Promise.resolve(table[n] ? table[n]() : (String(n).startsWith('get') || String(n).startsWith('list') ? [] : null));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  });

  await page.goto('file://' + path.resolve(__dirname, '..', 'src', 'renderer', 'index.html'));
  await page.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(250);

  check('设置弹窗已打开', await page.evaluate(() => document.getElementById('settingsModal').classList.contains('open')));
  check('左侧导航 5 个分类', await page.locator('.settings-nav-item').count() === 5);
  check('默认落在「通用」', await page.evaluate(() => document.querySelector('.settings-pane.active')?.dataset.pane === 'general'));
  check('通用卡片可见', await page.locator('.settings-pane[data-pane="general"] .settings-card').first().isVisible());
  check('开关为拨动式', await page.locator('#autoSaveEnabled').evaluate(el => el.closest('.switch') !== null));

  await page.click('.settings-nav-item[data-nav="reading"]');
  check('切到「阅读风格」', await page.evaluate(() => document.querySelector('.settings-pane.active')?.dataset.pane === 'reading'));
  check('阅读风格下拉可见', await page.locator('#readingStyleSelect').isVisible());
  check('装饰开关存在', await page.locator('#paperDecorEnabled').isVisible());
  check('藏书印开关默认关', await page.evaluate(() => !document.getElementById('bookSealEnabled').checked));

  await page.click('.settings-nav-item[data-nav="publish"]');
  check('切到「GitHub 发布」', await page.evaluate(() => document.querySelector('.settings-pane.active')?.dataset.pane === 'publish'));
  check('两列字段网格存在', await page.locator('.settings-pane[data-pane="publish"] .setting-grid-2').count() >= 3);
  check('Access Token 可见', await page.locator('#ghToken').isVisible());

  await page.fill('#settingsSearch', '宽度');
  await page.waitForTimeout(80);
  check('搜索自动切到命中分类', await page.evaluate(() => document.querySelector('.settings-pane.active')?.dataset.pane === 'editor'));
  check('搜索隐藏无关行', await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.settings-pane[data-pane="editor"] .setting-row')];
    return rows.length === 2 && rows.filter(r => !r.classList.contains('hidden-by-search')).length === 2;
  }));
  check('搜索自动隐藏无结果分类', await page.evaluate(() => document.querySelector('.settings-pane[data-pane="general"]').classList.contains('empty-search')));

  await page.fill('#settingsSearch', '');
  await page.click('.settings-nav-item[data-nav="reading"]');
  await page.click('#bookSealEnabled', { force: true });
  await page.click('#btnSettingsSave');
  await page.waitForTimeout(250);
  check('保存后关闭弹窗', await page.evaluate(() => !document.getElementById('settingsModal').classList.contains('open')));
  await page.click('[data-cmd="settings"]');
  await page.waitForTimeout(250);
  check('重开回到「通用」', await page.evaluate(() => document.querySelector('.settings-pane.active')?.dataset.pane === 'general'));
  check('藏书印开关持久化', await page.evaluate(() => document.getElementById('bookSealEnabled').checked));
  await page.click('#btnSettingsClose');
  check('右上角关闭按钮生效', await page.evaluate(() => !document.getElementById('settingsModal').classList.contains('open')));
  check('全程无未捕获异常', errors.length === 0, errors.join(' | '));

  console.log(`\n设置面板验证：${pass}/${pass + fail} 通过`);
  await browser.close();
  if (fail) process.exit(1);
})();
