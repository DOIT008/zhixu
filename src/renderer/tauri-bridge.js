(function () {
  if (!window.__TAURI__ || !window.__TAURI__.core) return;

  const { invoke: rawInvoke } = window.__TAURI__.core;
  const eventApi = window.__TAURI__.event || {};
  const windowApi = window.__TAURI__.window || {};

  // Tauri 的 invoke 在 Rust 返回 Err(String) 时，reject 值可能是字符串、
  // {message: ...}、或 message 为 undefined 的异常对象。统一规范化为带有
  // 可靠 message 的 Error，避免界面上到处出现 "undefined"。
  function normalizeError(e) {
    if (e instanceof Error && e.message) return e;
    let msg = '';
    if (typeof e === 'string') msg = e;
    else if (e && typeof e === 'object') {
      // 只取常见的有效消息字段；不要用 toString()，普通对象会得到 [object Object]
      msg = (typeof e.message === 'string' && e.message) ||
            (typeof e.error === 'string' && e.error) ||
            (typeof e.detail === 'string' && e.detail) || '';
    } else msg = String(e == null ? '' : e);
    msg = String(msg || '未知错误')
      .replace(/^Error invoking remote method '[^']+':\s*/, '')
      .replace(/^Error:\s*/, '');
    const err = new Error(msg);
    // 保留错误对象上的其它字段，但绝不能用原对象的 message 覆盖（可能正是 undefined）
    if (e && typeof e === 'object') {
      for (const key of Object.keys(e)) {
        if (key === 'message') continue;
        try { err[key] = e[key]; } catch (_) { /* 只读字段跳过 */ }
      }
    }
    return err;
  }

  const invoke = (...args) => rawInvoke(...args).catch((e) => Promise.reject(normalizeError(e)));

  const special = {
    perfEnabled: false,
    on: (name, callback) => {
      if (typeof eventApi.listen === 'function' && typeof callback === 'function') {
        return eventApi.listen(name, (payload) => callback(payload && payload.payload));
      }
      return Promise.resolve(() => {});
    },
    minimize: () => {
      const win = windowApi.getCurrentWindow && windowApi.getCurrentWindow();
      if (win) win.minimize();
    },
    maximize: () => {
      const win = windowApi.getCurrentWindow && windowApi.getCurrentWindow();
      if (win) win.toggleMaximize();
    },
    close: () => {
      const win = windowApi.getCurrentWindow && windowApi.getCurrentWindow();
      if (win) win.close();
    },
    // 系统窗口材质：mode ∈ acrylic（半透明磨砂，透出壁纸彩色）/ mica（系统灰调，性能好）
    // / solid（清空系统效果，实色窗口，性能最好）。必须透明窗口才可见；失败静默降级。
    applyWindowMaterial: (mode) => {
      try {
        const win = windowApi.getCurrentWindow && windowApi.getCurrentWindow();
        if (!win || typeof win.setEffects !== 'function') return Promise.resolve(false);
        const effects = mode === 'mica' ? ['mica'] : mode === 'solid' ? [] : ['acrylic', 'mica'];
        return Promise.resolve(win.setEffects({ effects }))
          .then(() => true)
          .catch(() => false);
      } catch (_) { return Promise.resolve(false); }
    },
    confirmClose: () => {}
  };

  window.mdStudio = new Proxy(special, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string') return undefined;
      return (...args) => invoke('api_call', { name: prop, args });
    }
  });
})();
