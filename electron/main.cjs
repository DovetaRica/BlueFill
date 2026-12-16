const { app, BrowserWindow, Menu, dialog, protocol, session, shell, nativeTheme } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const APP_SCHEME = 'app';
const APP_HOST = 'bluefill';
const APP_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;
const ROOT = path.join(app.getAppPath(), 'dist');
const SMOKE_TEST = process.argv.includes('--smoke-test');

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

async function handleAppRequest(request) {
  try {
    const url = new URL(request.url);
    if (url.host !== APP_HOST) return new Response('Not found', { status: 404 });
    let pathname = decodeURIComponent(url.pathname);
    if (!pathname || pathname === '/') pathname = '/index.html';
    let filePath = path.normalize(path.join(ROOT, pathname));
    const relative = path.relative(ROOT, filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return new Response('Forbidden', { status: 403 });
    }
    try {
      const stat = await fsp.stat(filePath);
      if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
    } catch {
      if (!path.extname(pathname)) filePath = path.join(ROOT, 'index.html');
    }
    const data = await fsp.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    if (SMOKE_TEST) console.error('app protocol error', error);
    return new Response('Not found', { status: 404 });
  }
}

let mainWindow = null;
let smokeLogs = [];
let smokeDownload = null;

function setupDownloads() {
  const ses = session.defaultSession;
  let installed = false;
  ses.on('will-download', (event, item) => {
    installed = true;
    if (!mainWindow) return;
    const filename = item.getFilename() || 'bluefill-download';
    const ext = path.extname(filename).toLowerCase();
    const isProject = ext === '.json';
    if (SMOKE_TEST) {
      const autoPath = path.join(app.getPath('temp'), isProject ? 'bluefill-smoke-project.json' : 'bluefill-smoke-output.pdf');
      item.setSavePath(autoPath);
      smokeDownload = { path: autoPath, state: 'started' };
      item.once('done', (_doneEvent, state) => {
        smokeDownload.state = state;
        smokeLogs.push(`download ${state} ${autoPath}`);
      });
      return;
    }
    const savePath = dialog.showSaveDialogSync(mainWindow, {
      title: isProject ? '保存 BlueFill 工程' : '保存填写后的 PDF',
      defaultPath: path.join(app.getPath('downloads'), filename),
      filters: isProject
        ? [{ name: 'BlueFill 工程文件', extensions: ['json'] }]
        : [{ name: 'PDF 文件', extensions: ['pdf'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    });
    if (!savePath) {
      event.preventDefault();
      return;
    }
    item.setSavePath(savePath);
    item.once('done', (doneEvent, state) => {
      if (SMOKE_TEST) smokeLogs.push(`download ${state} ${savePath}`);
    });
  });
  if (SMOKE_TEST && !installed) smokeLogs.push('download handler installed');
}

async function waitFor(predicate, timeout = 12000, interval = 250) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return false;
}

async function runSmokeTest(win) {
  const timeout = setTimeout(() => {
    try {
      fs.writeFileSync(path.join(app.getPath('temp'), 'bluefill-smoke.log'), `${smokeLogs.join('\n')}\nTIMEOUT\n`);
    } catch {}
    app.exit(2);
  }, 45000);
  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2) smokeLogs.push(`[console ${level}] ${message}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    smokeLogs.push(`renderer gone: ${JSON.stringify(details)}`);
  });
  win.webContents.once('did-finish-load', async () => {
    try {
      await new Promise((resolve) => setTimeout(resolve, 2200));
      await win.webContents.executeJavaScript(`document.querySelectorAll('.sample-card')[0]?.click()`);
      await new Promise((resolve) => setTimeout(resolve, 5000));

      const coords = await win.webContents.executeJavaScript(`(() => {
        const overlay = document.querySelector('.page-overlay');
        const canvas = document.querySelector('.page-canvas');
        if (!overlay || !canvas) return null;
        const rect = overlay.getBoundingClientRect();
        const zoom = parseFloat(canvas.style.width) / 595.56;
        return { x: rect.left + 180 * zoom, y: rect.top + 240 * zoom };
      })()`);
      if (coords) {
        win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(coords.x), y: Math.round(coords.y) });
        win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(coords.x), y: Math.round(coords.y), button: 'left', clickCount: 1 });
        win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(coords.x), y: Math.round(coords.y), button: 'left', clickCount: 1 });
        await new Promise((resolve) => setTimeout(resolve, 500));
        win.webContents.insertText('李小明 / LI Xiaoming');
        await new Promise((resolve) => setTimeout(resolve, 700));
        await win.webContents.executeJavaScript(`document.querySelector('.save-button')?.click()`);
        await waitFor(() => smokeDownload && smokeDownload.state !== 'started', 15000);
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (smokeDownload?.path && fs.existsSync(smokeDownload.path)) {
          smokeLogs.push(`output ${smokeDownload.path} ${fs.statSync(smokeDownload.path).size} bytes`);
        }
      } else {
        smokeLogs.push('no page overlay found');
      }

      const summary = await win.webContents.executeJavaScript(`({
        title: document.title,
        pages: document.querySelectorAll('.page-frame').length,
        hasWorkspace: !!document.querySelector('.workspace'),
        scanText: document.querySelector('.page-scan')?.textContent || '',
        entries: document.querySelectorAll('.textbox').length,
        bodyText: document.body.innerText.slice(0, 300)
      })`);
      smokeLogs.push(`summary ${JSON.stringify(summary)}`);
      const image = await win.webContents.capturePage();
      const shotPath = path.join(app.getPath('temp'), 'bluefill-smoke.png');
      fs.writeFileSync(shotPath, image.toPNG());
      smokeLogs.push(`screenshot ${shotPath}`);
      fs.writeFileSync(path.join(app.getPath('temp'), 'bluefill-smoke.log'), `${smokeLogs.join('\n')}\nSMOKE_OK\n`);
      clearTimeout(timeout);
      app.exit(0);
    } catch (error) {
      smokeLogs.push(`smoke error ${error?.stack || error}`);
      fs.writeFileSync(path.join(app.getPath('temp'), 'bluefill-smoke.log'), `${smokeLogs.join('\n')}\nSMOKE_FAIL\n`);
      clearTimeout(timeout);
      app.exit(1);
    }
  });
}

function createWindow() {
  const iconPath = path.join(app.getAppPath(), 'electron', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 980,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#e9e4da',
    autoHideMenuBar: true,
    title: '蓝填 BlueFill',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged || SMOKE_TEST,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${APP_SCHEME}://${APP_HOST}/`)) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(APP_URL);
  if (SMOKE_TEST) runSmokeTest(mainWindow);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName('BlueFill');
  app.setAppUserModelId('com.bluefill.pdffiller');
  nativeTheme.themeSource = 'light';

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    protocol.handle(APP_SCHEME, handleAppRequest);
    setupDownloads();
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
