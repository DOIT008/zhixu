'use strict';
// 验证：发布后一键打开线上——URL 推导（GitHub Pages / 自定义域名）、命令面板入口、toast 按钮样式
const { chromium } = require('playwright');
const path = require('path');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail == null ? '' : detail); }
};

async function launchWith(siteUrl) {
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript((url) => {
    window.__openedUrls = [];
    const gh = { owner: 'octocat', repo: 'my-docs', siteUrl: url };
    window.__TAURI__ = {
      core: { invoke: (n, pl) => {
        const name = (pl && pl.name) || n;
        const t = {
          getConfig: () => ({ editor: { viewMode: 'split', theme: 'light', scrollSync: true }, workspace: 'C:/ws', github: gh }),
          restoreWorkspace: () => 'C:/ws', getTree: () => [], getGithubConfig: () => gh,
          listRecentFiles: () => [], readFile: () => '', getWorkspace: () => 'C:/ws',
          checkForUpdates: () => ({ available: false }),
          saveConfig: (cfg) => Promise.resolve(Object.assign({ github: gh }, cfg || {})),
        };
        if (name === 'openExternal') { window.__openedUrls.push((pl.args && pl.args[0]) || ''); return Promise.resolve(true); }
        return Promise.resolve(typeof t[name] === 'function' ? t[name]() : (t[name] || (String(name).startsWith('get') ? [] : null)));
      } },
      event: { listen: () => Promise.resolve(() => {}) },
      window: { getCurrentWindow: () => ({ minimize(){}, toggleMaximize(){}, close(){}, onCloseRequested(){} }) },
    };
  }, siteUrl);
  await p.goto('file://' + path.resolve('src/renderer/index.html'));
  await p.waitForFunction(() => !!window.__cmView, null, { timeout: 8000 });
  await p.waitForTimeout(300);
  // 通过真实设置面板保存一次，确保 state.config.github 被填充（模拟用户已配置）
  await p.evaluate((url) => {
    document.getElementById('ghOwner').value = 'octocat';
    document.getElementById('ghRepo').value = 'my-docs';
    document.getElementById('ghSiteUrl').value = url;
    document.getElementById('btnSettingsSave').click();
  }, siteUrl);
  await p.waitForTimeout(350);
  return { b, p, errs };
}

async function openViaPalette(p) {
  await p.keyboard.press('Control+k');
  await p.waitForTimeout(150);
  const open = await p.evaluate(() => !!document.getElementById('commandPaletteModal')?.classList.contains('open'));
  if (!open) return false;
  await p.evaluate(() => {
    const input = document.getElementById('commandInput');
    input.value = '打开线上';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await p.waitForTimeout(150);
  // 命令面板的 Enter 绑定在输入框上，直接点列表项更稳
  await p.evaluate(() => {
    const item = document.querySelector('#commandList button.quick-open-item');
    if (item) item.click();
  });
  await p.waitForTimeout(250);
  return true;
}

(async () => {
  console.log('\n== URL 推导：GitHub Pages（siteUrl 留空）==');
  {
    const { b, p, errs } = await launchWith('');
    const opened = await openViaPalette(p);
    check('命令面板已打开', opened);
    const urls = await p.evaluate(() => window.__openedUrls);
    check('默认推导 GitHub Pages 地址', urls.length >= 1 && urls[0] === 'https://octocat.github.io/my-docs/', JSON.stringify(urls));
    check('无 pageerror', errs.length === 0, errs.slice(0, 3));
    await b.close();
  }

  console.log('\n== URL 推导：自定义域名 ==');
  {
    const { b, p } = await launchWith('https://docs.example.com');
    await openViaPalette(p);
    const urls = await p.evaluate(() => window.__openedUrls);
    check('自定义域名优先', urls.some(u => u === 'https://docs.example.com/'), JSON.stringify(urls));
    await b.close();
  }

  console.log('\n== URL 推导：无协议/多余斜杠自动修正 ==');
  {
    const { b, p } = await launchWith('docs.example.com///');
    await openViaPalette(p);
    const urls = await p.evaluate(() => window.__openedUrls);
    check('无协议地址补 https 并收尾斜杠', urls.some(u => u === 'https://docs.example.com/'), JSON.stringify(urls));
    await b.close();
  }

  console.log('\n== 结构与样式 ==');
  {
    const { b, p } = await launchWith('');
    check('站点地址输入框存在', await p.evaluate(() => !!document.getElementById('ghSiteUrl')));
    const btnOk = await p.evaluate(() => {
      const toast = document.getElementById('toast');
      toast.innerHTML = '<button class="toast-action" id="__testAction">打开</button>';
      const ok = getComputedStyle(document.getElementById('__testAction')).cursor === 'pointer';
      toast.className = 'toast';
      return ok;
    });
    check('toast-action 按钮样式生效', btnOk);
    await b.close();
  }

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
