// Shiki 离线 bundle 入口。
// 用 esbuild 打成 IIFE 后放到 src/renderer/vendor/shiki.js。
// 关键约束：Tauri 以 file:// 加载，不能有任何运行时网络请求 / 动态 chunk。
// 所以这里全部用静态 import：主题、语言、WASM(base64) 一次性打进单文件。

import { createHighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import wasm from 'shiki/wasm';

import githubLight from '@shikijs/themes/github-light';
import githubDark from '@shikijs/themes/github-dark';

// 常用语言：覆盖前端 / 后端 / 脚本 / 配置 / 标记语言。
// VitePress 线上用的是全量语言包；这里预打包离线可用的高频子集。
import javascript from '@shikijs/langs/javascript';
import typescript from '@shikijs/langs/typescript';
import jsx from '@shikijs/langs/jsx';
import tsx from '@shikijs/langs/tsx';
import vue from '@shikijs/langs/vue';
import vueHtml from '@shikijs/langs/html';
import css from '@shikijs/langs/css';
import scss from '@shikijs/langs/scss';
import less from '@shikijs/langs/less';
import json from '@shikijs/langs/json';
import jsonc from '@shikijs/langs/jsonc';
import yaml from '@shikijs/langs/yaml';
import toml from '@shikijs/langs/toml';
import markdown from '@shikijs/langs/markdown';
import bash from '@shikijs/langs/bash';
import powershell from '@shikijs/langs/powershell';
import python from '@shikijs/langs/python';
import go from '@shikijs/langs/go';
import rust from '@shikijs/langs/rust';
import java from '@shikijs/langs/java';
import c from '@shikijs/langs/c';
import cpp from '@shikijs/langs/cpp';
import csharp from '@shikijs/langs/csharp';
import php from '@shikijs/langs/php';
import ruby from '@shikijs/langs/ruby';
import swift from '@shikijs/langs/swift';
import kotlin from '@shikijs/langs/kotlin';
import sql from '@shikijs/langs/sql';
import dockerfile from '@shikijs/langs/dockerfile';
import nginx from '@shikijs/langs/nginx';
import graphql from '@shikijs/langs/graphql';
import xml from '@shikijs/langs/xml';
import ini from '@shikijs/langs/ini';
import diff from '@shikijs/langs/diff';
import lua from '@shikijs/langs/lua';
import dart from '@shikijs/langs/dart';
import scala from '@shikijs/langs/scala';
import r from '@shikijs/langs/r';
import perl from '@shikijs/langs/perl';
import objectivec from '@shikijs/langs/objective-c';

const langs = [
  javascript, typescript, jsx, tsx, vue, vueHtml, css, scss, less,
  json, jsonc, yaml, toml, markdown, bash, powershell, python, go,
  rust, java, c, cpp, csharp, php, ruby, swift, kotlin, sql,
  dockerfile, nginx, graphql, xml, ini, diff, lua, dart, scala, r,
  perl, objectivec,
];

// 编辑器里常见的短别名 -> Shiki grammar 名。
// 大部分别名 grammar 自带，这里只补离线包里可能识别不到的情况。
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

function resolveLang(lang) {
  const raw = String(lang || '').toLowerCase().trim();
  if (!raw) return 'text';
  const mapped = ALIASES[raw] || raw;
  const loaded = highlighter.getLoadedLanguages();
  if (loaded.includes(mapped)) return mapped;
  // grammar 自带的别名（如 javascript 的 alias 'js'）也能命中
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

window.ShikiBundle = { init, isReady, tokenize, supportedLanguages };
