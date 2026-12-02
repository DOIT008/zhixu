// Shiki 离线核心包：引擎 + 主题 + 高频语言。
// 用 esbuild 打成 IIFE 后放到 src/renderer/vendor/shiki.js。
// 长尾语言由 vendor/shiki-extra.js 在空闲时加载并注入，避免首屏解析 3MB 单包。
// 关键约束：Tauri 以 file:// 加载，不能有任何运行时网络请求 / 动态 chunk import。

import { createHighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import wasm from 'shiki/wasm';

import githubLight from '@shikijs/themes/github-light';
import githubDark from '@shikijs/themes/github-dark';

// 高频语言：覆盖日常写作与现有验证脚本，首屏即可真实高亮。
import javascript from '@shikijs/langs/javascript';
import typescript from '@shikijs/langs/typescript';
import jsx from '@shikijs/langs/jsx';
import tsx from '@shikijs/langs/tsx';
import vue from '@shikijs/langs/vue';
import vueHtml from '@shikijs/langs/html';
import css from '@shikijs/langs/css';
import json from '@shikijs/langs/json';
import jsonc from '@shikijs/langs/jsonc';
import yaml from '@shikijs/langs/yaml';
import markdown from '@shikijs/langs/markdown';
import bash from '@shikijs/langs/bash';
import python from '@shikijs/langs/python';
import go from '@shikijs/langs/go';
import rust from '@shikijs/langs/rust';
import java from '@shikijs/langs/java';
import sql from '@shikijs/langs/sql';
import diff from '@shikijs/langs/diff';
import xml from '@shikijs/langs/xml';

const langs = [
  javascript, typescript, jsx, tsx, vue, vueHtml, css, json, jsonc,
  yaml, markdown, bash, python, go, rust, java, sql, diff, xml,
];

// 编辑器里常见的短别名 -> Shiki grammar 名（含长尾语言，extra 加载后可命中）。
const ALIASES = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', node: 'javascript',
  ts: 'typescript', py: 'python', sh: 'bash', zsh: 'bash', shell: 'bash',
  console: 'bash', ps1: 'powershell', yml: 'yaml', rs: 'rust',
  htm: 'html', svelte: 'html', md: 'markdown', docker: 'dockerfile',
  'c++': 'cpp', cs: 'csharp', objc: 'objectivec', gql: 'graphql',
};

let highlighter = null;
let initPromise = null;

async function init() {
  if (highlighter) return true;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      highlighter = await createHighlighterCore({
        themes: [githubLight, githubDark],
        langs,
        engine: createOnigurumaEngine(wasm),
      });
      return true;
    } catch (err) {
      console.warn('[shiki] 初始化失败，将回退到正则高亮：', err);
      return false;
    }
  })();
  return initPromise;
}

function isReady() {
  return !!highlighter;
}

// 空闲时注入长尾语言 grammar，动态扩展已初始化的 highlighter。
async function loadExtra(extraLangs) {
  if (!highlighter) await init();
  if (!highlighter || !Array.isArray(extraLangs) || !extraLangs.length) return false;
  try {
    await highlighter.loadLanguage(...extraLangs);
    return true;
  } catch (err) {
    console.warn('[shiki] 长尾语言加载失败：', err);
    return false;
  }
}

function resolveLang(lang) {
  const raw = String(lang || '').toLowerCase().trim();
  if (!raw) return 'text';
  const mapped = ALIASES[raw] || raw;
  const loaded = highlighter.getLoadedLanguages();
  if (loaded.includes(mapped)) return mapped;
  const alias = loaded.find((name) => name === mapped);
  return alias || mapped;
}

// 返回按行分组的 token：[[{ content, style }], ...]
// style 是双主题 CSS 变量字符串，交给 CSS 根据亮/暗主题切换。
function tokenize(code, lang) {
  if (!highlighter) return null;
  const text = String(code ?? '');
  if (!text) return [];
  const resolved = resolveLang(lang);
  const loaded = highlighter.getLoadedLanguages();
  // 未预打包的语言不强行高亮，交给上层降级，避免出现纯色块或报错。
  if (resolved !== 'text' && !loaded.includes(resolved)) return null;
  try {
    const result = highlighter.codeToTokens(text, {
      lang: resolved,
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    });
    return result.tokens.map((line) => line.map((token) => ({
      content: token.content,
      style: Object.entries(token.htmlStyle || {})
        .map(([key, value]) => `${key}:${value}`)
        .join(';'),
    })));
  } catch (err) {
    console.warn('[shiki] 高亮失败：', lang, err);
    return null;
  }
}

function supportedLanguages() {
  return highlighter ? highlighter.getLoadedLanguages().slice() : [];
}

window.ShikiBundle = { init, isReady, loadExtra, tokenize, supportedLanguages };
