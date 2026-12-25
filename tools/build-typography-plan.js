// 生成「15 组纸色 × 专属排版」方案总览图（规格表 + 色卡）
const { chromium } = require('playwright');
const path = require('path');
const { SCHEMES } = require('./paper-typography-data');

(async () => {
  const rows = SCHEMES.map(s => `<tr>
    <td class="num">${s.num}</td>
    <td><span class="sw" style="background:${s.light}"></span><b>${s.name}</b><code>${s.light}</code></td>
    <td><span class="sw" style="background:${s.dark}"></span><b>${s.darkName}</b><code>${s.dark}</code></td>
    <td class="layout">${s.layout}${s.badge ? `<em>${s.badge}</em>` : ''}</td>
    <td class="desc">${s.layoutDesc}</td>
  </tr>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:26px 30px 30px;background:#f2f5f9;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:#0f172a}
    h1{font-size:22px;margin:0 0 6px}.lead{font-size:12.5px;color:#64748b;margin:0 0 18px}
    .card{background:#fff;border:1px solid #dde4ed;border-radius:12px;overflow:hidden}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{text-align:left;background:#f8fafc;color:#475569;font-weight:600;font-size:11px;padding:10px 12px;border-bottom:1px solid #e2e8f0}
    td{padding:10px 12px;border-bottom:1px solid #eef2f6;vertical-align:middle}
    tr:last-child td{border-bottom:0}
    td.num{font-family:Consolas,monospace;color:#64748b;font-weight:600;width:38px}
    .sw{display:inline-block;width:28px;height:24px;border-radius:5px;border:1px solid rgba(15,23,42,.12);vertical-align:middle;margin-right:8px}
    td b{font-weight:600;margin-right:6px}
    td code{font-family:Consolas,monospace;font-size:10.5px;color:#64748b}
    td.layout{white-space:nowrap;color:#1d4ed8;font-weight:600;width:150px}
    td.layout em{font-style:normal;font-size:9.5px;background:#dcfce7;color:#15803d;padding:1px 6px;border-radius:999px;margin-left:6px;font-weight:600}
    td.desc{color:#475569;font-size:11.5px;line-height:1.5}
    .foot{margin-top:12px;font-size:11px;color:#64748b;line-height:1.7}
  </style></head><body>
    <h1>15 组纸色 × 专属精致排版 · 方案总览</h1>
    <p class="lead">01–14 整合自两轮配色方案，并按你的要求追加 15 · 纯白 #FFFFFF；每组配一套独立排印规格，字族由阅读风格统一控制，不只是换底色。</p>
    <div class="card"><table>
      <thead><tr><th>#</th><th>浅色纸</th><th>深色纸（主题联动）</th><th>排版气质</th><th>专属排版细节</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="foot">统一约束：字号、48px 内边距、正文结构与装饰开关均保持不变；01–06 与 15 原图只给了浅色值，已按同色系补配深色纸以便亮/暗主题自动切换。07 雪雾白 × 月影灰为默认，夜读暖墨与经典模式不适用。</p>
  </body></html>`;
  require('fs').writeFileSync(path.join(__dirname, 'paper-typography-plan.html'), html);
  const b = await chromium.launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  await p.setContent(html);
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(__dirname, 'paper-typography-plan.png'), fullPage: true });
  await b.close();
  console.log('plan sheet done');
})();
