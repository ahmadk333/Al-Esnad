const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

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

const ALLOWED_UPDATE_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com',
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
let activeDistDir = DIST_DIR;
let activeLiveVersion = '';
let pendingBundleUpdate = null; // { version, url, size }
let downloadedBundleReady = false; // true after zip downloaded (before extract/apply)

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function isValidSemver(v) {
  return /^\d+\.\d+\.\d+/.test(String(v || '').trim().replace(/^v/i, ''));
}

function getLiveDistDir() {
  return path.join(app.getPath('userData'), 'live-dist');
}

function getLiveDistMetaPath() {
  return path.join(app.getPath('userData'), 'live-dist-meta.json');
}

function getLiveBundleZipPath() {
  return path.join(app.getPath('userData'), 'app-bundle-update.zip');
}

function getLiveStagingDir() {
  return path.join(app.getPath('userData'), 'live-dist-staging');
}

function getEffectiveVersion() {
  return activeLiveVersion || app.getVersion();
}

function resolveInitialActiveDist() {
  try {
    const metaPath = getLiveDistMetaPath();
    const liveDir = getLiveDistDir();
    if (!fs.existsSync(metaPath) || !fs.existsSync(path.join(liveDir, 'index.html'))) {
      activeDistDir = DIST_DIR;
      activeLiveVersion = '';
      return;
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta && isValidSemver(meta.version) && compareSemver(meta.version, app.getVersion()) > 0) {
      activeDistDir = liveDir;
      activeLiveVersion = String(meta.version).replace(/^v/i, '');
      return;
    }
    // Base installer is newer or equal — serve built-in dist/
    activeDistDir = DIST_DIR;
    activeLiveVersion = '';
  } catch {
    activeDistDir = DIST_DIR;
    activeLiveVersion = '';
  }
}

function isAllowedUpdateUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' && ALLOWED_UPDATE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function httpsGetJson(urlString, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUpdateUrl(urlString)) {
      reject(new Error('Blocked unsafe update URL.'));
      return;
    }
    const req = https.get(
      urlString,
      {
        headers: {
          'User-Agent': 'Al-Esnad-Desktop-Updater',
          Accept: 'application/vnd.github+json',
        },
        timeout: 15000,
      },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('Too many redirects while checking updates.'));
            return;
          }
          const nextUrl = new URL(res.headers.location, urlString).toString();
          resolve(httpsGetJson(nextUrl, redirectsLeft - 1));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) {
            req.destroy(new Error('Update response too large.'));
          }
        });
        res.on('end', () => {
          if (code < 200 || code >= 300) {
            reject(new Error(`HTTP ${code} from update server.`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('Invalid update metadata received.'));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Update check timed out (network).')));
    req.on('error', reject);
  });
}

function downloadFileWithProgress(urlString, destPath, expectedSize, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUpdateUrl(urlString)) {
      reject(new Error('Blocked unsafe download URL.'));
      return;
    }
    const req = https.get(
      urlString,
      {
        headers: {
          'User-Agent': 'Al-Esnad-Desktop-Updater',
          Accept: 'application/octet-stream',
        },
        timeout: 60000,
      },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('Too many redirects while downloading update.'));
            return;
          }
          const nextUrl = new URL(res.headers.location, urlString).toString();
          resolve(downloadFileWithProgress(nextUrl, destPath, expectedSize, onProgress, redirectsLeft - 1));
          return;
        }
        if (code < 200 || code >= 300) {
          res.resume();
          reject(new Error(`HTTP ${code} while downloading update bundle.`));
          return;
        }
        const total = Number(res.headers['content-length']) || Number(expectedSize) || 0;
        let received = 0;
        let lastPct = -1;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const out = fs.createWriteStream(destPath);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (total > 0) {
            const pct = Math.min(99, Math.round((received / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress(pct);
            }
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            onProgress(100);
            resolve();
          });
        });
        out.on('error', (err) => {
          try {
            fs.unlinkSync(destPath);
          } catch {
            // ignore
          }
          reject(err);
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Update download timed out (network).')));
    req.on('error', reject);
  });
}

function extractZipArchive(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    fs.rmSync(destDir, { recursive: true, force: true });
    fs.mkdirSync(destDir, { recursive: true });

    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Expand-Archive -LiteralPath $env:ALESNAD_ZIP -DestinationPath $env:ALESNAD_DEST -Force',
        ],
        {
          env: {
            ...process.env,
            ALESNAD_ZIP: zipPath,
            ALESNAD_DEST: destDir,
          },
          timeout: 60000,
          windowsHide: true,
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
      return;
    }

    execFile('unzip', ['-o', '-q', zipPath, '-d', destDir], { timeout: 60000 }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function applyLiveBundleFromZip(version) {
  const zipPath = getLiveBundleZipPath();
  const stagingDir = getLiveStagingDir();
  const liveDir = getLiveDistDir();
  const prevDir = path.join(app.getPath('userData'), 'live-dist-prev');

  await extractZipArchive(zipPath, stagingDir);

  let sourceRoot = stagingDir;
  if (!fs.existsSync(path.join(sourceRoot, 'index.html'))) {
    const nested = path.join(stagingDir, 'dist');
    if (fs.existsSync(path.join(nested, 'index.html'))) {
      sourceRoot = nested;
    } else {
      throw new Error('Downloaded update bundle is missing index.html.');
    }
  }

  fs.rmSync(prevDir, { recursive: true, force: true });
  if (fs.existsSync(liveDir)) {
    fs.renameSync(liveDir, prevDir);
  }
  try {
    fs.renameSync(sourceRoot, liveDir);
  } catch (err) {
    // Fallback copy if needed
    fs.cpSync(sourceRoot, liveDir, { recursive: true });
    if (err && fs.existsSync(path.join(liveDir, 'index.html'))) {
      // ok
    }
  }
  fs.rmSync(prevDir, { recursive: true, force: true });
  fs.rmSync(stagingDir, { recursive: true, force: true });
  try {
    fs.unlinkSync(zipPath);
  } catch {
    // ignore
  }

  const cleanVer = String(version || '').replace(/^v/i, '');
  fs.writeFileSync(
    getLiveDistMetaPath(),
    JSON.stringify({ version: cleanVer, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  activeDistDir = liveDir;
  activeLiveVersion = cleanVer;
  pendingBundleUpdate = null;
  downloadedBundleReady = false;
  updateDownloadedReady = false;

  sendUpdateStatus({ status: 'installing', version: cleanVer });
  buildAppMenu();

  // Reload directly INSIDE the exact same open window — never closes, stays signed in!
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reloadIgnoringCache();
    }
  }, 450);
}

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
      currentVersion: getEffectiveVersion(),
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
  if (!isManual && (isCheckingUpdate || isDownloadingUpdate || updateDownloadedReady || downloadedBundleReady)) {
    return;
  }
  manualUpdateCheck = Boolean(isManual);

  const cfg = readUpdateConfig();
  if (!app.isPackaged && !cfg) {
    if (isManual) {
      sendUpdateStatus({ status: 'unconfigured' });
    }
    manualUpdateCheck = false;
    return;
  }

  // Prefer live in-window bundle update (app-bundle.zip) from GitHub Releases so window NEVER closes!
  if (cfg) {
    try {
      isCheckingUpdate = true;
      if (isManual) {
        sendUpdateStatus({ status: 'checking' });
      }
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/releases/latest`;
      const release = await httpsGetJson(apiUrl);
      isCheckingUpdate = false;
      lastUpdateCheckAt = Date.now();

      const tagName = release && release.tag_name ? String(release.tag_name) : '';
      const latestVer = tagName.replace(/^v/i, '').trim();
      const assets = release && Array.isArray(release.assets) ? release.assets : [];
      const bundleAsset = assets.find((a) => a && a.name === 'app-bundle.zip' && typeof a.browser_download_url === 'string');

      if (isValidSemver(latestVer) && compareSemver(latestVer, getEffectiveVersion()) <= 0) {
        pendingBundleUpdate = null;
        if (isManual) {
          sendUpdateStatus({ status: 'not-available' });
        }
        manualUpdateCheck = false;
        return;
      }

      if (isValidSemver(latestVer) && bundleAsset) {
        pendingBundleUpdate = {
          version: latestVer,
          url: bundleAsset.browser_download_url,
          size: Number(bundleAsset.size) || 0,
        };
        sendUpdateStatus({ status: 'available', version: latestVer });
        manualUpdateCheck = false;
        return;
      }
      // If release exists without app-bundle.zip (older release), fall through to electron-updater
    } catch (err) {
      isCheckingUpdate = false;
      if (isManual) {
        sendUpdateStatus({
          status: 'error',
          message: formatUpdaterError(err),
        });
      }
      manualUpdateCheck = false;
      return;
    }
  }

  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    if (isManual) {
      sendUpdateStatus({
        status: 'error',
        message: 'This release does not include a live update bundle yet. Push a new update to GitHub to enable in-window updates.',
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

async function performBundleDownload(applyImmediately) {
  if (!pendingBundleUpdate) return;
  const target = pendingBundleUpdate;
  isDownloadingUpdate = true;
  sendUpdateStatus({ status: 'downloading', version: target.version, percent: 0 });
  try {
    await downloadFileWithProgress(
      target.url,
      getLiveBundleZipPath(),
      target.size,
      (percent) => {
        sendUpdateStatus({ status: 'downloading', version: target.version, percent });
      }
    );
    isDownloadingUpdate = false;
    if (applyImmediately) {
      await applyLiveBundleFromZip(target.version);
    } else {
      downloadedBundleReady = true;
      sendUpdateStatus({ status: 'downloaded', version: target.version });
    }
  } catch (err) {
    isDownloadingUpdate = false;
    manualUpdateCheck = true;
    sendUpdateStatus({
      status: 'error',
      message: formatUpdaterError(err),
    });
    manualUpdateCheck = false;
  }
}

function registerUpdaterIpc() {
  ipcMain.handle('auth:should-restore-session', () => {
    if (startupAuthConsumed) {
      // Keep session alive across in-app reloads (Ctrl+R or live update) while the window stays open
      return true;
    }
    startupAuthConsumed = true;
    return restoredFromUpdate;
  });

  ipcMain.handle('updater:get-version', () => getEffectiveVersion());
  ipcMain.handle('updater:check', async () => {
    await triggerUpdateCheck(true);
  });
  ipcMain.handle('updater:download', async () => {
    if (pendingBundleUpdate) {
      await performBundleDownload(false);
      return;
    }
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
    if (pendingBundleUpdate) {
      if (downloadedBundleReady) {
        try {
          await applyLiveBundleFromZip(pendingBundleUpdate.version);
        } catch (err) {
          manualUpdateCheck = true;
          sendUpdateStatus({ status: 'error', message: formatUpdaterError(err) });
          manualUpdateCheck = false;
        }
        return;
      }
      await performBundleDownload(true);
      return;
    }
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
  ipcMain.handle('updater:install', async () => {
    if (pendingBundleUpdate && downloadedBundleReady) {
      try {
        await applyLiveBundleFromZip(pendingBundleUpdate.version);
      } catch (err) {
        manualUpdateCheck = true;
        sendUpdateStatus({ status: 'error', message: formatUpdaterError(err) });
        manualUpdateCheck = false;
      }
      return;
    }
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
  const server = http.createServer((req, res) => {
    const distRoot = path.resolve(activeDistDir);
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
    const headers = { 'Content-Type': contentType };
    if (ext === '.html' || ext === '.json' || ext === '.webmanifest') {
      headers['Cache-Control'] = 'no-store, must-revalidate';
    }

    fs.readFile(targetFile, (err, content) => {
      if (err) {
        res.writeHead(500);
        res.end('Internal Server Error');
        return;
      }
      res.writeHead(200, headers);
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
          label: `Version ${getEffectiveVersion()}`,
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
  resolveInitialActiveDist();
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
