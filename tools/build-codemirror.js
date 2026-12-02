// 一次性把 CodeMirror 6 打成静态 IIFE，供 Tauri 无构建流程直接加载。
// 运行：node tools/build-codemirror.js
const esbuild = require('esbuild');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outfile = path.join(root, 'src', 'renderer', 'vendor', 'codemirror.js');

esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'cm-entry.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome100'],
  minify: true,
  outfile,
  logLevel: 'info',
});

const fs = require('fs');
const size = fs.statSync(outfile).size;
console.log(`CodeMirror bundle -> ${outfile} (${(size / 1024).toFixed(0)} KB)`);
