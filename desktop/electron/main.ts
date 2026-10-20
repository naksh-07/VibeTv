import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Define safe path constants for Vite development mode and packaged distribution
const DIST = path.join(__dirname, '../dist');
const VITE_PUBLIC = app.isPackaged ? DIST : path.join(DIST, '../public');

process.env.DIST = DIST;
process.env.VITE_PUBLIC = VITE_PUBLIC;

let win: BrowserWindow | null = null;
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Hardware Video Acceleration & Low-Latency Stream Flags
app.commandLine.appendSwitch('ignore-certificate-errors');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-gpu-rasterization');

function createWindow() {
  const preloadPath = app.isPackaged
    ? path.join(app.getAppPath(), 'dist-electron/preload.cjs')
    : path.join(__dirname, 'preload.cjs');

  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0A0C10',
    show: true,
    icon: path.join(VITE_PUBLIC, 'icon.ico'),
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false, // Critical: Allows streaming direct IPTV HLS feeds without CORS & Mixed Content blocks
      devTools: !app.isPackaged
    }
  });

  win.center();
  win.focus();

  // Setup session headers to bypass IPTV token filters and CORS restrictions
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders['User-Agent'] = CHROME_USER_AGENT;
    callback({ cancel: false, requestHeaders: details.requestHeaders });
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    responseHeaders['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
    callback({ cancel: false, responseHeaders });
  });

  // Test active push message to renderer process
  win.webContents.on('did-finish-load', () => {
    win?.webContents.send('main-process-message', new Date().toLocaleString());
  });

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    const indexPath = app.isPackaged
      ? path.join(app.getAppPath(), 'dist/index.html')
      : path.join(__dirname, '../dist/index.html');
    win.loadFile(indexPath);
  }
}

// IPC Handlers for Custom Titlebar & Window Controls
ipcMain.handle('window-minimize', () => {
  win?.minimize();
});

ipcMain.handle('window-maximize', () => {
  if (win?.isMaximized()) {
    win.unmaximize();
    return false;
  } else {
    win?.maximize();
    return true;
  }
});

ipcMain.handle('window-is-maximized', () => {
  return win?.isMaximized() ?? false;
});

ipcMain.handle('window-close', () => {
  win?.close();
});

ipcMain.handle('window-toggle-pin', () => {
  if (!win) return false;
  const isPinned = !win.isAlwaysOnTop();
  win.setAlwaysOnTop(isPinned, 'screen-saver');
  return isPinned;
});

ipcMain.handle('window-is-pinned', () => {
  return win?.isAlwaysOnTop() ?? false;
});

ipcMain.handle('window-set-pip', (_event, enabled: boolean) => {
  if (!win) return;
  if (enabled) {
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setSize(480, 290);
    win.setMinimumSize(360, 220);
  } else {
    win.setAlwaysOnTop(false);
    win.setMinimumSize(960, 600);
    win.setSize(1280, 800);
    win.center();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
    win = null;
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.whenReady().then(createWindow);
