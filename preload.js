// 渲染进程最小权限桥（2026-12-23 P0-1）
// 与 main.js 的 nodeIntegration:false / contextIsolation:true / sandbox:true 配套：
// 只暴露白名单内的 IPC 通道与受限 Electron 能力，页面脚本无法直接访问 Node / fs / 任意 IPC。
const { contextBridge, ipcRenderer, clipboard } = require('electron');

// 与 main.js ipcMain.handle 一一对应，禁止渲染层调用未列入的通道
const INVOKE_CHANNELS = [
  'select-file', 'save-file', 'get-app-version', 'manual-check-update',
  'load-products', 'load-qm-products', 'import-products', 'reset-products', 'get-data-source',
  'run-match', 'export-excel', 'filter-products', 'filter-products-multi', 'export-filter-excel',
  'toggle-pin-window', 'select-directory', 'save-spec-file', 'resolve-spec-url', 'download-specs',
  'get-pin-status', 'open-external', 'show-item', 'clipboard-write'
];

// 仅允许主进程主动推送的三个更新/下载事件
const EVENT_CHANNELS = ['update-progress', 'update-check-result', 'spec-dl-progress'];

// 结构与 renderer.js 原 require('electron') 的解构一致：{ ipcRenderer, shell, clipboard }
contextBridge.exposeInMainWorld('bommatch', {
  ipcRenderer: {
    invoke(channel, ...args) {
      if (!INVOKE_CHANNELS.includes(channel)) {
        return Promise.reject(new Error('禁止的 IPC 通道: ' + channel));
      }
      return ipcRenderer.invoke(channel, ...args);
    },
    on(channel, cb) {
      if (!EVENT_CHANNELS.includes(channel) || typeof cb !== 'function') return () => {};
      const listener = (event, ...args) => cb(...args);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.removeListener(channel, listener);
    }
  },
  clipboard: {
    writeText(text) {
      clipboard.writeText(String(text == null ? '' : text));
    }
  },
  shell: {
    // 外链与文件定位均交主进程校验后执行，渲染层不能绕过白名单
    openExternal(url) { return ipcRenderer.invoke('open-external', url); },
    showItemInFolder(target) { return ipcRenderer.invoke('show-item', target); }
  }
});
