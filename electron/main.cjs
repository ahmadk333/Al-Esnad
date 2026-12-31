const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const APP_TITLE = 'Al Esnad Transportation';
const PREFERRED_PORT = 4173;
const DIST_DIR = path.join(__dirname, '..', 'dist');
const ICON_PATH =
  process.platform === 'win32'
    ? path.join(__dirname, 'icon.ico')
    : path.join(DIST_DIR, 'pwa-512x512.png');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const AUTH_POPUP_HOSTS = new Set([
  'accounts.google.com',
  'starlit-union-b3x0l.firebaseapp.com',
  'apis.google.com',
]);

let mainWindow = null;
let localServer = null;
let updaterReady = false;
let manualUpdateCheck = false;
let isCheckingUpdate = false;
let isDownloadingUpdate = false;
let updateDownloadedReady = false;
let installAfterDownload = false;
let lastUpdateCheckAt = 0;
let restoredFromUpdate = false;
let startupAuthConsumed = false;

function getUpdateFlagPath() {
  return path.join(app.getPath('userData'), 'updating-restart.flag');
}

function readAndClearUpdateFlag() {
  try {
    const flagPath = getUpdateFlagPath();
    if (fs.existsSync(flagPath)) {
      fs.unlinkSync(flagPath);
      return true;
    }
  } catch {
    // Ignore flag errors
  }
  return false;
}

function writeUpdateRestartFlag() {
  try {
    const flagPath = getUpdateFlagPath();
    fs.mkdirSync(path.dirname(flagPath), { recursive: true });
    fs.writeFileSync(flagPath, new Date().toISOString(), 'utf8');
  } catch {
    // Ignore flag errors
  }
}

function performSilentInstallAndRestart() {
  if (!autoUpdater || !updaterReady) return;
  writeUpdateRestartFlag();
  autoUpdater.quitAndInstall(true, true);
}

function readUpdateConfig() {
  try {
    const cfgPath = path.join(__dirname, 'update-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (
      parsed &&
      typeof parsed.owner === 'string' &&
      parsed.owner.trim() &&
      typeof parsed.repo === 'string' &&
      parsed.repo.trim()
    ) {
      return {
        provider: 'github',
        owner: parsed.owner.trim(),
        repo: parsed.repo.trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status', {
      ...payload,
      currentVersion: app.getVersion(),
      manual: manualUpdateCheck,
    });
  }
}

function formatUpdaterError(err) {
  const raw = err && err.message ? String(err.message) : '';
  const lower = raw.toLowerCase();
  if (lower.includes('enotfound') || lower.includes('econnrefused') || lower.includes('err_internet_disconnected') || lower.includes('etimedout') || lower.includes('network')) {
    return 'No internet connection. Please check your internet and try again.';
  }
  if (lower.includes('404') || lower.includes('cannot find latest.yml') || lower.includes('no published versions')) {
    return 'No published release found on GitHub yet. Make sure the repo is Public and the Release is published (not Draft).';
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('406')) {
    return 'GitHub blocked the update check. Make sure your repository visibility is set to Public.';
  }
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
  return clean || 'Could not check for updates. Please try again.';
}

function initAutoUpdater() {
  if (!autoUpdater || updaterReady) return;
  const cfg = readUpdateConfig();
  const hasAppUpdateYml = fs.existsSync(path.join(process.resourcesPath || '', 'app-update.yml'));

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  if (cfg) {
    autoUpdater.setFeedURL(cfg);
  }

  if (!cfg && !hasAppUpdateYml) {
    // No release repository configured yet; stay quiet on startup.
    return;
  }

  updaterReady = true;

  autoUpdater.on('checking-for-update', () => {
    isCheckingUpdate = true;
    sendUpdateStatus({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    isCheckingUpdate = false;
    lastUpdateCheckAt = Date.now();
    sendUpdateStatus({
      status: 'available',
      version: info && info.version ? String(info.version) : '',
    });
  });

  autoUpdater.on('update-not-available', () => {
    isCheckingUpdate = false;
    lastUpdateCheckAt = Date.now();
    if (manualUpdateCheck) {
      sendUpdateStatus({ status: 'not-available' });
    }
    manualUpdateCheck = false;
  });

  autoUpdater.on('download-progress', (progress) => {
    isDownloadingUpdate = true;
    sendUpdateStatus({
      status: 'downloading',
      percent: Math.round(Number(progress && progress.percent) || 0),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    isCheckingUpdate = false;
    isDownloadingUpdate = false;
    updateDownloadedReady = true;
    manualUpdateCheck = false;
    const version = info && info.version ? String(info.version) : '';
    if (installAfterDownload) {
      installAfterDownload = false;
      sendUpdateStatus({ status: 'installing', version });
      setTimeout(() => {
        performSilentInstallAndRestart();
      }, 1200);
      return;
    }
    sendUpdateStatus({ status: 'downloaded', version });
  });

  autoUpdater.on('error', (err) => {
    isCheckingUpdate = false;
    isDownloadingUpdate = false;
    installAfterDownload = false;
    if (manualUpdateCheck) {
      sendUpdateStatus({
        status: 'error',
        message: formatUpdaterError(err),
      });
    }
    manualUpdateCheck = false;
  });
}

async function triggerUpdateCheck(isManual) {
  if (!isManual && (isCheckingUpdate || isDownloadingUpdate || updateDownloadedReady)) {
    return;
  }
  manualUpdateCheck = Boolean(isManual);
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    if (isManual) {
      sendUpdateStatus({
        status: 'error',
        message: 'Auto-update only works with the installed Setup version, not the Portable EXE.',
      });
    }
    manualUpdateCheck = false;
    return;
  }
  if (!app.isPackaged || !autoUpdater) {
    if (isManual) {
      sendUpdateStatus({ status: 'unconfigured' });
    }
    manualUpdateCheck = false;
    return;
  }
  initAutoUpdater();
  if (!updaterReady) {
    if (isManual) {
      sendUpdateStatus({ status: 'unconfigured' });
    }
    manualUpdateCheck = false;
    return;
  }
  try {
    isCheckingUpdate = true;
    await autoUpdater.checkForUpdates();
  } catch (err) {
    isCheckingUpdate = false;
    if (isManual) {
      sendUpdateStatus({
        status: 'error',
        message: formatUpdaterError(err),
      });
    }
    manualUpdateCheck = false;
  }
}

function registerUpdaterIpc() {
  ipcMain.handle('auth:should-restore-session', () => {
    if (startupAuthConsumed) {
      // Keep session alive across in-app reloads (Ctrl+R) while the window stays open
      return true;
    }
    startupAuthConsumed = true;
    return restoredFromUpdate;
  });

  ipcMain.handle('updater:get-version', () => app.getVersion());
  ipcMain.handle('updater:check', async () => {
    await triggerUpdateCheck(true);
  });
  ipcMain.handle('updater:download', async () => {
    if (!autoUpdater || !updaterReady) return;
    try {
      installAfterDownload = false;
      isDownloadingUpdate = true;
      await autoUpdater.downloadUpdate();
    } catch (err) {
      isDownloadingUpdate = false;
      manualUpdateCheck = true;
      sendUpdateStatus({
        status: 'error',
        message: formatUpdaterError(err),
      });
      manualUpdateCheck = false;
    }
  });
  ipcMain.handle('updater:download-and-install', async () => {
    if (!autoUpdater || !updaterReady) return;
    if (updateDownloadedReady) {
      sendUpdateStatus({ status: 'installing' });
      setTimeout(() => performSilentInstallAndRestart(), 600);
      return;
    }
    try {
      installAfterDownload = true;
      isDownloadingUpdate = true;
      sendUpdateStatus({ status: 'downloading', percent: 0 });
      await autoUpdater.downloadUpdate();
    } catch (err) {
      installAfterDownload = false;
      isDownloadingUpdate = false;
      manualUpdateCheck = true;
      sendUpdateStatus({
        status: 'error',
        message: formatUpdaterError(err),
      });
      manualUpdateCheck = false;
    }
  });
  ipcMain.handle('updater:install', () => {
    if (!autoUpdater || !updaterReady) return;
    sendUpdateStatus({ status: 'installing' });
    setTimeout(() => performSilentInstallAndRestart(), 600);
  });

  ipcMain.handle('print:save-pdf', async (_event, options) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Window is not available.' };
    }
    try {
      const opts = options && typeof options === 'object' ? options : {};
      const rawTitle = typeof opts.title === 'string' && opts.title.trim() ? opts.title.trim() : 'Al-Esnad-Report';
      const safeName = rawTitle.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-').replace(/-+/g, '-').slice(0, 80);
      const dateStr = new Date().toISOString().slice(0, 10);

      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save as PDF',
        defaultPath: path.join(app.getPath('documents'), `${safeName}-${dateStr}.pdf`),
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });

      if (canceled || !filePath) {
        return { ok: false, cancelled: true };
      }

      const pdfData = await mainWindow.webContents.printToPDF({
        printBackground: true,
        landscape: Boolean(opts.landscape),
        pageSize: opts.paperSize === 'Letter' ? 'Letter' : 'A4',
        preferCSSPageSize: false,
        margins: {
          top: 0.4,
          bottom: 0.4,
          left: 0.47,
          right: 0.47,
        },
      });

      fs.writeFileSync(filePath, pdfData);
      return { ok: true, filePath };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? String(err.message) : 'Failed to save PDF.',
      };
    }
  });
}

function createStaticServer() {
  const distRoot = path.resolve(DIST_DIR);

  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0].split('#')[0];
    let safeRelPath;
    try {
      safeRelPath = decodeURIComponent(reqUrl);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    if (safeRelPath === '/' || safeRelPath === '') {
      safeRelPath = '/index.html';
    }

    const candidate = path.resolve(distRoot, `.${safeRelPath}`);
    const isInsideDist = candidate === distRoot || candidate.startsWith(distRoot + path.sep);

    if (!isInsideDist) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let targetFile = candidate;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      const ext = path.extname(targetFile);
      if (ext) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      targetFile = path.join(distRoot, 'index.html');
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(targetFile, (err, content) => {
      if (err) {
        res.writeHead(500);
        res.end('Internal Server Error');
        return;
      }
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port });
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function isAllowedAuthPopup(urlString) {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' && AUTH_POPUP_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function isSafeExternalUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print Page',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              void mainWindow.webContents.executeJavaScript(
                "window.dispatchEvent(new CustomEvent('al-esnad-open-print-preview'))"
              );
            }
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            void triggerUpdateCheck(true);
          },
        },
        { type: 'separator' },
        {
          label: `Version ${app.getVersion()}`,
          enabled: false,
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('Production build not found in dist/. Run "npm run build" first.');
  }

  const started = await createStaticServer();
  localServer = started.server;
  const startUrl = `http://127.0.0.1:${started.port}/`;

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: APP_TITLE,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: '#1E2430',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAuthPopup(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          title: `${APP_TITLE} — Sign In`,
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

  mainWindow.on('focus', () => {
    // Re-check quietly when user switches back to the app after >2 min
    if (Date.now() - lastUpdateCheckAt > 2 * 60 * 1000) {
      void triggerUpdateCheck(false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(startUrl);
}

app.setName(APP_TITLE);
// Prevents corrupted rainbow/blocky PNG downscaling on certain Windows GPUs/drivers.
app.commandLine.appendSwitch('disable-gpu-rasterization');

app.whenReady().then(async () => {
  restoredFromUpdate = readAndClearUpdateFlag();
  registerUpdaterIpc();
  buildAppMenu();
  await createMainWindow();

  // Quietly check for updates shortly after launch and every 5 minutes while open
  setTimeout(() => {
    void triggerUpdateCheck(false);
  }, 5000);
  setInterval(() => {
    void triggerUpdateCheck(false);
  }, 5 * 60 * 1000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (localServer) {
    localServer.close();
    localServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
