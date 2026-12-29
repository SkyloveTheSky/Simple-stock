const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("stockApp", {
  isElectron: true,
  getRuntime: () => ipcRenderer.invoke("runtime:get"),
  saveBackupDialog: () => ipcRenderer.invoke("backup:save"),
  restoreBackupDialog: () => ipcRenderer.invoke("backup:restore"),
  saveExportDialog: (options) => ipcRenderer.invoke("export:save", options),
  openImportDialog: (options) => ipcRenderer.invoke("import:open", options),
  writeLocalFile: (filePath, data) => ipcRenderer.invoke("fs:write", filePath, data),
  readLocalFile: (filePath) => ipcRenderer.invoke("fs:read", filePath),
  onNavigate: (handler) => {
    const listener = (_event, route) => handler(route);
    ipcRenderer.on("navigate", listener);
    return () => ipcRenderer.removeListener("navigate", listener);
  },
});
