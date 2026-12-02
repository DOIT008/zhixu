// 验证桥接层错误规范化逻辑（与 tauri-bridge.js 保持一致）
function normalizeError(e) {
  if (e instanceof Error && e.message) return e;
  let msg = '';
  if (typeof e === 'string') msg = e;
  else if (e && typeof e === 'object') {
    msg = (typeof e.message === 'string' && e.message) ||
          (typeof e.error === 'string' && e.error) ||
          (typeof e.detail === 'string' && e.detail) || '';
  } else msg = String(e == null ? '' : e);
  msg = String(msg || '未知错误')
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error:\s*/, '');
  const err = new Error(msg);
  if (e && typeof e === 'object') {
    for (const key of Object.keys(e)) {
      if (key === 'message') continue;
      try { err[key] = e[key]; } catch (_) { /* 只读字段跳过 */ }
    }
  }
  return err;
}

const cases = [
  ['字符串错误', '连接 GitHub 失败：os error 10060', '连接 GitHub 失败：os error 10060'],
  ['{message:undefined}', { message: undefined }, '未知错误'],
  ['Error对象', new Error('读取失败'), '读取失败'],
  ['{error:...}', { error: '权限不足' }, '权限不足'],
  ['null', null, '未知错误'],
  ['带前缀字符串', "Error invoking remote method 'api_call': 网络错误", '网络错误'],
  ['{detail:...}', { detail: '详情错误' }, '详情错误'],
];

let pass = 0;
for (const [name, input, expected] of cases) {
  const out = normalizeError(input);
  const ok = out instanceof Error && out.message === expected;
  console.log(`${ok ? '✓' : '✗'} ${name} => ${JSON.stringify(out.message)} (期望 ${JSON.stringify(expected)})`);
  if (ok) pass++;
}
console.log(`\n${pass}/${cases.length} 通过`);
process.exit(pass === cases.length ? 0 : 1);
