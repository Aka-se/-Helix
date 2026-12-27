const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helixDesktop', {
  isDesktop: true,
  platform: process.platform,
  getDesktopInfo: () => ipcRenderer.invoke('helix:get-desktop-info'),
  setDesktopPrefs: (patch) => ipcRenderer.invoke('helix:set-desktop-prefs', patch),
  syncTheme: (theme) => ipcRenderer.send('helix:sync-theme', theme),
  syncFloatingReminders: (popups) => ipcRenderer.send('helix:sync-floating-reminders', popups),
  showNativeNotification: (popup) => ipcRenderer.send('helix:show-native-notification', popup),
  focusMainWindow: () => ipcRenderer.send('helix:focus-main'),
  onReminderAction: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('helix:reminder-action', handler);
    return () => ipcRenderer.removeListener('helix:reminder-action', handler);
  },
  onTrayTriggerTestReminder: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('helix:tray-trigger-test-reminder', handler);
    return () => ipcRenderer.removeListener('helix:tray-trigger-test-reminder', handler);
  },
});
