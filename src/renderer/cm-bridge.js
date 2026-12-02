'use strict';
// CodeMirror 6 编辑层桥接：把 CM6 包装成"像 textarea"的代理对象，
// 让 app.js 里大量 editor.value / selectionStart / setRangeText 调用零改动。
// 真实 textarea 保留在 DOM 作为数据源兜底；CM6 是唯一可见的编辑界面。
(function (global) {
  const CM = global.CM6;
  if (!CM) {
    console.warn('[cm-bridge] CM6 未加载，回退到原生 textarea');
    global.CMEditor = { createBridge: (el) => el };
    return;
  }

  // 编辑区代码高亮：CM6 自带 Markdown + 多语言代码块解析，但打包时的 HighlightStyle
  // 只定义了 Markdown 结构（标题/链接/引用），代码 token 没有配色。这里补一套，
  // 颜色走 CSS 变量，亮/暗/绿柔三主题自动适配。
  // 关键：只给"代码块专属"token 上色。T.heading（标题文字）在 Markdown 正文里也出现，
  // 上色会把标题染红——移除，交回原有样式。
  // T.atom 更隐蔽：它是 T.keyword 的子 tag，而 markdown 把任务框 [x] 标成 atom。
  // 删掉规则后它会继承 keyword 的紫色，所以必须显式给一个弱化灰，让任务框回归语法符号色。
  const T = CM.tags;
  const codeHighlight = CM.syntaxHighlighting(CM.HighlightStyle.define([
    { tag: T.keyword, color: 'var(--code-keyword)' },
    { tag: T.atom, color: 'var(--md-syntax)' },
    { tag: [T.string, T.special(T.string)], color: 'var(--code-string)' },
    { tag: T.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
    { tag: [T.number, T.bool], color: 'var(--code-number)' },
    { tag: [T.definition(T.variableName), T.function(T.variableName), T.function(T.definition(T.variableName))], color: 'var(--code-function)' },
    { tag: [T.typeName, T.className, T.namespace], color: 'var(--code-type)' },
    { tag: [T.propertyName, T.attributeName, T.variableName], color: 'var(--code-property)' },
    { tag: T.tagName, color: 'var(--code-tag)' },
    { tag: T.invalid, color: '#dc2626' },
  ]));

  // 打字零摩擦：成对符号输入。
  // - 开括号/引号：输入后自动补闭合符，光标落中间；光标已在闭合符前再输闭合符 → 跳过。
  // - 选中文字包裹：反引号、`*`、`_`、`~` 等把选区包起来；连按两次 `*` 可得到粗体。
  // * / _ / ~ 不放进空选区自动补，否则会误伤列表 `- * `、标题和 `***` 分割线。
  const AUTO_PAIR = {
    '(': ')', '[': ']', '{': '}',
    '"': '"', "'": "'",
    '“': '”', '‘': '’', '「': '」', '『': '』', '《': '》', '〈': '〉',
    '`': '`',
  };
  const WRAP_PAIR = Object.assign({}, AUTO_PAIR, { '*': '*', '_': '_', '~': '~' });
  const AUTO_CLOSE = new Set(Object.values(AUTO_PAIR));
  const autoPair = CM.EditorView.inputHandler
    ? CM.EditorView.inputHandler.of((view, from, to, text) => {
        if (view.composing || text.length !== 1) return false;
        const st = view.state;
        if (st.selection.ranges.length !== 1) return false;
        const openClose = AUTO_PAIR[text];   // 开符号 → 对应闭合符（仅括号/引号/反引号）
        const wrapClose = WRAP_PAIR[text];   // 所有可包裹符号（含 * _ ~）

        // 输入闭合符时右侧已有同样的符号 → 跳过，避免重复
        if (from === to && AUTO_CLOSE.has(text) && st.sliceDoc(to, to + 1) === text) {
          view.dispatch({ selection: { anchor: to + 1 } });
          return true;
        }
        // 有选区 → 包裹，并把选区移到包裹内容上（连按两次 `*` 即由斜体变粗体）
        if (from < to && wrapClose) {
          const inner = st.sliceDoc(from, to);
          view.dispatch({
            changes: { from, to, insert: text + inner + wrapClose },
            selection: { anchor: from + text.length, head: from + text.length + inner.length },
            userEvent: 'input.pair',
          });
          return true;
        }
        // 空选区且是"明确成对"的符号 → 补闭合符，光标放中间
        if (from === to && openClose) {
          view.dispatch({
            changes: { from, to, insert: text + openClose },
            selection: { anchor: from + text.length },
            userEvent: 'input.pair',
          });
          return true;
        }
        return false;
      })
    : [];

  function createBridge(textarea, host) {
    let syncing = false;
    let lastDoc = textarea.value || '';

    let view; // 提前声明，updateListener 闭包引用
    const updateListener = CM.EditorView.updateListener.of((u) => {
      if (syncing) return;
      if (u.docChanged) {
        const doc = u.state.doc.toString();
        lastDoc = doc;
        textarea.value = doc;
        const sel = selRange(view);
        try { textarea.setSelectionRange(sel[0], sel[1]); } catch (_) {}
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (u.selectionSet) {
        const sel = selRange(view);
        try { textarea.setSelectionRange(sel[0], sel[1]); } catch (_) {}
        textarea.dispatchEvent(new Event('select', { bubbles: true }));
      }
      if (u.docChanged || u.selectionSet) {
        textarea.dispatchEvent(new Event('keyup', { bubbles: true }));
      }
    });

    view = new CM.EditorView({
      doc: lastDoc,
      parent: host,
      extensions: CM.baseExtensions([updateListener, codeHighlight, autoPair]),
    });

    // 把 CM6 内容区事件转发到 textarea，复用 app.js 已有监听（keydown/paste/composition 等）
    ['keydown', 'keyup', 'paste', 'compositionstart', 'compositionend', 'click', 'mouseup', 'select'].forEach((type) => {
      view.contentDOM.addEventListener(type, (e) => {
        if (syncing) return;
        const ev = new e.constructor(e.type, e);
        textarea.dispatchEvent(ev);
      });
    });
    // 在宿主捕获阶段拦下撤销/重做：CM6 自带 historyKeymap 和 app.js 自研历史栈
    // 都会处理 Ctrl+Z，两边同时执行会互相抵消（按了像没反应）。这里只把按键
    // 交给 textarea 上的 app.js 处理器，保证工具栏按钮、菜单、快捷键共用一套历史。
    host.addEventListener('keydown', (event) => {
      if (!view.dom.contains(event.target)) return;
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const altUndo = event.altKey && key === 'u'; // CM6 把 Alt+U 也映射成撤销
      if (!mod && !altUndo) return;
      if (mod && event.altKey) return;
      // Mod+U 在 CM6 里是 Emacs 重做，会和本应用的“下划线”冲突，一并拦下交给 textarea。
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = key === 'y' || (key === 'z' && event.shiftKey) || key === 'u';
      if (!isUndo && !isRedo && !altUndo) return;
      event.preventDefault();
      event.stopPropagation();
      if (altUndo) return; // 本应用不提供 Alt+U，吞掉即可
      textarea.dispatchEvent(new KeyboardEvent('keydown', {
        key: event.key, code: event.code,
        ctrlKey: event.ctrlKey, metaKey: event.metaKey,
        shiftKey: event.shiftKey, altKey: event.altKey,
        bubbles: true, cancelable: true,
      }));
    }, true);

    // 滚动事件转发（gutter / 预览同步 / 光标行）
    view.scrollDOM.addEventListener('scroll', () => {
      textarea.scrollTop = view.scrollDOM.scrollTop;
      textarea.dispatchEvent(new Event('scroll', { bubbles: true }));
    });

    function syncTextareaToCM() {
      if (syncing) return;
      const doc = textarea.value;
      if (view.state.doc.toString() === doc) return;
      lastDoc = doc;
      syncing = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } });
      syncing = false;
    }
    textarea.addEventListener('input', syncTextareaToCM);

    const bridge = new Proxy(textarea, {
      get(target, prop) {
        switch (prop) {
          case 'value': return view.state.doc.toString();
          case 'selectionStart': return selRange(view)[0];
          case 'selectionEnd': return selRange(view)[1];
          case 'scrollTop': return view.scrollDOM.scrollTop;
          case 'scrollLeft': return view.scrollDOM.scrollLeft;
          case 'clientHeight': return view.scrollDOM.clientHeight;
          case 'scrollHeight': return view.scrollDOM.scrollHeight;
          case 'setSelectionRange':
            return (start, end) => {
              const len = view.state.doc.length;
              const s = Math.max(0, Math.min(Number(start) || 0, len));
              const e = Math.max(s, Math.min(Number(end) || s, len));
              syncing = true;
              view.dispatch({ selection: { anchor: s, head: e } });
              syncing = false;
            };
          case 'setRangeText':
            return (replacement, start, end, mode) => {
              const len = view.state.doc.length;
              const s = start == null ? selRange(view)[0] : Math.max(0, Math.min(start, len));
              const e = end == null ? selRange(view)[1] : Math.max(s, Math.min(end, len));
              const ins = String(replacement);
              let selection;
              if (mode === 'select') selection = { anchor: s, head: s + ins.length };
              else if (mode === 'start') selection = { anchor: s };
              else if (mode === 'end') selection = { anchor: s + ins.length };
              view.dispatch({ changes: { from: s, to: e, insert: ins }, selection });
            };
          case 'focus':
            return () => { view.focus(); };
          case 'blur':
            return () => { view.contentDOM.blur(); };
          case 'dispatchEvent':
            return (evt) => {
              if (evt && evt.type === 'input') { syncTextareaToCM(); }
              return target.dispatchEvent(evt);
            };
          case 'addEventListener':
          case 'removeEventListener':
          case 'setAttribute':
          case 'getAttribute':
          case 'classList':
          case 'style':
            return target[prop] && typeof target[prop] === 'function' ? target[prop].bind(target) : target[prop];
          default: {
            const v = target[prop];
            return typeof v === 'function' ? v.bind(target) : v;
          }
        }
      },
      set(target, prop, value) {
        switch (prop) {
          case 'value': {
            const doc = String(value ?? '');
            if (view.state.doc.toString() === doc) return true;
            lastDoc = doc;
            syncing = true;
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } });
            syncing = false;
            target.value = doc;
            return true;
          }
          case 'scrollTop': view.scrollDOM.scrollTop = value; return true;
          case 'scrollLeft': view.scrollDOM.scrollLeft = value; return true;
          case 'selectionStart':
          case 'selectionEnd': {
            const sel = selRange(view);
            const start = prop === 'selectionStart' ? Number(value) : sel[0];
            const end = prop === 'selectionEnd' ? Number(value) : sel[1];
            syncing = true;
            view.dispatch({ selection: { anchor: start, head: Math.max(start, end) } });
            syncing = false;
            return true;
          }
          default: target[prop] = value; return true;
        }
      },
    });

    function applyTheme() {
      view.dom.classList.toggle('cm-dark', document.body.classList.contains('theme-dark'));
    }
    applyTheme();
    new MutationObserver(applyTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    view.__textarea = textarea;
    bridge.__cmView = view;
    global.__cmView = view;
    return bridge;
  }

  function selRange(view) {
    let min = Infinity, max = 0;
    for (const r of view.state.selection.ranges) {
      min = Math.min(min, r.from);
      max = Math.max(max, r.to);
    }
    return min === Infinity ? [0, 0] : [min, max];
  }

  global.CMEditor = { createBridge };
})(window);
