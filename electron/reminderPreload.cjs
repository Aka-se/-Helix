const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helixReminderHost', {
  onState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('helix-reminder:state', handler);
    return () => ipcRenderer.removeListener('helix-reminder:state', handler);
  },
  dispatchAction: (payload) => {
    ipcRenderer.send('helix-reminder:dispatch-action', payload);
  },
});
