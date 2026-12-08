// 静态验证：workflow dispatch 失败不推翻已成功的发布（防止回归成用 ? 直接抛错）
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'renderer', 'app.js'), 'utf8');
const helpers = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'helpers.rs'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

check('后端抽出 trigger_workflow 降级函数', /fn trigger_workflow\s*\(/.test(helpers));
check('trigger_workflow 捕获 dispatch 错误而非抛出', /Err\(e\)\s*=>\s*\(Value::Null,\s*false,\s*Some\(e\)\)/.test(helpers));
check('publish_file 使用降级函数', /fn publish_file[\s\S]{0,3000}trigger_workflow\(&gh/.test(helpers));
check('publish_batch 使用降级函数', /fn publish_batch[\s\S]{0,6000}trigger_workflow\(&gh/.test(helpers));
// 关键回归守卫：两处 dispatch 不应再用 `?` 直接把错误抛给整个发布
const staleDispatch = (helpers.match(/dispatches[\s\S]{0,300}\?\;/g) || []).length;
check('dispatch 调用不再用 ? 抛错', staleDispatch === 0, `残留 ${staleDispatch} 处`);
check('返回包含 dispatchOk 字段', (helpers.match(/"dispatchOk"/g) || []).length >= 2);

check('前端定义 dispatchNote', /function dispatchNote\s*\(/.test(app));
check('前端三处发布提示都消费 dispatchOk', (app.match(/dispatchNote\(result\)/g) || []).length >= 3);
check('前端不再无条件宣称构建已启动', !/已发布 \$\{result\.count\} 个文件，构建已启动/.test(app));

console.log(`\n${pass}/${pass + fail} 通过`);
process.exit(fail === 0 ? 0 : 1);
