const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
  Tray,
} = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const APP_ID = 'com.helix.workspace';
const PREFERRED_PORT = 47822;
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_PATH = path.resolve(__dirname, '..', 'public', 'pwa-512x512.png');
const PREFS_FILE = () => path.join(app.getPath('userData'), 'desktop-prefs.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let mainWindow = null;
let reminderWindow = null;
let tray = null;
let staticServer = null;
let isQuitting = false;
let currentTheme = { uiStyle: 'macos', isDark: false };
let activeFloatingPopups = [];

function loadDesktopPrefs() {
  try {
    const raw = fs.readFileSync(PREFS_FILE(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      closeToTray: parsed.closeToTray !== false,
      openAtLogin: Boolean(parsed.openAtLogin),
    };
  } catch {
    return {
      closeToTray: true,
      openAtLogin: false,
    };
  }
}

function saveDesktopPrefs(next) {
  const safe = {
    closeToTray: Boolean(next.closeToTray),
    openAtLogin: Boolean(next.openAtLogin),
  };
  try {
    fs.mkdirSync(path.dirname(PREFS_FILE()), { recursive: true });
    fs.writeFileSync(PREFS_FILE(), JSON.stringify(safe, null, 2), 'utf8');
  } catch {
    // Ignore write failure
  }
  return safe;
}

let desktopPrefs = { closeToTray: true, openAtLogin: false };

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isAllowedAuthPopupUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host === 'apis.google.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host === '127.0.0.1' ||
      host === 'localhost'
    );
  } catch {
    return false;
  }
}

/**
 * Serves built dist/ assets on loopback 127.0.0.1 so Firebase Auth, IndexedDB,
 * pdfjs-dist workers, and the local NanoFile bridge work cleanly on a stable origin.
 */
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const method = req.method || 'GET';
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }

      let pathname = '/';
      try {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        pathname = decodeURIComponent(parsed.pathname);
      } catch {
        res.writeHead(400);
        res.end();
        return;
      }

      // Block hidden dotfiles
      if (pathname.split('/').some((seg) => seg.startsWith('.'))) {
        res.writeHead(403);
        res.end();
        return;
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let filePath = path.resolve(DIST_DIR, relPath);

      // Strict path confinement inside DIST_DIR
      if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });

      if (method === 'HEAD') {
        res.end();
        return;
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1');
      } else {
        reject(err);
      }
    });

    server.on('listening', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        staticServer = server;
        resolve(`http://127.0.0.1:${addr.port}`);
      } else {
        reject(new Error('Failed to resolve loopback server address'));
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1');
  });
}

function getAppIcon() {
  try {
    if (fs.existsSync(ICON_PATH)) {
      const buf = fs.readFileSync(ICON_PATH);
      const img = nativeImage.createFromBuffer(buf);
      if (!img.isEmpty()) return img;
    }
  } catch {
    // Fallback to empty icon
  }
  return undefined;
}

function showAndFocusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function positionReminderWindow() {
  if (!reminderWindow || reminderWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const winWidth = 376;
  const visibleCount = Math.min(activeFloatingPopups.length, 3);
  const extraOverflow = activeFloatingPopups.length > 3 ? 42 : 0;
  const winHeight = Math.min(height - 32, Math.max(150, visibleCount * 158 + extraOverflow + 24));
  const posX = Math.round(x + width - winWidth - 18);
  const posY = Math.round(y + height - winHeight - 18);
  reminderWindow.setBounds({ x: posX, y: posY, width: winWidth, height: winHeight }, false);
}

function ensureReminderWindow() {
  if (reminderWindow && !reminderWindow.isDestroyed()) {
    return reminderWindow;
  }

  reminderWindow = new BrowserWindow({
    width: 376,
    height: 180,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'reminderPreload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  reminderWindow.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') {
    reminderWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  reminderWindow.loadFile(path.join(__dirname, 'reminder.html'));

  reminderWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  reminderWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  reminderWindow.webContents.on('did-finish-load', () => {
    syncReminderWindowPayload();
  });

  reminderWindow.on('closed', () => {
    reminderWindow = null;
  });

  return reminderWindow;
}

function syncReminderWindowPayload() {
  if (!activeFloatingPopups.length) {
    if (reminderWindow && !reminderWindow.isDestroyed() && reminderWindow.isVisible()) {
      reminderWindow.hide();
    }
    return;
  }

  const win = ensureReminderWindow();
  positionReminderWindow();

  const sendState = () => {
    if (win.isDestroyed()) return;
    win.webContents.send('helix-reminder:state', {
      popups: activeFloatingPopups,
      theme: currentTheme,
    });
    if (!win.isVisible()) {
      win.showInactive();
    }
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', sendState);
  } else {
    sendState();
  }
}

function sanitizePopupItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.slice(0, 120) : '';
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 200) : '';
  if (!id || !title) return null;
  return {
    id,
    dedupeKey: typeof raw.dedupeKey === 'string' ? raw.dedupeKey.slice(0, 160) : id,
    kind: typeof raw.kind === 'string' ? raw.kind.slice(0, 24) : 'task',
    projectId: typeof raw.projectId === 'string' ? raw.projectId.slice(0, 120) : undefined,
    projectCode: typeof raw.projectCode === 'string' ? raw.projectCode.slice(0, 24) : undefined,
    projectName: typeof raw.projectName === 'string' ? raw.projectName.slice(0, 120) : undefined,
    taskId: typeof raw.taskId === 'string' ? raw.taskId.slice(0, 120) : undefined,
    title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle.slice(0, 200) : undefined,
    timeLabel: typeof raw.timeLabel === 'string' ? raw.timeLabel.slice(0, 80) : '',
    urgent: Boolean(raw.urgent),
    subtaskProgress:
      typeof raw.subtaskProgress === 'string' ? raw.subtaskProgress.slice(0, 24) : undefined,
  };
}

function rebuildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: '打开 Helix 工作区',
      click: () => showAndFocusMainWindow(),
    },
    {
      label: '预览桌面待办弹窗',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('helix:tray-trigger-test-reminder');
        }
      },
    },
    { type: 'separator' },
    {
      label: '关闭主窗口时最小化到托盘',
      type: 'checkbox',
      checked: desktopPrefs.closeToTray,
      click: (item) => {
        desktopPrefs = saveDesktopPrefs({
          ...desktopPrefs,
          closeToTray: item.checked,
        });
      },
    },
    {
      label: '开机自动启动',
      type: 'checkbox',
      checked: desktopPrefs.openAtLogin,
      click: (item) => {
        applyOpenAtLogin(item.checked);
      },
    },
    { type: 'separator' },
    {
      label: '退出 Helix',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function applyOpenAtLogin(enabled) {
  desktopPrefs = saveDesktopPrefs({ ...desktopPrefs, openAtLogin: Boolean(enabled) });
  try {
    app.setLoginItemSettings({
      openAtLogin: desktopPrefs.openAtLogin,
      openAsHidden: true,
    });
  } catch {
    // Unsupported platform/dev mode
  }
  rebuildTrayMenu();
}

function createTray() {
  const baseIcon = getAppIcon();
  const trayIcon = baseIcon
    ? baseIcon.resize({ width: process.platform === 'darwin' ? 18 : 20, height: process.platform === 'darwin' ? 18 : 20 })
    : nativeImage.createEmpty();

  tray = new Tray(trayIcon);
  tray.setToolTip('Helix — 单色档案式项目管理工作区');
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showAndFocusMainWindow();
    }
  });
  tray.on('double-click', () => showAndFocusMainWindow());
  rebuildTrayMenu();
}

async function createMainWindow() {
  const devUrl = process.env.HELIX_DEV_URL;
  const startUrl = devUrl || (await startStaticServer());

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 920,
    minHeight: 620,
    title: 'Helix — 单色档案式项目管理工作区',
    icon: getAppIcon(),
    backgroundColor: '#F6F6F7',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep 20s reminder evaluation running reliably while minimized to tray
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    const startHidden = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAsHidden;
    if (!startHidden) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 660,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (isAllowedAuthPopupUrl(targetUrl)) return;
    event.preventDefault();
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && desktopPrefs.closeToTray) {
      event.preventDefault();
      mainWindow.hide();
      if (process.platform === 'win32' && tray) {
        tray.displayBalloon({
          title: 'Helix 已最小化到系统托盘',
          content: '后台将继续准点弹出桌面待办提醒，双击托盘图标可随时打开。',
        });
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(startUrl);
}

function registerIpcHandlers() {
  ipcMain.handle('helix:get-desktop-info', () => ({
    isDesktop: true,
    platform: process.platform,
    version: app.getVersion(),
    closeToTray: desktopPrefs.closeToTray,
    openAtLogin: desktopPrefs.openAtLogin,
  }));

  ipcMain.handle('helix:set-desktop-prefs', (_event, patch) => {
    if (!patch || typeof patch !== 'object') return desktopPrefs;
    if (typeof patch.closeToTray === 'boolean') {
      desktopPrefs = saveDesktopPrefs({ ...desktopPrefs, closeToTray: patch.closeToTray });
    }
    if (typeof patch.openAtLogin === 'boolean') {
      applyOpenAtLogin(patch.openAtLogin);
    } else {
      rebuildTrayMenu();
    }
    return desktopPrefs;
  });

  ipcMain.on('helix:sync-theme', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const validStyles = ['macos', 'instrument', 'helix'];
    const uiStyle = validStyles.includes(payload.uiStyle) ? payload.uiStyle : 'macos';
    currentTheme = {
      uiStyle,
      isDark: Boolean(payload.isDark),
    };
    if (reminderWindow && !reminderWindow.isDestroyed() && activeFloatingPopups.length > 0) {
      reminderWindow.webContents.send('helix-reminder:state', {
        popups: activeFloatingPopups,
        theme: currentTheme,
      });
    }
  });

  ipcMain.on('helix:sync-floating-reminders', (_event, rawList) => {
    if (!Array.isArray(rawList)) return;
    activeFloatingPopups = rawList.map(sanitizePopupItem).filter(Boolean).slice(0, 6);
    syncReminderWindowPayload();
  });

  ipcMain.on('helix:show-native-notification', (_event, rawItem) => {
    const item = sanitizePopupItem(rawItem);
    if (!item || !Notification.isSupported()) return;
    const title = item.projectName
      ? `${item.projectCode ? `${item.projectCode} · ` : ''}${item.projectName}`
      : 'Helix 桌面提醒';
    const body = [item.title, item.timeLabel, item.subtitle].filter(Boolean).join('\n');
    const n = new Notification({
      title,
      body,
      icon: getAppIcon(),
      silent: true,
    });
    n.on('click', () => {
      showAndFocusMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('helix:reminder-action', {
          action: 'locate',
          popupId: item.id,
        });
      }
    });
    n.show();
  });

  ipcMain.on('helix:focus-main', () => {
    showAndFocusMainWindow();
  });

  // Actions triggered from the always-on-top floating reminder window
  ipcMain.on('helix-reminder:dispatch-action', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const allowedActions = ['complete', 'snooze', 'locate', 'dismiss', 'dismissAll'];
    if (!allowedActions.includes(payload.action)) return;

    if (payload.action === 'locate') {
      showAndFocusMainWindow();
    }

    if (payload.action === 'dismissAll') {
      activeFloatingPopups = [];
      syncReminderWindowPayload();
    } else if (typeof payload.popupId === 'string') {
      activeFloatingPopups = activeFloatingPopups.filter((p) => p.id !== payload.popupId);
      syncReminderWindowPayload();
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('helix:reminder-action', {
        action: payload.action,
        popupId: typeof payload.popupId === 'string' ? payload.popupId : undefined,
        snoozeMode:
          payload.snoozeMode === '10m' ||
          payload.snoozeMode === '30m' ||
          payload.snoozeMode === 'tomorrow'
            ? payload.snoozeMode
            : undefined,
      });
    }
  });
}

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusMainWindow();
  });

  app.whenReady().then(async () => {
    desktopPrefs = loadDesktopPrefs();
    registerIpcHandlers();
    createTray();
    await createMainWindow();

    screen.on('display-metrics-changed', () => {
      if (activeFloatingPopups.length > 0) {
        positionReminderWindow();
      }
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      } else {
        showAndFocusMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.destroy();
    }
    if (staticServer) {
      staticServer.close();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
