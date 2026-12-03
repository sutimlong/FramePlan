const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, cb) => {
  const listener = () => cb()
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('electronAPI', {
  saveSchedFile: (req) => ipcRenderer.invoke('sched:save', req),
  saveSchedFileAs: (req) => ipcRenderer.invoke('sched:saveAs', req),
  openSchedFile: () => ipcRenderer.invoke('sched:open'),
  exportPdf: (opts) => ipcRenderer.invoke('pdf:export', opts),
  uploadPdf: (opts) => ipcRenderer.invoke('pdf:upload', opts),
  getAppName: () => ipcRenderer.invoke('app:getName'),
  confirm: (opts) => ipcRenderer.invoke('app:confirm', opts),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),

  geminiGetAuthState: () => ipcRenderer.invoke('gemini:getAuthState'),
  geminiSignOut: () => ipcRenderer.invoke('gemini:signOut'),
  geminiSaveApiKey: (key) => ipcRenderer.invoke('gemini:saveApiKey', key),
  geminiSetModel: (model) => ipcRenderer.invoke('gemini:setModel', model),
  geminiChat: (req) => ipcRenderer.invoke('gemini:chat', req),

  onMenuNew: (cb) => on('menu:new', cb),
  onMenuOpen: (cb) => on('menu:open', cb),
  onMenuSave: (cb) => on('menu:save', cb),
  onMenuSaveAs: (cb) => on('menu:saveAs', cb),
  onMenuExportPdf: (cb) => on('menu:exportPdf', cb),
  onRequestSaveBeforeClose: (cb) => on('app:requestSaveBeforeClose', cb),
  replySaveBeforeClose: (saved) => ipcRenderer.send('app:saveBeforeCloseResult', !!saved),

  setDirty: (dirty) => ipcRenderer.send('app:setDirty', !!dirty),
  setCurrentFile: (filePath) =>
    ipcRenderer.send('app:setCurrentFile', typeof filePath === 'string' ? filePath : null),
})
