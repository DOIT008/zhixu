// CodeMirror 6 打包入口：把编辑内核 + Typora 式所见即所得装饰暴露为 window.CM6。
// 只在升级 CodeMirror 时用 tools/build-codemirror.js 重新打包，日常无构建流程。
import { EditorState, StateEffect, StateField, Compartment, Prec } from '@codemirror/state';
import { EditorView, Decoration, ViewPlugin, keymap, drawSelection, highlightActiveLine, placeholder, WidgetType } from '@codemirror/view';
import { syntaxHighlighting, HighlightStyle, indentOnInput, bracketMatching, foldGutter, foldKeymap, LanguageDescription, syntaxTree } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage, insertNewlineContinueMarkup, deleteMarkupBackward } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';

import { tags as t } from '@lezer/highlight';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';

// 颜色交给 CM 自带高亮；字号/字重/间距统一交给下面的所见即所得装饰，
// 避免 inline style 覆盖 CSS class 造成层级失控。
const typoraHighlight = HighlightStyle.define([
  // lezer-markdown 给标题打的是 heading1/2/...（不是通用 heading），需逐级加粗
  { tag: t.heading, fontWeight: '700' },
  { tag: t.heading1, fontWeight: '700', fontSize: '1.25em' },
  { tag: t.heading2, fontWeight: '700', fontSize: '1.15em' },
  { tag: t.heading3, fontWeight: '700', fontSize: '1.08em' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, color: 'var(--accent-strong, #087f52)', fontFamily: 'var(--font-mono, monospace)' },
  { tag: t.link, color: 'var(--accent, #0f9d68)' },
  { tag: t.url, color: 'var(--accent, #0f9d68)' },
  { tag: t.quote, color: 'var(--text-faint, #64748b)' },
]);

// 隐藏装饰：把 Markdown 语法标记（#、**、:::、|、](url) 等）从视图里抹掉，
// 文档模型保持不变，app.js 的所有 selection/value 逻辑照常工作。
const HIDDEN = Decoration.replace({});
const markCache = Object.create(null);
function markRange(cls, from, to) {
  if (to <= from) return null;
  const d = markCache[cls] || (markCache[cls] = Decoration.mark({ class: cls }));
  return d.range(from, to);
}

const CONTAINER_RE = /^(tip|warning|danger|info|note|caution|important|details)$/i;
const HEAD_RE = /^(#{1,6})\s+(.*)$/;
const FENCE_RE = /^(\s*)(`{3,}|~{3,})(.*)$/;
const QUOTE_RE = /^(\s*(?:>\s?)+)(.*)$/;
const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;
const TABLE_SEP_RE = /^\s*\|[\s:\-|]+\|\s*$/;
const CONTAINER_OPEN_RE = /^\s*:{3}\s*([A-Za-z]+)?\s*(.*)$/;

// 行内元素：代码 / 粗体 / 删除线 / 高亮 / 图片 / 链接 / 行内公式 / 斜体
const INLINE_RE = new RegExp(
  '(`+)([^`]*?)\\1' +
  '|\\*\\*([^*\\n]+?)\\*\\*' +
  '|__([^_\\n]+?)__' +
  '|~~([^~\\n]+?)~~' +
  '|==([^=\\n]+?)==' +
  '|!\\[([^\\]\\n]*)\\]\\(([^)\\n]*)\\)' +
  '|\\[([^\\]\\n]+)\\]\\(([^)\\n]*)\\)' +
  '|\\$([^$\\n]+)\\$' +
  '|\\*([^*\\s][^*\\n]*?[^*\\s])\\*' +
  '|_([^_\\s][^_\\n]*?[^_\\s])_' +
  '|<([^>\\n]+)>',
  'g'
);
// autolink/路径链接 <...>：只把像链接的内容（含 / 或 .扩展名 或 http/mailto）当链接，
// 避免误伤行内 HTML 标签 <span> 之类。
function isLinkLike(v) {
  // 排除 HTML 标签名（span / div / 结束标签 /span 等），避免误伤行内 HTML
  if (/^\/?[a-zA-Z][\w-]*$/.test(v)) return false;
  return /^(https?:\/\/|mailto:|\/)/i.test(v) || /\.(md|html?|png|jpe?g|gif|svg|pdf|webp|txt)(\?|$)/i.test(v) || /[\/\\]/.test(v);
}

function decorateInline(text, off, out, depth = 0) {
  if (depth > 3 || !text) return;
  const re = new RegExp(INLINE_RE.source, 'g');
  let m;
  while ((m = re.exec(text)) !== null) {
    const s = off + m.index;
    const e = s + m[0].length;
    if (m[1] !== undefined) {
      const n = m[1].length;
      out.push(HIDDEN.range(s, s + n), HIDDEN.range(e - n, e));
      const c = markRange('cm-md-code', s + n, e - n); if (c) out.push(c);
    } else if (m[3] !== undefined || m[4] !== undefined) {
      const inner = m[3] !== undefined ? m[3] : m[4];
      out.push(HIDDEN.range(s, s + 2), HIDDEN.range(e - 2, e));
      const c = markRange('cm-md-strong', s + 2, e - 2); if (c) out.push(c);
      decorateInline(inner, s + 2, out, depth + 1);
    } else if (m[5] !== undefined) {
      out.push(HIDDEN.range(s, s + 2), HIDDEN.range(e - 2, e));
      const c = markRange('cm-md-strike', s + 2, e - 2); if (c) out.push(c);
      decorateInline(m[5], s + 2, out, depth + 1);
    } else if (m[6] !== undefined) {
      out.push(HIDDEN.range(s, s + 2), HIDDEN.range(e - 2, e));
      const c = markRange('cm-md-mark', s + 2, e - 2); if (c) out.push(c);
    } else if (m[7] !== undefined || m[9] !== undefined) {
      const isImage = m[7] !== undefined;
      const label = isImage ? m[7] : m[9];
      const openLen = isImage ? 2 : 1;
      const labelStart = s + openLen;
      const labelEnd = labelStart + label.length;
      out.push(HIDDEN.range(s, labelStart), HIDDEN.range(labelEnd, e));
      const c = markRange(isImage ? 'cm-md-image' : 'cm-md-link', labelStart, labelEnd); if (c) out.push(c);
      decorateInline(label, labelStart, out, depth + 1);
    } else if (m[11] !== undefined) {
      out.push(HIDDEN.range(s, s + 1), HIDDEN.range(e - 1, e));
      const c = markRange('cm-md-math', s + 1, e - 1); if (c) out.push(c);
    } else if (m[12] !== undefined || m[13] !== undefined) {
      const inner = m[12] !== undefined ? m[12] : m[13];
      out.push(HIDDEN.range(s, s + 1), HIDDEN.range(e - 1, e));
      const c = markRange('cm-md-em', s + 1, e - 1); if (c) out.push(c);
      decorateInline(inner, s + 1, out, depth + 1);
    } else if (m[14] !== undefined && isLinkLike(m[14])) {
      out.push(HIDDEN.range(s, s + 1), HIDDEN.range(e - 1, e));
      const c = markRange('cm-md-link', s + 1, e - 1); if (c) out.push(c);
    }
  }
}

class CheckWidget extends WidgetType {
  constructor(checked) { super(); this.checked = !!checked; }
  eq(other) { return other.checked === this.checked; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-check' + (this.checked ? ' checked' : '');
    span.textContent = this.checked ? '☑' : '☐';
    span.setAttribute('contenteditable', 'false');
    return span;
  }
  ignoreEvent() { return true; }
}

const wysiwygPlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.build(view); }
  update(u) {
    if (u.docChanged || u.viewportChanged || u.selectionSet) this.decorations = this.build(u.view);
  }

  build(view) {
    const doc = view.state.doc;
    const active = new Set();
    for (const r of view.state.selection.ranges) {
      active.add(doc.lineAt(r.from).number);
      if (r.to !== r.from) active.add(doc.lineAt(r.to).number);
    }

    // 先整体扫一遍表格块，标记表头/分隔/数据行
    const tableRoles = new Map();
    for (let i = 1; i <= doc.lines; i += 1) {
      const cur = doc.line(i).text;
      if (TABLE_ROW_RE.test(cur) && i < doc.lines && TABLE_SEP_RE.test(doc.line(i + 1).text)) {
        tableRoles.set(i, 'head');
        tableRoles.set(i + 1, 'sep');
        let j = i + 2;
        while (j <= doc.lines && TABLE_ROW_RE.test(doc.line(j).text)) { tableRoles.set(j, 'body'); j += 1; }
        i = j - 1;
      }
    }

    const out = [];
    const addLine = (cls, line) => { if (cls) out.push(Decoration.line({ class: cls }).range(line.from)); };
    const hide = (from, to) => { if (to > from) out.push(HIDDEN.range(from, to)); };

    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let container = '';
    let inFrontmatter = false;

    for (let n = 1; n <= doc.lines; n += 1) {
      const line = doc.line(n);
      const text = line.text;
      const off = line.from;
      const isActive = active.has(n);

      // frontmatter 块
      if (n === 1 && /^---\s*$/.test(text)) { inFrontmatter = true; if (!isActive) addLine('cm-frontmatter', line); continue; }
      if (inFrontmatter) {
        if (/^---\s*$/.test(text)) { inFrontmatter = false; if (!isActive) addLine('cm-frontmatter', line); }
        else if (!isActive) { addLine('cm-frontmatter', line); decorateInline(text, off, out); }
        continue;
      }

      // 围栏代码块
      const fence = text.match(FENCE_RE);
      if (inFence) {
        if (fence && fence[2][0] === fenceChar && fence[2].length >= fenceLen) {
          inFence = false;
          if (!isActive) {
            addLine('cm-fence-close', line);
            hide(off + fence[1].length, off + fence[1].length + fence[2].length);
          }
        } else if (!isActive) {
          addLine('cm-code-line', line);
        }
        continue;
      }
      if (fence) {
        inFence = true; fenceChar = fence[2][0]; fenceLen = fence[2].length;
        if (!isActive) {
          addLine('cm-fence-open', line);
          const markStart = off + fence[1].length + fence[2].length;
          hide(off + fence[1].length, markStart);
          if (fence[3].trim()) {
            const c = markRange('cm-fence-lang', markStart, off + text.length);
            if (c) out.push(c);
          }
        }
        continue;
      }

      // VitePress 容器
      const cop = text.match(CONTAINER_OPEN_RE);
      if (cop && cop[1] && CONTAINER_RE.test(cop[1])) {
        container = cop[1].toLowerCase();
        if (!isActive) {
          addLine('cm-cont-open cm-cont-' + container, line);
          const dots = text.indexOf(':::');
          hide(off + dots, off + dots + 3);
          const typeIdx = text.indexOf(cop[1], dots);
          if (typeIdx >= 0) {
            const c = markRange('cm-cont-type', off + typeIdx, off + typeIdx + cop[1].length);
            if (c) out.push(c);
            const titleStart = typeIdx + cop[1].length;
            const title = text.slice(titleStart).trim();
            if (title) decorateInline(text.slice(titleStart).trimStart(), off + text.length - title.length, out);
          }
        }
        continue;
      }
      if (container && /^\s*:{3}\s*$/.test(text)) {
        if (!isActive) { addLine('cm-cont-close cm-cont-' + container, line); hide(off, off + text.length); }
        container = '';
        continue;
      }
      const inContainer = !!container;
      if (inContainer && !isActive) addLine('cm-cont-body cm-cont-' + container, line);

      // 表格
      const role = tableRoles.get(n);
      if (role) {
        if (isActive) continue;
        if (role === 'sep') { addLine('cm-table-sep', line); hide(off, off + text.length); continue; }
        addLine('cm-table-row cm-table-' + role + (inContainer ? ' cm-in-cont' : ''), line);
        const first = text.indexOf('|');
        const last = text.lastIndexOf('|');
        if (first >= 0) {
          hide(off + first, off + first + 1);
          if (last > first) {
            hide(off + last, off + last + 1);
            for (let k = first + 1; k < last; k += 1) {
              if (text[k] === '|') {
                const c = markRange('cm-table-pipe', off + k, off + k + 1);
                if (c) out.push(c);
              }
            }
            decorateInline(text.slice(first + 1, last), off + first + 1, out);
          }
        }
        continue;
      }

      if (isActive) continue;

      // 标题
      const head = text.match(HEAD_RE);
      if (head) {
        addLine('cm-heading cm-h' + head[1].length, line);
        const contentStart = text.length - head[2].length;
        hide(off, off + contentStart);
        decorateInline(head[2], off + contentStart, out);
        continue;
      }

      // 水平线
      if (HR_RE.test(text)) { addLine('cm-hr', line); hide(off, off + text.length); continue; }

      // 引用
      const quote = text.match(QUOTE_RE);
      if (quote) {
        addLine('cm-quote-line', line);
        const contentStart = off + quote[1].length;
        hide(off, contentStart);
        decorateInline(quote[2], contentStart, out);
        continue;
      }

      // 列表 / 任务列表
      const list = text.match(LIST_RE);
      if (list) {
        addLine('cm-list-line', line);
        const contentOff = list[1].length + list[2].length + 1;
        hide(off + list[1].length, off + contentOff);
        const task = list[3].match(/^\[([ xX])\]\s+(.*)$/);
        if (task) {
          const boxLen = task[0].length - task[2].length;
          hide(off + contentOff, off + contentOff + boxLen);
          out.push(Decoration.widget({ widget: new CheckWidget(task[1].toLowerCase() === 'x'), side: -1 }).range(off + contentOff));
          decorateInline(task[2], off + contentOff + boxLen, out);
        } else {
          decorateInline(list[3], off + contentOff, out);
        }
        continue;
      }

      // 普通正文
      decorateInline(text, off, out);
    }

    return Decoration.set(out, true);
  }
}, { decorations: v => v.decorations });

// 只淡化语法标识符，不隐藏：源码仍完整可见、可编辑。
// 与 wysiwygPlugin 不同，这里用 mark 装饰叠加浅色，正文颜色保持不变。
function fadeInline(text, off, out, depth = 0) {
  if (depth > 3 || !text) return;
  const re = new RegExp(INLINE_RE.source, 'g');
  let m;
  const mark = (from, to) => { const d = markRange('cm-md-syntax', from, to); if (d) out.push(d); };
  while ((m = re.exec(text)) !== null) {
    const s = off + m.index;
    const e = s + m[0].length;
    if (m[1] !== undefined) {
      mark(s, s + m[1].length); mark(e - m[1].length, e);
    } else if (m[3] !== undefined || m[4] !== undefined) {
      mark(s, s + 2); mark(e - 2, e);
      const inner = m[3] !== undefined ? m[3] : m[4];
      fadeInline(inner, s + 2, out, depth + 1);
    } else if (m[5] !== undefined) {
      mark(s, s + 2); mark(e - 2, e);
      fadeInline(m[5], s + 2, out, depth + 1);
    } else if (m[6] !== undefined) {
      mark(s, s + 2); mark(e - 2, e);
    } else if (m[7] !== undefined || m[9] !== undefined) {
      const isImage = m[7] !== undefined;
      const label = isImage ? m[7] : m[9];
      const labelStart = s + (isImage ? 2 : 1);
      const labelEnd = labelStart + label.length;
      mark(s, labelStart);
      mark(labelEnd, e);
      fadeInline(label, labelStart, out, depth + 1);
    } else if (m[11] !== undefined || m[12] !== undefined || m[13] !== undefined) {
      mark(s, s + 1); mark(e - 1, e);
      const inner = m[12] !== undefined ? m[12] : m[13];
      if (inner) fadeInline(inner, s + 1, out, depth + 1);
    } else if (m[14] !== undefined && isLinkLike(m[14])) {
      mark(s, s + 1); mark(e - 1, e);
    }
  }
}

const syntaxFadePlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }

  build(view) {
    const out = [];
    const doc = view.state.doc;
    if (!doc.lines) return Decoration.set(out, true);
    const mark = (from, to) => { const d = markRange('cm-md-syntax', from, to); if (d) out.push(d); };
    const end = Math.max(0, doc.length - 1);

    for (const range of view.visibleRanges) {
      const first = doc.lineAt(Math.min(range.from, doc.length)).number;
      const last = doc.lineAt(Math.min(range.to, end)).number;
      for (let n = first; n <= last; n += 1) {
        const line = doc.line(n);
        const text = line.text;
        const off = line.from;
        if (!text) continue;

        const head = text.match(HEAD_RE);
        if (head) mark(off, off + head[1].length);
        const fence = text.match(FENCE_RE);
        if (fence) mark(off + fence[1].length, off + fence[1].length + fence[2].length);
        const quote = text.match(QUOTE_RE);
        if (quote) mark(off, off + quote[1].length);
        const list = text.match(LIST_RE);
        if (list) mark(off + list[1].length, off + list[1].length + list[2].length + 1);
        if (HR_RE.test(text)) mark(off, off + text.length);
        if (TABLE_ROW_RE.test(text) || TABLE_SEP_RE.test(text)) {
          for (let i = 0; i < text.length; i += 1) {
            if (text[i] === '|' || /[: -]/.test(text[i])) mark(off + i, off + i + 1);
          }
        }
        fadeInline(text, off, out);
      }
    }
    return Decoration.set(out, true);
  }
}, { decorations: v => v.decorations });

// 正文改用 UI 字体更清晰，但围栏代码块内部必须保持等宽。
// 用语法树识别 FencedCode / CodeBlock 节点，只给这些行加等宽 class。
const codeFontPlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(view) {
    const out = [];
    const doc = view.state.doc;
    const lineDeco = Decoration.line({ class: 'cm-code-mono' });
    syntaxTree(view.state).iterate({
      enter(node) {
        if (node.name !== 'FencedCode' && node.name !== 'CodeBlock') return;
        const first = doc.lineAt(node.from).number;
        const last = doc.lineAt(Math.min(node.to, doc.length)).number;
        for (let n = first; n <= last; n += 1) out.push(lineDeco.range(doc.line(n).from));
      }
    });
    return Decoration.set(out, true);
  }
}, { decorations: v => v.decorations });

const activeLineSoft = EditorView.theme({
  '&.cm-focused .cm-activeLine': { backgroundColor: 'var(--cm-active-bg, rgba(15,157,104,0.055))' },
});

const baseTheme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--editor-font, 15px)', color: 'var(--text, #1e293b)', backgroundColor: 'transparent' },
  '.cm-content': { caretColor: 'var(--accent, #0f9d68)', fontFamily: 'inherit', lineHeight: 'var(--editor-line, 2)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent, #0f9d68)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--accent-soft, rgba(15,157,104,0.18)) !important' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit', overflow: 'auto' },
  '.cm-placeholder': { color: 'var(--text-faint, #94a3b8)' },
  '.cm-gutters': { display: 'none' },
}, { dark: false });

const darkTheme = EditorView.theme({
  '&': { color: 'var(--text, #e2e8f0)' },
}, { dark: true });

window.CM6 = {
  EditorState,
  EditorView,
  StateEffect,
  StateField,
  Compartment,
  Decoration,
  ViewPlugin,
  WidgetType,
  keymap,
  syntaxHighlighting,
  HighlightStyle,
  indentOnInput,
  bracketMatching,
  foldGutter,
  foldKeymap,
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  markdown,
  markdownLanguage,
  tags: t,
  searchKeymap,
  highlightSelectionMatches,
  drawSelection,
  syntaxTree,
  insertNewlineContinueMarkup,
  highlightActiveLine,
  placeholder,
  // 纯源码编辑扩展集（经典分屏模式用）：只做语法高亮，不隐藏任何 Markdown 标记。
  sourceExtensions: (extra = []) => [
    history(),
    drawSelection(),
    highlightActiveLine(),
    activeLineSoft,
    bracketMatching(),
    indentOnInput(),
    // codeLanguages 必须是 LanguageDescription 实例；传普通对象会让
    // matchLanguageName 读取 desc.languageData.some 时抛错，导致含代码块的文档打不开。
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    syntaxHighlighting(typoraHighlight),
    syntaxFadePlugin,
    codeFontPlugin,
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    // 列表/引用续行：用最高优先级绑定 Enter/Backspace，确保不被 defaultKeymap 的
    // insertNewlineAndIndent 抢占（后者只换行、不续列表标记）。命令在非 Markdown
    // 上下文（代码块等）会自行返回 false，自动回落到下面的默认按键。
    Prec.highest(keymap.of([
      { key: 'Enter', run: insertNewlineContinueMarkup },
      { key: 'Backspace', run: deleteMarkupBackward },
    ])),
    keymap.of([
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      ...foldKeymap,
      indentWithTab,
    ]),
    baseTheme,
    darkTheme,
    ...extra,
  ],
  // 兼容旧引用：baseExtensions 现在等同于纯源码集。
  baseExtensions: (extra = []) => window.CM6.sourceExtensions(extra),
};
