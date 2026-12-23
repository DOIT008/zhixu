// 从第三方图标库 lucide-static 生成内联 SVG <symbol> 集合，写入 src/renderer/index.html。
// 保持原有 symbol id 不变，所有 <use href="#i-..."> 引用零改动；运行时完全离线，无外链依赖。
// 用法：node tools/build-icons.js
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const iconDir = path.join(root, 'node_modules', 'lucide-static', 'icons');
const htmlPath = path.join(root, 'src', 'renderer', 'index.html');

// 本应用 symbol id -> Lucide 图标名
const MAP = {
  'i-plus': 'plus',
  'i-undo': 'undo',
  'i-redo': 'redo',
  'i-copy': 'copy',
  'i-chevron': 'chevron-right',
  'i-chevron-down': 'chevron-down',
  'i-fold-all': 'chevrons-down-up',
  'i-unfold-all': 'chevrons-up-down',
  'i-folder': 'folder',
  'i-file': 'file-text',
  'i-folder-modern': 'folder-open',
  'i-file-modern': 'file-text',
  'i-bold': 'bold',
  'i-italic': 'italic',
  'i-strike': 'strikethrough',
  'i-underline': 'underline',
  'i-color': 'palette',
  'i-highlight': 'highlighter',
  'i-align': 'align-left',
  'i-align-left': 'align-left',
  'i-align-center': 'align-center',
  'i-align-right': 'align-right',
  'i-align-justify': 'align-justify',
  'i-ul': 'list',
  'i-ol': 'list-ordered',
  'i-task': 'list-todo',
  'i-link': 'link',
  'i-quote': 'text-quote',
  'i-hr': 'separator-horizontal',
  'i-image': 'image',
  'i-code': 'code',
  'i-codeblock': 'square-code',
  'i-table': 'table',
  'i-settings': 'settings',
  'i-refresh': 'refresh-cw',
  'i-min': 'minus',
  'i-max': 'square',
  'i-close': 'x',
  'i-log': 'scroll-text',
  'i-menu': 'menu',
  'i-panel-left': 'panel-left-close',
  'i-panel-right': 'panel-right-close',
  'i-search': 'search',
  'i-help': 'circle-help',
  'i-file-plus': 'file-plus',
  'i-explorer': 'folder-tree',
  'i-edit': 'square-pen',
  'i-trash': 'trash-2',
  'i-new-folder': 'folder-plus',
  'i-pdf': 'file-text',
  'i-search-close': 'x',
  'i-indent': 'indent',
  'i-indent-in': 'indent-increase',
  'i-indent-out': 'indent-decrease',
  'i-format-brush': 'paintbrush',
  'i-clear-format': 'remove-formatting',
  'i-moon': 'moon',
  'i-sun': 'sun',
  'i-focus': 'focus',
  'i-view-split': 'columns-2',
  'i-view-editor': 'file-text',
  'i-view-preview': 'book-open-text',
  'i-sigma': 'sigma',
  'i-more': 'ellipsis',
  'i-publish': 'cloud-upload',
  'i-toast-success': 'circle-check',
  'i-toast-error': 'circle-alert',
  'i-toast-info': 'info',
  // UI 新增图标
  'i-sparkles': 'sparkles',
  'i-folder-search': 'folder-search',
  'i-arrow-up-right': 'arrow-up-right',
  'i-chevron-right-sm': 'chevron-right'
};

const BEGIN = '<!-- ICONS:BEGIN -->';
const END = '<!-- ICONS:END -->';

function symbolOf(id, name) {
  const file = path.join(iconDir, `${name}.svg`);
  if (!fs.existsSync(file)) throw new Error(`Lucide 图标不存在: ${name} (${id})`);
  const raw = fs.readFileSync(file, 'utf8');
  const inner = raw.replace(/^[\s\S]*?\?>\s*/, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  return `    <symbol id="${id}" viewBox="0 0 24 24">${inner}</symbol>`;
}

const lines = Object.entries(MAP).map(([id, name]) => symbolOf(id, name));
let html = fs.readFileSync(htmlPath, 'utf8');
const start = html.indexOf(BEGIN);
const end = html.indexOf(END);
if (start < 0 || end < 0 || end < start) throw new Error('index.html 缺少图标生成标记');
html = html.slice(0, start + BEGIN.length) + '\n' + lines.join('\n') + '\n    ' + html.slice(end);
fs.writeFileSync(htmlPath, html, 'utf8');
console.log(`已生成 ${lines.length} 个 Lucide 图标 symbol（lucide-static）`);
