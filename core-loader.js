// 桌面渲染层核心模块加载器（2026-12-23 P0-1）
// 渲染进程已禁用 nodeIntegration / contextIsolation 开启，renderer.js 不能再 require 本地模块。
// 本文件与 mobile/index.html 的 window.module shim 同源：核心模块仍为全端唯一实现，零复制。
// 严格对应 renderer.js 原 require 清单，顺序加载完成后再启动 renderer.js。
(function () {
  window.module = undefined;
  // matcher-core.js 内部 require('xlsx') 仅在 matchSingleSheet 使用；filter-core getMC() 靠未知模块抛错落回 window.MC
  window.require = function (m) {
    if (m === 'xlsx' && window.XLSX) return window.XLSX;
    throw new Error('module not available: ' + m);
  };

  var cores = [
    ['node_modules/xlsx/dist/xlsx.full.min.js', null],
    ['matcher-core.js', 'MC'],
    ['matcher-resistor.js', 'MR'],
    ['filter-core.js', 'FC'],
    ['copy-format-core.js', 'CFC'],
    ['utils.js', 'BMUtils']
  ];
  var i = 0;
  window.module = { exports: {} };

  function next() {
    if (i >= cores.length) {
      var entry = document.createElement('script');
      entry.src = 'renderer.js';
      document.head.appendChild(entry);
      return;
    }
    var item = cores[i++];
    var s = document.createElement('script');
    s.src = item[0];
    s.onload = function () {
      if (item[1]) window[item[1]] = window.module.exports;
      window.module = { exports: {} };
      next();
    };
    s.onerror = function () {
      console.error('核心模块加载失败: ' + item[0]);
    };
    document.head.appendChild(s);
  }
  next();
})();
