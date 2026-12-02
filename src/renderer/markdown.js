'use strict';

(function (global) {
  let codeGroupCounter = 0;
  let taskLineCounter = 0;
  let resourceResolver = null;

  // Shiki token 缓存：长文档每次输入都会全量重渲染，相同代码块重复高亮是主要开销。
  // key 为 lang + 源码，命中直接复用 token；上限 400 段，超出淘汰最早条目。
  const SHIKI_CACHE_LIMIT = 400;
  const shikiCache = new Map();
  function cachedShikiTokens(code, lang) {
    if (!window.ShikiBundle || !window.ShikiBundle.isReady || !window.ShikiBundle.isReady()) return null;
    const key = String(lang || 'text') + '\u0000' + code;
    if (shikiCache.has(key)) return shikiCache.get(key);
    const tokens = window.ShikiBundle.tokenize(code, lang);
    if (tokens) {
      if (shikiCache.size >= SHIKI_CACHE_LIMIT) shikiCache.delete(shikiCache.keys().next().value);
      shikiCache.set(key, tokens);
    }
    return tokens;
  }
  // [[toc]] 收录的标题层级，默认与 VitePress outline [2,3] 一致；可由配置或 frontmatter 覆盖。
  let tocLevels = [2, 3];
  const taskLineMap = [];

  // 与用户站点 .vitepress/config.mts 的 container labels 对齐：
  // 站点只中文化了 tip/info/warning/danger/details，其余保持 VitePress 默认英文标签。
  const CONTAINER_LABELS = {
    tip: '提示',
    info: '信息',
    warning: '注意',
    danger: '警告',
    details: '详情',
    note: 'NOTE',
    important: 'IMPORTANT',
    caution: 'CAUTION'
  };

  // 用户站点 markdown.lineNumbers = true，本地预览默认也显示行号。
  const DEFAULT_LINE_NUMBERS = true;

  // KaTeX 体积较大且只有公式文档才需要：首次遇到公式时再按需加载，
  // 加载完成后通知渲染层重绘，普通文档不再为公式引擎付出解析时间。
  let katexLoading = false;
  let katexCallbacks = [];
  function katexAvailable() {
    return !!(global.katex && typeof global.katex.renderToString === 'function');
  }
  function onKatexReady(callback) {
    if (typeof callback !== 'function') return;
    if (katexAvailable()) callback();
    else katexCallbacks.push(callback);
  }
  function ensureKatex() {
    if (katexAvailable() || katexLoading) return;
    katexLoading = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'assets/katex/katex.min.css';
    document.head.appendChild(link);
    const script = document.createElement('script');
    script.src = 'assets/katex/katex.min.js';
    script.onload = () => {
      katexLoading = false;
      const callbacks = katexCallbacks;
      katexCallbacks = [];
      callbacks.forEach((fn) => { try { fn(); } catch (_err) { /* 单个回调失败不影响其他 */ } });
    };
    script.onerror = () => {
      katexLoading = false;
      katexCallbacks = [];
    };
    document.head.appendChild(script);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // KaTeX 公式渲染：本地脚本，离线可用；失败时降级为原样代码展示
  function renderMath(tex, display) {
    ensureKatex();
    const katex = global.katex;
    if (!katex || typeof katex.renderToString !== 'function') {
      return `<code class="math-fallback">${escapeHtml(tex)}</code>`;
    }
    try {
      return katex.renderToString(String(tex || ''), {
        displayMode: !!display,
        throwOnError: false,
        strict: false,
        trust: false,
        output: 'html'
      });
    } catch (_) {
      return `<code class="math-fallback">${escapeHtml(tex)}</code>`;
    }
  }

  // 轻量语法高亮：纯离线、无第三方依赖，按行扫描并保留 VitePress 行高亮结构
  function createHighlighter(lang) {
    const L = String(lang || '').toLowerCase();
    const isJs = /^(js|javascript|jsx|ts|typescript|tsx)$/.test(L) || L === 'vue' || L === '';
    const isPy = /^(py|python)$/.test(L);
    const isShell = /^(sh|bash|shell|zsh|console|powershell|ps1)$/.test(L);
    const isCss = /^(css|scss|sass|less|styl|stylus)$/.test(L);
    const isHtml = /^(html|htm|xml|svg)$/.test(L) || L === 'vue' || L === 'jsx' || L === 'tsx';
    const isJson = L === 'json';
    const isYaml = /^(yaml|yml)$/.test(L);
    const isSql = L === 'sql';
    const isGo = L === 'go';
    const isRust = /^(rust|rs)$/.test(L);
    const isJava = L === 'java';
    const cStyle = isJs || isGo || isRust || isJava || isCss;

    const keywords = new Set();
    const addKeywords = (words) => words.trim().split(/\s+/).forEach((word) => keywords.add(word));
    if (isJs) addKeywords('const let var function return if else for while do break continue class new import export from default async await try catch finally throw typeof instanceof void delete in of this super extends static get set yield switch case debugger interface type enum implements public private protected readonly as any string number boolean namespace declare keyof infer');
    if (isPy) addKeywords('def class return if elif else for while import from as try except finally with lambda pass break continue in not and or is self yield async await raise global nonlocal assert del');
    if (isShell) addKeywords('if then else elif fi for while do done case esac function in echo cd export source let local return exit set unset alias');
    if (isGo) addKeywords('package import func var const type struct interface map chan go defer if else return for range switch case default break continue');
    if (isRust) addKeywords('fn let mut const static struct enum impl trait match if else for while loop return use pub mod crate self super async await move ref');
    if (isJava) addKeywords('package import public private protected class interface extends implements new return if else for while do switch case default break continue static final void int long double float boolean char String this super try catch finally throw throws');
    if (isSql) addKeywords('SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE DROP ALTER INDEX JOIN LEFT RIGHT INNER OUTER ON AS GROUP BY ORDER HAVING LIMIT OFFSET DISTINCT AND OR NOT');
    addKeywords('true false null undefined True False None NULL nil');

    let inBlockComment = false;

    function span(type, text) {
      return `<span class="tok-${type}">${escapeHtml(text)}</span>`;
    }

    function highlightLine(text) {
      const src = String(text ?? '');
      let out = '';
      let i = 0;
      while (i < src.length) {
        const rest = src.slice(i);
        if (inBlockComment) {
          const end = rest.indexOf('*/');
          if (end === -1) { out += span('comment', rest); i = src.length; }
          else { out += span('comment', rest.slice(0, end + 2)); i += end + 2; inBlockComment = false; }
          continue;
        }
        const ws = rest.match(/^\s+/);
        if (ws) { out += escapeHtml(ws[0]); i += ws[0].length; continue; }
        if (cStyle && rest.startsWith('/*')) { inBlockComment = true; out += span('comment', '/*'); i += 2; continue; }
        if ((isJs || isGo || isRust || isJava || isCss) && rest.startsWith('//')) { out += span('comment', rest); break; }
        if ((isPy || isShell || isYaml) && rest.startsWith('#')) { out += span('comment', rest); break; }
        if (isSql && /^--/.test(rest)) { out += span('comment', rest); break; }
        const strMatch = rest.match(/^"(?:\\.|[^"\\])*"?|^'(?:\\.|[^'\\])*'?|^`(?:\\.|[^`\\])*`?/);
        if (strMatch) {
          const value = strMatch[0];
          out += span(isJson && /^"[^"]*"\s*:/.test(rest) ? 'attr' : 'string', value);
          i += value.length; continue;
        }
        const numMatch = rest.match(/^(?:0[xX][0-9a-fA-F]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
        if (numMatch) { out += span('number', numMatch[0]); i += numMatch[0].length; continue; }
        if (isHtml) {
          const tagMatch = rest.match(/^<\/?[A-Za-z][\w:-]*/);
          if (tagMatch) { out += span('tag', tagMatch[0]); i += tagMatch[0].length; continue; }
        }
        if (isCss) {
          const propMatch = rest.match(/^[a-zA-Z-]+(?=\s*:)/);
          if (propMatch) { out += span('attr', propMatch[0]); i += propMatch[0].length; continue; }
          const selMatch = rest.match(/^[.#][A-Za-z_][\w-]*/);
          if (selMatch) { out += span('selector', selMatch[0]); i += selMatch[0].length; continue; }
        }
        if (isYaml) {
          const keyMatch = rest.match(/^[A-Za-z_][\w.-]*(?=\s*:)/);
          if (keyMatch) { out += span('attr', keyMatch[0]); i += keyMatch[0].length; continue; }
        }
        if (isShell) {
          const varMatch = rest.match(/^\$\{?[\w]+\}?/);
          if (varMatch) { out += span('variable', varMatch[0]); i += varMatch[0].length; continue; }
        }
        const identMatch = rest.match(/^[A-Za-z_$][\w$]*/);
        if (identMatch) {
          const value = identMatch[0];
          const key = isSql ? value.toUpperCase() : value;
          let type = '';
          if (keywords.has(key)) type = 'keyword';
          else if (/^\s*\(/.test(src.slice(i + value.length))) type = 'func';
          else if (/^(true|false|null|undefined|True|False|None|NULL|nil)$/.test(value)) type = 'literal';
          out += type ? span(type, value) : escapeHtml(value);
          i += value.length; continue;
        }
        out += escapeHtml(src[i]); i += 1;
      }
      return out;
    }
    return { line: highlightLine };
  }

  function safeUrl(raw) {
    const url = String(raw || '').trim();
    if (/^(javascript|vbscript|file|data:text\/html):/i.test(url)) return '#';
    return url;
  }

  function setResourceResolver(fn) {
    resourceResolver = typeof fn === 'function' ? fn : null;
  }

  // 图片专用：先按当前文档目录解析相对路径，再安全校验；允许本地 file:// 图片
  function safeImageUrl(raw) {
    const original = String(raw || '').trim();
    const resolved = resourceResolver ? resourceResolver(original) : original;
    if (/^file:\/\//i.test(resolved)) return resolved;
    return safeUrl(resolved);
  }

  function stripInline(text) {
    return String(text ?? '')
      // 新版：内联 HTML 标签（span/mark/u/div 等）整体剥离
      .replace(/<\/?[a-z][^>]*>/gi, '')
      // 兼容旧版自研扩展语法
      .replace(/\{color:[^}]+\}/g, '')
      .replace(/\{bg:[^}]+\}/g, '')
      .replace(/\{grad:[^}]+\}/g, '')
      .replace(/\{align:[^}]+\}/g, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/==#[0-9a-fA-F]{3,8}\|([^=]+)==/g, '$1')
      .replace(/==([^=]+)==/g, '$1')
      .replace(/\+\+([^+]+)\+\+/g, '$1')
      .replace(/\{#[^\s}]+\}\s*$/g, '')
      .replace(/[*_~`]/g, '')
      .trim();
  }

  // VitePress / GitHub 支持的 Emoji 缩写子集（预览与发布保持一致）
  const EMOJI = {
    smile: '😄', smiley: '😃', grinning: '😀', joy: '😂', laughing: '😆', wink: '😉',
    blush: '😊', heart_eyes: '😍', thinking: '🤔', sleeping: '😴', cry: '😢', sob: '😭',
    angry: '😠', rage: '😡', cool: '😎', relieved: '😌', pray: '🙏', clap: '👏',
    thumbsup: '👍', '+1': '👍', thumbsdown: '👎', '-1': '👎', ok_hand: '👌', wave: '👋',
    heart: '❤️', blue_heart: '💙', green_heart: '💚', sparkling_heart: '💖', fire: '🔥',
    star: '⭐', sparkles: '✨', tada: '🎉', confetti_ball: '🎊', rocket: '🚀', bulb: '💡',
    warning: '⚠️', heavy_check_mark: '✔️', white_check_mark: '✅', x: '❌',
    heavy_multiplication_x: '✖️', question: '❓', exclamation: '❗', info: 'ℹ️',
    book: '📖', memo: '📝', pushpin: '📌', link: '🔗', lock: '🔒', key: '🔑',
    computer: '💻', iphone: '📱', email: '📧', package: '📦', hammer: '🔨', wrench: '🔧',
    bug: '🐛', warning_sign: '🚧', construction: '🚧', checkered_flag: '🏁',
    green_circle: '🟢', yellow_circle: '🟡', red_circle: '🔴', arrow_right: '➡️',
    arrow_left: '⬅️', arrow_up: '⬆️', arrow_down: '⬇️', 100: '💯', shipit: '🚢',
    thinking_face: '🤔', smirk: '😏', neutral_face: '😐', expressionless: '😑',
    rolled_back_eyes: '🙄', dizzy_face: '😵', sleeping_face: '😪', drooling_face: '🤤',
    face_with_tears_of_joy: '😂', smiling_face_with_sunglasses: '😎',
    hugging_face: '🤗', smiling_face_with_hearts: '🥰', kissing_heart: '😘',
    raised_hands: '🙌', waving_hand: '👋', ok_woman: '🙆', autos: '🙇',
    muscular_arm: '💪', teamwork: '🤝', fist_right: '✊', violet_heart: '💜',
    orange_heart: '🧡', yellow_heart: '💛', broken_heart: '💔', heartpulse: '💗',
    gift: '🎁', balloon: '🎈', party_popper: '🎊', confetti: '🎊',
    check_mark: '✔️', heavy_check: '✔️', x_mark: '❌', warning_symbol: '⚠️',
    no_entry: '⛔', radio_button: '🔘', small_blue_diamond: '🔹',
    mag: '🔍', mag_right: '🔎', bulb_on: '💡', electric_plug: '🔌',
    battery: '🔋', computer_disk: '💽', desktop: '🖥️', keyboard: '⌨️',
    chart: '📈', chart_with_downwards_trend: '📉', bar_chart: '📊',
    calendar: '📅', clock: '⏰', hourglass: '⌛', stopwatch: '⏱️',
    file: '📄', page_facing_up: '📄', ledger: '📒', notebook: '📓',
    books: '📚', book_open: '📖', pencil: '✏️', black_nib: '✒️',
    computer_mouse: '🖱️', joystick: '🕹️', video_game: '🎮',
    earth_americas: '🌎', earth_asia: '🌏', globe_with_meridians: '🌐',
    sunrise: '🌅', sunset: '🌇', night_with_stars: '🌃',
    rainbow: '🌈', sun_with_face: '🌞', crescent_moon: '🌙',
    zebra: '🦓', fox: '🦊', panda: '🐼', lion: '🦁', tiger: '🐯',
    whale: '🐳', dolphin: '🐬', octopus: '🐙', butterfly: '🦋',
    rose: '🌹', sunflower: '🌻', cherry_blossom: '🌸', four_leaf_clover: '🍀',
    coffee: '☕', tea: '🍵', beer: '🍺', pizza: '🍕', cake: '🍰',
    airplane: '✈️', car: '🚗', train: '🚆', bicycle: '🚲', rocket_ship: '🚀'
  };

  // 提取标题中的自定义锚点 {#id}，返回 { text, id }
  function splitHeadingId(raw) {
    const match = String(raw || '').match(/\{#([^\s}]+)\}\s*$/);
    if (!match) return { text: String(raw || ''), id: '' };
    return { text: String(raw).slice(0, match.index), id: match[1] };
  }

  // 方案2：编辑器直接写入内联 HTML。预览时只放行一个安全白名单内的行内标签，
  // 并剔除事件属性与 javascript: 协议，避免本地文档通过 innerHTML 注入脚本。
  const INLINE_HTML_TAG = /<\/?(span|mark|u|div|br|strong|em|b|i|sub|sup|small)\b[^>]*>/gi;

  function sanitizeInlineTag(tag) {
    return String(tag)
      .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/expression\s*\(/gi, '');
  }

  function slugify(text) {
    return stripInline(text)
      .toLowerCase()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section';
  }

  function extractFrontmatter(lines) {
    if (!lines.length || lines[0].trim() !== '---') return lines;
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') return lines.slice(i + 1);
    }
    return lines;
  }

  function collectHeadings(lines) {
    const headings = [];
    let inFence = false;
    lines.forEach((line, index) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return;
      }
      if (inFence) return;
      const match = line.match(/^(#{1,6})\s+(.*)$/);
      if (match) {
        const parts = splitHeadingId(match[2]);
        const text = stripInline(parts.text);
        headings.push({ level: match[1].length, text, id: parts.id || slugify(text), line: index });
      }
    });
    return headings;
  }

  function splitTableRow(line) {
    return String(line)
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  }

  function tableAlignment(line) {
    if (!line || !line.includes('|')) return null;
    const cells = splitTableRow(line);
    if (!cells.length) return null;
    return cells.map((cell) => {
      if (!/^:?-{3,}:?$/.test(cell)) return null;
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      if (left && right) return 'center';
      if (right) return 'right';
      if (left) return 'left';
      return '';
    });
  }

  // VitePress 默认 @mdit-vue/plugin-toc：nav.table-of-contents > ul > li > a
  // 默认只取 h2/h3，shouldAllowNested = false（扁平列表），且不生成「目录」标题。
  // 层级可由 frontmatter outline: [2,4] / outline: deep 或全局配置覆盖。
  function normalizeOutline(value) {
    if (Array.isArray(value)) {
      if (!value.length) return [7, 0]; // outline: false → 不收录任何层级
      const min = Math.max(1, Number(value[0]) || 2);
      const max = Math.max(min, Number(value[1]) || min);
      return [min, max];
    }
    if (typeof value === 'number') return [Math.max(1, value), Math.max(1, value)];
    if (/^(deep|all)$/i.test(String(value || ''))) return [2, 6];
    return tocLevels;
  }

  function frontmatterOutline(lines) {
    if (!lines.length || lines[0].trim() !== '---') return null;
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') {
        const match = lines.slice(1, i).join('\n').match(/^outline\s*:\s*(.+)$/im);
        if (!match) return null;
        const raw = match[1].trim();
        if (/^false$/i.test(raw)) return [];
        const range = raw.match(/^\[\s*(\d+)\s*,\s*(\d+)\s*\]$/);
        if (range) return [Number(range[1]), Number(range[2])];
        if (/^\d+$/.test(raw)) return [Number(raw), Number(raw)];
        if (/^(deep|all)$/i.test(raw)) return [2, 6];
        return null;
      }
    }
    return null;
  }

  function renderToc(headings, levels) {
    const [min, max] = normalizeOutline(levels);
    const items = headings.filter((heading) => heading.level >= min && heading.level <= max);
    const links = items
      .map((heading) => `<li><a href="#${escapeHtml(heading.id)}">${escapeHtml(heading.text)}</a></li>`)
      .join('');
    return `<nav class="vp-toc table-of-contents"><ul>${links}</ul></nav>`;
  }

  function inline(raw) {
    const codeTokens = [];
    const htmlTokens = [];
    const mathTokens = [];
    let s = String(raw ?? '');

    // 先把白名单内联 HTML 标签抽成占位符，避免被下面的 escapeHtml 转义；
    // 代码块（反引号）里的同名标签不应被渲染，因此先保护行内代码。
    s = s.replace(/`([^`\n]+)`/g, (_match, code) => {
      const token = `\u0003${codeTokens.length}\u0003`;
      codeTokens.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
      return token;
    });
    // 行内公式 $...$：在转义/标签处理前抽成占位符，避免 LaTeX 里的 \ < & 被破坏
    s = s.replace(/\$([^$\n]+)\$/g, (_match, tex) => {
      const token = `\u0005${mathTokens.length}\u0005`;
      mathTokens.push(renderMath(tex, false));
      return token;
    });
    s = s.replace(INLINE_HTML_TAG, (tag) => {
      const token = `\u0004${htmlTokens.length}\u0004`;
      htmlTokens.push(sanitizeInlineTag(tag));
      return token;
    });

    s = escapeHtml(s);

    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
      (_match, alt, url) => `<img src="${safeImageUrl(url)}" alt="${alt || ''}">`);
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
      (_match, text, url) => {
        const href = safeUrl(url);
        const external = /^(https?:)?\/\//i.test(url) || /^mailto:/i.test(url);
        const attrs = external
          ? ' class="external-link" target="_blank" rel="noreferrer"'
          : ` href="${href}"`;
        return external
          ? `<a href="${href}"${attrs}>${text}</a>`
          : `<a${attrs}>${text}</a>`;
      });

    // Emoji 缩写：:smile: → 😄（VitePress 默认支持）
    s = s.replace(/:([a-z0-9_+-]+):/gi, (match, name) => EMOJI[name.toLowerCase()] || match);

    // 背景高亮：==文字== 默认黄色；==#hex|文字== / {bg:#hex|文字} 自定义色
    s = s.replace(/==(#[0-9a-fA-F]{3,8})\|([^=\n]+)==/g, '<mark style="background:$1">$2</mark>');
    s = s.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
    s = s.replace(/\{bg:(#[0-9a-fA-F]{3,8})\|([^}\n]+)\}/g, '<mark style="background:$1">$2</mark>');
    s = s.replace(/\+\+([^+]+)\+\+/g, '<u>$1</u>');
    // 渐变文字色：{grad:#hex1,#hex2|文字}
    s = s.replace(/\{grad:(#[0-9a-fA-F]{3,8},#[0-9a-fA-F]{3,8})\|([^}\n]+)\}/g,
      (_m, pair, text) => `<span class="md-gradient-text" style="background-image:linear-gradient(135deg,${pair});color:transparent">${text}</span>`);
    s = s.replace(/\{color:(#[0-9a-fA-F]{3,8})\|([^}\n]+)\}/g, '<span style="color:$1">$2</span>');
    s = s.replace(/\{align:(left|center|right|justify)\|([^}\n]+)\}/g, '<div style="text-align:$1">$2</div>');

    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    // 上标 ^文字^ / 下标 ~文字~：注意删除线已先处理，这里匹配单个波浪号包裹
    s = s.replace(/\^([^\^\n]+)\^/g, '<sup>$1</sup>');
    s = s.replace(/(^|[^~])~([^~\n]+)~(?!~)/g, '$1<sub>$2</sub>');

    codeTokens.forEach((html, index) => {
      s = s.split(`\u0003${index}\u0003`).join(html);
    });
    htmlTokens.forEach((html, index) => {
      s = s.split(`\u0004${index}\u0004`).join(html);
    });
    mathTokens.forEach((html, index) => {
      s = s.split(`\u0005${index}\u0005`).join(html);
    });
    return s;
  }

  function parseCodeInfo(info) {
    let rest = String(info || '').trim();
    const languageMatch = rest.match(/^([\w+#.-]*)/);
    const lang = languageMatch ? languageMatch[1] : '';
    rest = languageMatch ? rest.slice(lang.length) : rest;

    let highlight = '';
    rest = rest.replace(/\{([^}]*)\}/, (_match, spec) => {
      highlight = spec.trim();
      return ' ';
    });

    let title = '';
    const titleMatch = rest.match(/title="([^"]+)"/) || rest.match(/\[([^\]]+)\]/);
    if (titleMatch) title = titleMatch[1];

    // VitePress 行号：站点默认开启，可用 :no-line-numbers 关闭，:line-numbers=5 指定起始行。
    let lineNumbers = DEFAULT_LINE_NUMBERS;
    let startLine = 1;
    if (/:no-line-numbers\b/.test(rest)) lineNumbers = false;
    const lineMatch = rest.match(/:line-numbers(?:=(\d+))?/);
    if (lineMatch) {
      lineNumbers = true;
      startLine = lineMatch[1] ? Number(lineMatch[1]) : 1;
    }

    const active = /(?:^|\s)active(?:\s|$)/.test(rest);
    return { lang, highlight, title, lineNumbers, startLine, active };
  }

  function highlightedLines(spec, total) {
    const result = new Set();
    if (!spec) return result;
    spec.split(',').forEach((part) => {
      const value = part.trim();
      if (!value) return;
      if (/^\d+$/.test(value)) {
        const line = Number(value);
        if (line >= 1 && line <= total) result.add(line);
      } else {
        const range = value.match(/^(\d+)-(\d+)$/);
        if (range) {
          const start = Number(range[1]);
          const end = Number(range[2]);
          for (let line = start; line <= Math.min(end, total); line += 1) result.add(line);
        }
      }
    });
    return result;
  }

  // VitePress Shiki transformers: // [!code highlight] / focus / ++ / -- / error / warning
  function readCodeMarker(rawLine) {
    const text = String(rawLine ?? '');
    const match = text.match(/\s*(?:\/\/|#|<!--)\s*\[!code\s+(highlight|focus|focus:\d+|\+\+|--|error|warning)\]\s*(?:-->)?\s*$/i);
    if (!match) return { text, tag: '', cls: '', focusCount: 0 };
    const tag = match[1].toLowerCase();
    const clean = text.slice(0, match.index).replace(/\s+$/, '');
    if (tag === 'highlight') return { text: clean, tag, cls: 'highlighted', focusCount: 0 };
    if (tag === 'focus') return { text: clean, tag, cls: 'has-focus', focusCount: 1 };
    if (/^focus:\d+$/.test(tag)) return { text: clean, tag, cls: 'has-focus', focusCount: Number(tag.slice(6)) };
    if (tag === '++') return { text: clean, tag, cls: 'diff add', focusCount: 0 };
    if (tag === '--') return { text: clean, tag, cls: 'diff remove', focusCount: 0 };
    if (tag === 'error') return { text: clean, tag, cls: 'highlighted error', focusCount: 0 };
    return { text: clean, tag, cls: 'highlighted warning', focusCount: 0 };
  }

  // Shiki token 行 → HTML；双主题颜色以 CSS 变量写在 style 上，由 styles.css 按亮/暗主题切换。
  function shikiTokenHtml(tokens) {
    if (!tokens || !tokens.length) return ' ';
    const html = tokens
      .map((token) => {
        const text = escapeHtml(token.content);
        return token.style ? `<span class="shiki-tok" style="${token.style}">${text}</span>` : text;
      })
      .join('');
    return html || ' ';
  }

  function buildCodeHtml(lang, info, codeLines) {
    const highlight = info.highlight || '';
    const title = info.title || '';
    const lineNumbers = info.lineNumbers !== false;
    const startLine = Number(info.startLine) || 1;
    const activeLines = highlightedLines(highlight, codeLines.length);
    const markers = codeLines.map((rawLine) => readCodeMarker(rawLine));

    // Shiki 就绪时整段高亮一次（保留 VitePress 行结构与行标记）；
    // 未就绪 / 语言未覆盖 / 初始化失败时降级到内置正则，保证离线始终可用。
    let shikiLines = null;
    if (window.ShikiBundle && window.ShikiBundle.isReady && window.ShikiBundle.isReady()) {
      shikiLines = cachedShikiTokens(markers.map((m) => m.text).join('\n'), lang);
    }
    const fallback = shikiLines ? null : createHighlighter(lang);

    let focusUntil = -1;
    let hasFocus = false;

    const body = markers
      .map((marker, index) => {
        if (marker.focusCount) focusUntil = Math.max(focusUntil, index + marker.focusCount - 1);
        const focused = index <= focusUntil;
        if (focused) hasFocus = true;
        const classes = ['vp-line'];
        if (marker.cls) marker.cls.split(' ').forEach((name) => classes.push(name));
        if (activeLines.has(index + 1) && !classes.includes('highlighted')) classes.push('highlighted');
        if (focused && !classes.includes('has-focus')) classes.push('has-focus');
        const lineHtml = shikiLines
          ? shikiTokenHtml(shikiLines[index])
          : (fallback.line(marker.text) || ' ');
        return `<span class="${classes.join(' ')}">${lineHtml}</span>`;
      })
      .join('');

    const langName = String(lang || 'txt');
    const langClass = `language-${langName.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const classes = [langClass, 'vp-code-block'];
    if (lineNumbers) classes.push('line-numbers-mode');
    if (hasFocus) classes.push('has-focused-lines');
    if (info.active) classes.push('active');

    const lineNumbersHtml = lineNumbers
      ? `<div class="line-numbers-wrapper" aria-hidden="true">${codeLines
          .map((_line, index) => `<span class="line-number">${startLine + index}</span>`)
          .join('')}</div>`
      : '';
    const head = title ? `<div class="vp-code-title">${escapeHtml(title)}</div>` : '';
    return `${head}<div class="${classes.join(' ')}"><button type="button" class="copy" title="复制代码" aria-label="复制代码"></button><span class="lang">${escapeHtml(langName)}</span><pre class="vp-code"><code>${body}</code></pre>${lineNumbersHtml}</div>`;
  }

  function renderCodeGroup(innerLines) {
    const blocks = [];
    let index = 0;
    while (index < innerLines.length) {
      const fence = innerLines[index].match(/^```(.*)$/);
      if (fence) {
        const info = parseCodeInfo(fence[1]);
        const codeLines = [];
        index += 1;
        while (index < innerLines.length && !/^```\s*$/.test(innerLines[index])) {
          codeLines.push(innerLines[index]);
          index += 1;
        }
        const title = info.title || `代码 ${blocks.length + 1}`;
        info.active = blocks.length === 0;
        // VitePress code-group 用 [title] 作标签页名，代码块内不再重复显示标题。
        info.title = '';
        blocks.push({ title, html: buildCodeHtml(info.lang, info, codeLines) });
      }
      index += 1;
    }

    const groupId = `code-group-${codeGroupCounter += 1}`;
    const tabs = blocks.map((block, tabIndex) =>
      `<button type="button" class="vp-code-tab${tabIndex === 0 ? ' active' : ''}" data-group="${groupId}" data-index="${tabIndex}">${escapeHtml(block.title)}</button>`
    ).join('');
    const panels = blocks.map((block, panelIndex) =>
      `<div class="vp-code-panel${panelIndex === 0 ? ' active' : ''}" data-group="${groupId}" data-index="${panelIndex}">${block.html}</div>`
    ).join('');

    return `<div class="vp-code-group" data-group="${groupId}"><div class="tabs vp-code-tabs">${tabs}</div><div class="vp-code-panels">${panels}</div></div>`;
  }

  // GitHub Alert 直接复用自定义容器：标题取 [!TYPE] 后的自定义文字，否则取容器 labels。
  // 与 VitePress githubAlertsPlugin 一致，支持 [!DANGER] 扩展。
  function renderGithubAlert(kind, customTitle, innerLines) {
    const type = String(kind || '').toLowerCase();
    const label = String(customTitle || '').trim() || CONTAINER_LABELS[type] || String(kind || '');
    return renderAdmonition(type, label, innerLines);
  }

  // 解析 ::: tip 标题 {open .class #id} 这类围栏属性
  function parseContainerInfo(rawInfo) {
    let title = String(rawInfo || '').trim();
    let open = false;
    let noTitle = false;
    const classes = [];
    const attrs = [];
    title = title.replace(/\s*\{([^}]*)\}\s*$/, (_match, spec) => {
      String(spec).trim().split(/\s+/).filter(Boolean).forEach((token) => {
        if (token === 'open') open = true;
        else if (token === 'no-title') noTitle = true;
        else if (token.startsWith('.')) classes.push(token.slice(1));
        else if (token.startsWith('#')) attrs.push(`id="${escapeHtml(token.slice(1))}"`);
        else if (/^[A-Za-z-][\w-]*=/.test(token)) {
          const pair = token.match(/^([A-Za-z-][\w-]*)=(.*)$/);
          if (pair) attrs.push(`${pair[1]}="${escapeHtml(pair[2])}"`);
        }
      });
      return '';
    }).trim();
    return { title, open, noTitle, classes, attrs: attrs.join(' ') };
  }

  function renderAdmonition(type, title, innerLines, options = {}) {
    if (type === 'code-group') return renderCodeGroup(innerLines);
    // VitePress raw 容器：包裹 <div class="vp-raw">，内部 Markdown 仍然解析。
    if (type === 'raw') return `<div class="vp-raw">${render(innerLines.join('\n'), false)}</div>`;

    const content = render(innerLines.join('\n'), false);
    const label = title || CONTAINER_LABELS[type] || type;
    const rootClasses = ['vp-admonition', 'custom-block', escapeHtml(type)];
    if (Array.isArray(options.classes)) options.classes.forEach((name) => rootClasses.push(escapeHtml(name)));
    const extraAttrs = options.attrs ? ` ${options.attrs}` : '';

    if (type === 'details') {
      const openAttr = options.open ? ' open' : '';
      return `<details class="vp-details ${rootClasses.join(' ')}"${openAttr}${extraAttrs}><summary>${inline(label)}</summary><div class="vp-details-content">${content}</div></details>`;
    }

    // VitePress 标题是 <p class="custom-block-title">；图标由 CSS mask ::before 提供，不用 emoji 徽章。
    const titleHtml = options.noTitle
      ? ''
      : `<p class="vp-admonition-title custom-block-title">${inline(label)}</p>`;
    return `<div class="${rootClasses.join(' ')}"${extraAttrs}>${titleHtml}<div class="vp-admonition-content">${content}</div></div>`;
  }

  function render(source, isRoot = true) {
    const normalized = String(source ?? '').replace(/\r\n?/g, '\n');
    let lines = normalized.split('\n');
    let frontmatterOffset = 0;
    const outlineLevels = frontmatterOutline(lines);
    if (isRoot && extractFrontmatter(lines) !== lines) {
      // extractFrontmatter 移除的行数 = 原始行数 - 移除后行数
      frontmatterOffset = lines.length - extractFrontmatter(lines).length;
    }
    if (isRoot) {
      taskLineMap.length = 0;
      taskLineCounter = 0;
      lines = extractFrontmatter(lines);
    }
    const headings = collectHeadings(lines);

    const out = [];
    let paragraph = [];

    const flushParagraph = () => {
      if (!paragraph.length) return;
      out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`);
      paragraph = [];
    };

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];

      if (!line.trim()) {
        flushParagraph();
        continue;
      }

      if (/^\s*\[\[toc\]\]\s*$/i.test(line)) {
        flushParagraph();
        out.push(renderToc(headings, outlineLevels || undefined));
        continue;
      }

      if (/^:::\s*$/.test(line)) {
        flushParagraph();
        continue;
      }

      // 容器围栏：支持 ::: / :::: 嵌套，闭合围栏长度必须 >= 开启围栏。
      const containerMatch = line.match(/^(:{3,})\s*([\w-]*)\s*(.*)$/);
      if (containerMatch) {
        flushParagraph();
        const fenceLength = containerMatch[1].length;
        const type = (containerMatch[2] || 'tip').toLowerCase();
        const parsed = parseContainerInfo(containerMatch[3]);
        const innerLines = [];
        i += 1;
        while (i < lines.length) {
          const close = lines[i].match(/^(:{3,})\s*$/);
          if (close && close[1].length >= fenceLength) {
            i += 1;
            break;
          }
          innerLines.push(lines[i]);
          i += 1;
        }
        out.push(renderAdmonition(type, parsed.title, innerLines, parsed));
        continue;
      }

      const fence = line.match(/^```([\w+#.-]*)(.*)$/);
      if (fence) {
        flushParagraph();
        const info = parseCodeInfo(fence[1] + fence[2]);
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        out.push(buildCodeHtml(info.lang, info, codeLines));
        continue;
      }

      // 公式块：$$...$$（单行闭合 或 独占一行的 $$ 围栏）
      if (/^\s*\$\$\s*\S/.test(line)) {
        flushParagraph();
        const single = line.match(/^\s*\$\$(.+?)\$\$\s*$/);
        if (single) {
          out.push(`<div class="md-math-block">${renderMath(single[1].trim(), true)}</div>`);
          continue;
        }
        const texLines = [line.replace(/^\s*\$\$\s*/, '')];
        i += 1;
        while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) {
          texLines.push(lines[i]);
          i += 1;
        }
        out.push(`<div class="md-math-block">${renderMath(texLines.join('\n').trim(), true)}</div>`);
        continue;
      }
      if (/^\s*\$\$\s*$/.test(line)) {
        flushParagraph();
        const texLines = [];
        i += 1;
        while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) {
          texLines.push(lines[i]);
          i += 1;
        }
        out.push(`<div class="md-math-block">${renderMath(texLines.join('\n').trim(), true)}</div>`);
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushParagraph();
        const level = heading[1].length;
        const parts = splitHeadingId(heading[2]);
        const id = parts.id || slugify(parts.text);
        const anchor = `<a class="header-anchor" href="#${escapeHtml(id)}" aria-hidden="true">#</a>`;
        out.push(`<h${level} id="${escapeHtml(id)}">${inline(parts.text)}${anchor}</h${level}>`);
        continue;
      }

      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        flushParagraph();
        out.push('<hr>');
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        flushParagraph();
        const quoteLines = [];
        while (i < lines.length) {
          const quoted = lines[i].match(/^\s*>\s?(.*)$/);
          if (quoted) {
            quoteLines.push(quoted[1]);
            i += 1;
            continue;
          }
          // VitePress / CommonMark lazy continuation：无 > 的普通段落行仍属于引用块。
          const previous = quoteLines[quoteLines.length - 1];
          const plain = lines[i];
          const isBlockStart = /^\s*(#{1,6}\s|```|:::|>|\d+[.)]\s|[-*+]\s)/.test(plain)
            || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(plain);
          if (quoteLines.length && plain.trim() && previous && previous.trim() && !isBlockStart) {
            quoteLines.push(plain.trim());
            i += 1;
            continue;
          }
          break;
        }
        i -= 1;
        // GitHub Alert：支持 [!NOTE] 自定义标题、[!DANGER]，并复用容器标签。
        const alertMatch = quoteLines[0] && quoteLines[0].trim()
          .match(/^\[!(TIP|NOTE|INFO|IMPORTANT|WARNING|CAUTION|DANGER)\]([^\n\r]*)/i);
        if (alertMatch) {
          out.push(renderGithubAlert(alertMatch[1].toLowerCase(), alertMatch[2] || '', quoteLines.slice(1)));
        } else {
          // 按空行切分引用块内的段落，与 VitePress/CommonMark 一致。
          const paras = [];
          let buf = [];
          quoteLines.forEach((line) => {
            if (!line.trim()) {
              if (buf.length) { paras.push(buf.join('<br>')); buf = []; }
            } else {
              buf.push(inline(line));
            }
          });
          if (buf.length) paras.push(buf.join('<br>'));
          out.push(`<blockquote>${paras.map((p) => `<p>${p}</p>`).join('')}</blockquote>`);
        }
        continue;
      }

      // GFM / VitePress 表格：表头行 + 分隔行 + 若干数据行
      if (line.includes('|') && i + 1 < lines.length) {
        const alignments = tableAlignment(lines[i + 1]);
        if (alignments) {
          flushParagraph();
          const headers = splitTableRow(line);
          const alignStyle = (index) => {
            const value = alignments[index];
            return value ? ` style="text-align:${value}"` : '';
          };
          const head = headers
            .map((cell, index) => `<th${alignStyle(index)}>${inline(cell)}</th>`)
            .join('');
          const bodyRows = [];
          i += 2;
          while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
            const cells = splitTableRow(lines[i]);
            const normalized = headers.map((_header, index) => cells[index] ?? '');
            bodyRows.push(`<tr>${normalized.map((cell, index) => `<td${alignStyle(index)}>${inline(cell)}</td>`).join('')}</tr>`);
            i += 1;
          }
          i -= 1;
          out.push(`<table><thead><tr>${head}</tr></thead><tbody>${bodyRows.join('')}</tbody></table>`);
          continue;
        }
      }

      const isTask = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.test(line);
      const isUl = /^\s*[-*+]\s+(.*)$/.test(line);
      const isOl = /^\s*\d+[.)]\s+(.*)$/.test(line);

      if (isTask || isUl || isOl) {
        flushParagraph();
        const mode = isTask ? 'task' : (isUl ? 'ul' : 'ol');
        const items = [];
        while (i < lines.length) {
          const current = lines[i];
          let match = null;
          if (mode === 'task') {
            match = current.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
            if (match) {
              const taskId = taskLineCounter++;
              taskLineMap[taskId] = i + frontmatterOffset;
              items.push(`<li class="task"><input type="checkbox" data-task="${taskId}" ${match[1].toLowerCase() === 'x' ? 'checked' : ''}> <span>${inline(match[2])}</span></li>`);
            }
          } else if (mode === 'ul') {
            match = current.match(/^\s*[-*+]\s+(.*)$/);
            if (match) items.push(`<li>${inline(match[1])}</li>`);
          } else {
            match = current.match(/^\s*\d+[.)]\s+(.*)$/);
            if (match) items.push(`<li>${inline(match[1])}</li>`);
          }
          if (!match) break;
          i += 1;
        }
        i -= 1;
        const tag = mode === 'task' ? 'ul' : mode;
        out.push(`<${tag} class="md-list">${items.join('')}</${tag}>`);
        continue;
      }

      paragraph.push(line);
    }

    flushParagraph();
    return out.join('\n');
  }

  global.MarkdownRender = {
    render,
    inline,
    escapeHtml,
    setResourceResolver,
    setTocLevels: (levels) => {
      if (Array.isArray(levels) && levels.length === 2) tocLevels = [Number(levels[0]) || 2, Number(levels[1]) || 3];
    },
    onKatexReady,
    createHighlighter,
    shikiCacheStats: () => ({ size: shikiCache.size, limit: SHIKI_CACHE_LIMIT }),
    parseCodeInfo,
    // 大纲面板：解析标题（跳过 frontmatter 与代码块），返回 { level, text, id, line }
    getHeadings: (source) => {
      const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
      const body = extractFrontmatter(lines);
      const offset = lines.length - body.length;
      return collectHeadings(body).map((heading) => ({ ...heading, line: heading.line + offset }));
    },
    getTaskLine: (id) => taskLineMap[Number(id)]
  };
})(window);
