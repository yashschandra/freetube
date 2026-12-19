const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('freetube', {
  navigate: (direction) => ipcRenderer.send('navigation:action', direction)
});
