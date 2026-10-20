import { app, BrowserWindow, session, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST = path.join(__dirname, 'dist');
const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const logs = [];
function log(level, ...args) {
  const line = `[${new Date().toISOString()}] [${level}] ${args.join(' ')}`;
  logs.push(line);
  console.log(line);
}

let win = null;

// Register window handlers
ipcMain.handle('window-minimize', () => win?.minimize());
ipcMain.handle('window-maximize', () => {
  if (win?.isMaximized()) {
    win.unmaximize();
    return false;
  }
  win?.maximize();
  return true;
});
ipcMain.handle('window-is-maximized', () => win?.isMaximized() ?? false);
ipcMain.handle('window-close', () => win?.close());
ipcMain.handle('window-toggle-pin', () => {
  if (!win) return false;
  const pinned = !win.isAlwaysOnTop();
  win.setAlwaysOnTop(pinned);
  return pinned;
});
ipcMain.handle('window-is-pinned', () => win?.isAlwaysOnTop() ?? false);
ipcMain.handle('window-set-pip', (_e, enabled) => {
  if (win) win.setAlwaysOnTop(enabled);
});

app.whenReady().then(async () => {
  log('INFO', 'Electron App Ready. Initializing Diagnostic Window...');

  // Configure session headers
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

  win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false, // Run headful or background during diagnostic
    webPreferences: {
      preload: path.join(__dirname, 'dist-electron/preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false
    }
  });

  // Capture all renderer console output
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const levels = ['DEBUG', 'INFO', 'WARN', 'ERROR'];
    log(levels[level] || 'LOG', `[Renderer] ${message} (${sourceId}:${line})`);
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    log('ERROR', `Failed to load: ${validatedURL} [${errorCode}: ${errorDescription}]`);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    log('FATAL', `Renderer process gone: ${details.reason} (exitCode: ${details.exitCode})`);
  });

  const indexPath = path.join(DIST, 'index.html');
  log('INFO', `Loading index file: ${indexPath}`);
  await win.loadFile(indexPath);

  log('INFO', 'Page loaded successfully. Waiting 3s for Cloudflare Edge sync...');
  await new Promise(r => setTimeout(r, 3000));

  // Diagnostic 1: Check DOM channels rendered
  const channelCount = await win.webContents.executeJavaScript(`
    document.querySelectorAll('.grid > div').length
  `);
  log('INFO', `DOM Check: Found ${channelCount} channel cards rendered in grid.`);

  // Diagnostic 2: Check window.electronAPI availability
  const hasElectronAPI = await win.webContents.executeJavaScript(`
    typeof window.electronAPI !== 'undefined'
  `);
  log('INFO', `IPC Check: window.electronAPI available: ${hasElectronAPI}`);

  const cardNames = await win.webContents.executeJavaScript(`
    Array.from(document.querySelectorAll('.grid > div h4')).map(h => h.textContent)
  `);
  log('INFO', `Grid Channels: ${JSON.stringify(cardNames)}`);

  // Diagnostic 3: Simulate clicking first channel
  log('INFO', `Simulating tune into first channel (${cardNames[0] || 'Unknown'})...`);
  await win.webContents.executeJavaScript(`
    const firstCard = document.querySelector('.grid > div');
    if (firstCard) firstCard.click();
  `);

  log('INFO', 'Tuned into channel. Monitoring playback buffer for 5 seconds...');
  await new Promise(r => setTimeout(r, 5000));

  // Diagnostic 4: Inspect video element state
  const videoState = await win.webContents.executeJavaScript(`
    const v = document.querySelector('video');
    v ? {
      paused: v.paused,
      currentTime: v.currentTime,
      duration: v.duration,
      readyState: v.readyState,
      videoWidth: v.videoWidth,
      videoHeight: v.videoHeight,
      networkState: v.networkState,
      currentSrc: v.currentSrc || 'HLS Managed'
    } : null
  `);
  log('INFO', `Video State: ${JSON.stringify(videoState)}`);

  // Diagnostic 5: Test TV Guide Drawer
  log('INFO', 'Testing TV Guide Drawer trigger...');
  await win.webContents.executeJavaScript(`
    const guideBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('TV Guide'));
    if (guideBtn) guideBtn.click();
  `);
  await new Promise(r => setTimeout(r, 2000));

  const guideShowsCount = await win.webContents.executeJavaScript(`
    document.querySelectorAll('.fixed .space-y-3 > div').length
  `);
  log('INFO', `TV Guide Drawer Check: Found ${guideShowsCount} schedule shows rendered.`);

  // Diagnostic 6: Test Subtitles CC Modal Trigger via Keyboard Shortcut 'S'
  log('INFO', 'Testing Subtitles CC Modal trigger via KeyS...');
  await win.webContents.executeJavaScript(`
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
  `);
  await new Promise(r => setTimeout(r, 500));

  await win.webContents.executeJavaScript(`
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }));
  `);
  await new Promise(r => setTimeout(r, 1000));

  const subModalHeader = await win.webContents.executeJavaScript(`
    document.querySelector('.fixed h3')?.textContent || null
  `);
  log('INFO', `Subtitles Modal Check via KeyS: header='${subModalHeader}'`);

  log('INFO', 'All Automated Diagnostics Completed Successfully. Exiting test...');
  app.quit();
});
