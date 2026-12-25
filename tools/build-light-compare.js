const fs = require('fs');
const img = (f) => 'data:image/png;base64,' + fs.readFileSync('tools/' + f).toString('base64');
const groups = [
  ['米黄系（参照你标红的柔和暖白 #FAFAF8）', 'paper-strip-mibei.png', '#F0E9D6 · 上一版', 'light-strip-mibei-light.png', '#F8F5EE · 淡一档', 'lite-strip-mibei-lite.png', '#FAF8F2 · 近白档'],
  ['淡青系（参照你标红的极简雾白 #F8F9F8）', 'paper-strip-danqing.png', '#E9F0EB · 上一版', 'light-strip-danqing-light.png', '#F5F8F6 · 淡一档', 'lite-strip-danqing-lite.png', '#F8FAF9 · 近白档'],
];
const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
body{margin:0;padding:22px 26px;background:#e9eef4;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:#0f172a}
h1{font-size:20px;margin:0 0 5px}p.lead{margin:0 0 16px;font-size:12.5px;color:#64748b}
.grp{background:#fff;border:1px solid #dde4ed;border-radius:12px;padding:14px 16px;margin-bottom:14px}
.grp h3{margin:0 0 10px;font-size:14px}.cols{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.c b{display:block;font-size:12px;margin:0 0 2px}.c span{display:block;font-size:10.5px;color:#64748b;font-family:Consolas,monospace;margin-bottom:7px}
.c figure{margin:0;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}.c img{display:block;width:100%}
</style></head><body><h1>纸色「淡一档」前后对比</h1><p class="lead">同文档、同字体与内边距，仅调纸面与配套色标浓度；三档逐级减淡，色标、边框与书脊压痕同步降浓；括号里是对应你截图标红的两档。</p>` +
  groups.map(g => `<section class="grp"><h3>${g[0]}</h3><div class="cols">` +
    [['上一版', g[1], g[2]], ['淡一档', g[3], g[4]], ['近白档', g[5], g[6]]]
      .map(c => `<div class="c"><b>${c[0]}</b><span>${c[2]}</span><figure><img src="${img(c[1])}"></figure></div>`).join('') +
    '</div></section>').join('') + '</body></html>';
fs.writeFileSync('tools/paper-light-compare.html', html);
(async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1360, height: 1000 } });
  await p.setContent(html);
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'tools/paper-light-compare.png', clip: { x: 0, y: 0, width: 1360, height: 760 } });
  await b.close();
  console.log('done');
})();
