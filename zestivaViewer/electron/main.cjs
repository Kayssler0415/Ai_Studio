const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');

// Camera RAW formats (Canon CRW/CR2/CR3, Sony ARW, Nikon NEF, DNG, Fuji RAF, Olympus ORF, Panasonic RW2, etc.)
const RAW_EXTENSIONS = new Set([
  '.raw', '.crw', '.cr2', '.cr3', '.nef', '.arw', '.dng', '.raf', '.orf', '.rw2', '.pef', '.srw'
]);

// Supported image extensions
const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.bmp', '.ico',
  '.psd', '.heic', '.heif', '.avif',
  ...RAW_EXTENSIONS,
]);

// Register custom scheme privileges before app.whenReady()
if (protocol && typeof protocol.registerSchemesAsPrivileged === 'function') {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'zestive-raw',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        bypassCSP: true,
      },
    },
  ]);
}

function isImageFilePath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const cleaned = filePath.trim().replace(/^["']|["']$/g, '');
  const ext = path.extname(cleaned).toLowerCase();
  return IMAGE_EXTENSIONS.has(ext);
}

function normalizeArgToPath(rawArg, workingDirectory) {
  if (!rawArg || typeof rawArg !== 'string') return null;
  let cleaned = rawArg.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return null;

  if (cleaned.toLowerCase().startsWith('file://')) {
    try {
      cleaned = fileURLToPath(cleaned);
    } catch (e) {
      return null;
    }
  }

  if (path.isAbsolute(cleaned)) {
    return path.normalize(cleaned);
  }
  return workingDirectory ? path.resolve(workingDirectory, cleaned) : path.resolve(cleaned);
}

// Extract target image path from CLI argv (handles quoted paths, unquoted paths with spaces, and file:// URLs)
function getImagePathFromArgs(argv, workingDirectory) {
  if (!argv || !Array.isArray(argv)) return null;

  // Filter out executable (index 0) and Electron/Chromium flags
  const nonFlagArgs = [];
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg || typeof arg !== 'string') continue;
    if (arg.startsWith('--') || arg === '.' || arg === './') continue;
    nonFlagArgs.push(arg);
  }

  // 1. Direct match on individual arguments (normal quoted "%1" case)
  for (const arg of nonFlagArgs) {
    if (isImageFilePath(arg)) {
      const resolved = normalizeArgToPath(arg, workingDirectory);
      if (resolved) {
        try {
          if (fs.existsSync(resolved)) {
            return resolved;
          }
        } catch (e) {}
      }
    }
  }

  // 2. Fallback: Reconstruct unquoted path split by spaces across consecutive args
  for (let start = 0; start < nonFlagArgs.length; start++) {
    for (let end = start + 1; end < nonFlagArgs.length; end++) {
      const candidate = nonFlagArgs.slice(start, end + 1).join(' ');
      if (isImageFilePath(candidate)) {
        const resolved = normalizeArgToPath(candidate, workingDirectory);
        if (resolved) {
          try {
            if (fs.existsSync(resolved)) {
              return resolved;
            }
          } catch (e) {}
        }
      }
    }
  }

  // 3. Final fallback: If an absolute image path was passed but fs.existsSync check failed (e.g. cloud placeholder)
  for (const arg of nonFlagArgs) {
    if (isImageFilePath(arg)) {
      const resolved = normalizeArgToPath(arg, workingDirectory);
      if (resolved && path.isAbsolute(resolved)) {
        return resolved;
      }
    }
  }

  return null;
}

// Detect available drives / volumes (Windows C:~Z: & Mac /Volumes & Root)
function getWindowsDrives() {
  const drives = [];
  if (process.platform === 'win32') {
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    for (const letter of letters) {
      const drivePath = `${letter}:\\`;
      try {
        if (fs.existsSync(drivePath)) {
          drives.push({
            id: `drive_${letter.toLowerCase()}`,
            name: `${letter}: 드라이브`,
            path: drivePath,
            iconType: 'drive',
          });
        }
      } catch (e) {
        // Drive not accessible or permission denied
      }
    }
  } else {
    // macOS / Linux volume detection
    drives.push({
      id: 'root',
      name: 'Macintosh HD (/)',
      path: '/',
      iconType: 'drive',
    });
    try {
      const homePath = os.homedir();
      drives.push({
        id: 'home_dir',
        name: `홈 (${path.basename(homePath)})`,
        path: homePath,
        iconType: 'folder',
      });
      if (fs.existsSync('/Volumes')) {
        const volumes = fs.readdirSync('/Volumes');
        for (const vol of volumes) {
          if (vol.startsWith('.')) continue;
          drives.push({
            id: `vol_${vol}`,
            name: `${vol} (외장/볼륨)`,
            path: path.join('/Volumes', vol),
            iconType: 'drive',
          });
        }
      }
    } catch (err) {}
  }
  return drives;
}

function getFormatFromExt(ext) {
  const upper = ext.toUpperCase().replace('.', '');
  if (['JPG', 'JPEG'].includes(upper)) return 'JPG';
  if (upper === 'PNG') return 'PNG';
  if (upper === 'WEBP') return 'WEBP';
  if (['HEIC', 'HEIF'].includes(upper)) return 'HEIC';
  if (['RAW', 'CRW', 'CR2', 'CR3', 'NEF', 'ARW', 'DNG', 'RAF', 'ORF', 'RW2', 'PEF', 'SRW'].includes(upper)) return 'RAW';
  if (upper === 'PSD') return 'PSD';
  if (upper === 'GIF') return 'GIF';
  if (upper === 'SVG') return 'SVG';
  return 'JPG';
}

// JPEG marker-aware boundary finder (handles nested APP1 EXIF thumbnails cleanly)
function findJpegEnd(buf, start) {
  if (start + 4 >= buf.length || buf[start] !== 0xff || buf[start + 1] !== 0xd8 || buf[start + 2] !== 0xff) {
    return -1;
  }
  const firstMarker = buf[start + 3];
  const validFirst =
    (firstMarker >= 0xe0 && firstMarker <= 0xef) ||
    firstMarker === 0xdb ||
    firstMarker === 0xc4 ||
    firstMarker === 0xc0 ||
    firstMarker === 0xc1 ||
    firstMarker === 0xc2 ||
    firstMarker === 0xdd ||
    firstMarker === 0xfe;
  if (!validFirst) return -1;

  let pos = start + 2;
  let sawSOF = false;
  let sawSOS = false;

  while (pos < buf.length) {
    if (sawSOS) {
      const nextFf = buf.indexOf(0xff, pos);
      if (nextFf === -1) return -1;
      pos = nextFf;
    }
    if (buf[pos] !== 0xff) {
      return -1;
    }
    while (pos < buf.length && buf[pos] === 0xff) {
      pos++;
    }
    if (pos >= buf.length) return -1;
    const marker = buf[pos++];

    if (marker === 0x00) {
      continue;
    }
    if (marker === 0xd9) {
      return sawSOF ? pos : -1;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }

    sawSOS = false;
    if (pos + 2 > buf.length) return -1;
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) return -1;

    if (
      marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3 ||
      marker === 0xc5 || marker === 0xc6 || marker === 0xc7 ||
      marker === 0xc9 || marker === 0xca || marker === 0xcb ||
      marker === 0xcd || marker === 0xce || marker === 0xcf
    ) {
      sawSOF = true;
    } else if (marker === 0xda) {
      sawSOS = true;
    }
    pos += segLen;
  }
  return -1;
}

// Extract the largest embedded JPEG preview from Canon CRW/CR2/CR3, Sony ARW, NEF, DNG, etc.
function extractLargestEmbeddedJpeg(buf) {
  let bestStart = -1;
  let bestEnd = -1;
  let bestSize = 0;

  let idx = 0;
  while (idx < buf.length - 4) {
    const found = buf.indexOf(0xff, idx);
    if (found === -1 || found + 4 >= buf.length) break;
    if (buf[found + 1] === 0xd8 && buf[found + 2] === 0xff) {
      const end = findJpegEnd(buf, found);
      if (end > found) {
        const size = end - found;
        if (size > bestSize) {
          bestSize = size;
          bestStart = found;
          bestEnd = end;
        }
        idx = end;
        continue;
      }
    }
    idx = found + 1;
  }

  if (bestStart !== -1 && bestSize >= 2048) {
    return buf.subarray(bestStart, bestEnd);
  }
  return null;
}

const pendingRawExtractions = new Map();

function convertWithMacSips(sourcePath, outputPath) {
  return new Promise((resolve) => {
    execFile(
      'sips',
      ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', sourcePath, '--out', outputPath],
      { timeout: 15000 },
      async (err) => {
        if (err) {
          resolve(null);
          return;
        }
        try {
          const data = await fs.promises.readFile(outputPath);
          resolve(data);
        } catch {
          resolve(null);
        }
      }
    );
  });
}

async function getRawPreviewBuffer(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const stats = await fs.promises.stat(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const cacheDir = path.join(app.getPath('temp'), 'zestive-raw-cache');
  const cacheKey = crypto
    .createHash('md5')
    .update(`${filePath}:${stats.mtimeMs}:${stats.size}`)
    .digest('hex');
  const cacheFile = path.join(cacheDir, `${cacheKey}.jpg`);

  try {
    if (fs.existsSync(cacheFile)) {
      return await fs.promises.readFile(cacheFile);
    }
  } catch {}

  if (pendingRawExtractions.has(cacheKey)) {
    return pendingRawExtractions.get(cacheKey);
  }

  const task = (async () => {
    try {
      await fs.promises.mkdir(cacheDir, { recursive: true });

      // 1. Fast cross-platform embedded JPEG extraction (Canon CRW/CR2/CR3, Sony ARW, NEF, DNG, etc.)
      if (RAW_EXTENSIONS.has(ext)) {
        const rawBuf = await fs.promises.readFile(filePath);
        const embedded = extractLargestEmbeddedJpeg(rawBuf);
        if (embedded && embedded.length >= 4096) {
          fs.promises.writeFile(cacheFile, embedded).catch(() => {});
          return embedded;
        }
      }

      // 2. macOS native CoreImage fallback (handles headerless RAW, HEIC, HEIF, etc.)
      if (process.platform === 'darwin') {
        const sipsBuf = await convertWithMacSips(filePath, cacheFile);
        if (sipsBuf && sipsBuf.length > 0) {
          return sipsBuf;
        }
      }

      return null;
    } catch (err) {
      console.error('RAW preview extraction error:', err);
      return null;
    } finally {
      pendingRawExtractions.delete(cacheKey);
    }
  })();

  pendingRawExtractions.set(cacheKey, task);
  return task;
}

let mainWindow = null;
let pendingFileToOpen = getImagePathFromArgs(process.argv, process.cwd());
const APP_ICON_PATH = path.join(__dirname, '../public/assets/aistudio/iconViewer_6848c1c7.png');

app.setName('Zestive Viewer');

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (process.platform === 'darwin') {
    app.focus({ steal: true });
  }
  mainWindow.webContents.focus();
}

// Single Instance Lock: Ensure only one Zestive Viewer instance runs, and second clicks activate the window
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      focusMainWindow();

      const filePath = getImagePathFromArgs(commandLine, workingDirectory);
      if (filePath) {
        if (mainWindow.webContents.isLoading()) {
          pendingFileToOpen = filePath;
        } else {
          mainWindow.webContents.send('open-external-file', filePath);
        }
      }
    }
  });

  // macOS File Association (Finder double click / Open With)
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (!mainWindow || mainWindow.isDestroyed()) {
      pendingFileToOpen = filePath;
      if (app.isReady()) {
        createWindow();
      }
      return;
    }
    focusMainWindow();
    if (mainWindow.webContents.isLoading()) {
      pendingFileToOpen = filePath;
    } else {
      mainWindow.webContents.send('open-external-file', filePath);
    }
  });

  function createWindow() {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 800,
      minWidth: 900,
      minHeight: 600,
      title: 'Zestive Viewer - 초고속 맥 & 윈도우 이미지 뷰어 스튜디오',
      icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
      backgroundColor: '#121212',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: false, // Allows file:// protocol to load local drive images directly without CORS
        preload: path.join(__dirname, 'preload.cjs'),
      },
    });

    Menu.setApplicationMenu(null);

    const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';
    if (isDev) {
      mainWindow.loadURL('http://localhost:3000');
    } else {
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    mainWindow.once('ready-to-show', () => {
      focusMainWindow();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }

  // IPC Handlers for real Windows/macOS filesystem operations
  ipcMain.handle('get-initial-file', () => {
    const file = pendingFileToOpen;
    pendingFileToOpen = null;
    return file;
  });

  ipcMain.handle('window-minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.handle('window-toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.handle('window-close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.handle('get-desktop-path', () => {
    return app.getPath('desktop');
  });

  ipcMain.handle('get-special-paths', () => {
    return {
      desktop: app.getPath('desktop'),
      pictures: app.getPath('pictures'),
      downloads: app.getPath('downloads'),
      documents: app.getPath('documents'),
      home: app.getPath('home'),
    };
  });

  ipcMain.handle('get-drives', () => {
    return getWindowsDrives();
  });

  ipcMain.handle('read-dir', async (event, dirPath) => {
    try {
      if (!fs.existsSync(dirPath)) {
        return { success: false, error: '경로를 찾을 수 없습니다.' };
      }

      const dirents = await fs.promises.readdir(dirPath, { withFileTypes: true });
      const items = [];

      // Up directory (..)
      const parentDir = path.dirname(dirPath);
      if (parentDir && parentDir !== dirPath) {
        items.push({
          id: 'up_dir',
          name: '..',
          extension: '',
          format: 'FOLDER',
          isDirectory: true,
          sizeBytes: 0,
          modifiedAt: '',
          url: '',
          path: parentDir,
        });
      }

      for (const ent of dirents) {
        const fullPath = path.join(dirPath, ent.name);
        
        if (ent.isDirectory()) {
          // Skip hidden/system folders
          if (ent.name.startsWith('$') || ent.name.startsWith('.')) continue;

          items.push({
            id: `dir_${ent.name}`,
            name: ent.name,
            extension: '',
            format: 'FOLDER',
            isDirectory: true,
            sizeBytes: 0,
            modifiedAt: '',
            url: '',
            path: fullPath,
          });
        } else if (ent.isFile()) {
          const ext = path.extname(ent.name).toLowerCase();
          if (IMAGE_EXTENSIONS.has(ext)) {
            let sizeBytes = 0;
            let modifiedAt = '';
            try {
              const stats = fs.statSync(fullPath);
              sizeBytes = stats.size;
              const m = stats.mtime;
              modifiedAt = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')} ${String(m.getHours()).padStart(2, '0')}:${String(m.getMinutes()).padStart(2, '0')}`;
            } catch (e) {}

            const needsRawDecode =
              RAW_EXTENSIONS.has(ext) ||
              (process.platform === 'darwin' && (ext === '.heic' || ext === '.heif'));
            const fileUrl = needsRawDecode
              ? `zestive-raw://preview/image.jpg?path=${encodeURIComponent(fullPath)}`
              : pathToFileURL(fullPath).href;

            items.push({
              id: `file_${ent.name}`,
              name: ent.name,
              extension: ext.replace('.', ''),
              format: getFormatFromExt(ext),
              isDirectory: false,
              sizeBytes,
              modifiedAt,
              url: fileUrl,
              path: fullPath,
            });
          }
        }
      }

      return { success: true, items, path: dirPath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('read-subfolders', async (event, dirPath) => {
    try {
      if (!fs.existsSync(dirPath)) return [];
      const dirents = await fs.promises.readdir(dirPath, { withFileTypes: true });
      return dirents
        .filter(d => d.isDirectory() && !d.name.startsWith('$') && !d.name.startsWith('.'))
        .map(d => ({
          id: `folder_${path.join(dirPath, d.name)}`,
          name: d.name,
          path: path.join(dirPath, d.name),
          iconType: 'folder',
        }));
    } catch (e) {
      return [];
    }
  });

  ipcMain.handle('open-native-folder-dialog', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: '폴더 선택',
    });
    if (!result.canceled && result.filePaths.length > 0) {
      return result.filePaths[0];
    }
    return null;
  });

  ipcMain.handle('trash-file', async (event, filePath) => {
    try {
      await shell.trashItem(filePath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  app.whenReady().then(() => {
    protocol.handle('zestive-raw', async (request) => {
      try {
        const reqUrl = new URL(request.url);
        const targetPath = reqUrl.searchParams.get('path');
        const jpegBuf = await getRawPreviewBuffer(targetPath);
        if (jpegBuf) {
          return new Response(jpegBuf, {
            status: 200,
            headers: {
              'Content-Type': 'image/jpeg',
              'Cache-Control': 'public, max-age=86400',
            },
          });
        }
      } catch (err) {
        console.error('zestive-raw protocol error:', err);
      }

      const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#171717"/><text x="200" y="142" fill="#f97316" font-family="sans-serif" font-size="24" font-weight="700" text-anchor="middle">RAW</text><text x="200" y="172" fill="#737373" font-family="sans-serif" font-size="13" text-anchor="middle">미리보기 데이터가 없는 RAW 파일</text></svg>`;
      return new Response(fallbackSvg, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    });

    if (process.platform === 'darwin' && app.dock && fs.existsSync(APP_ICON_PATH)) {
      app.dock.setIcon(APP_ICON_PATH);
    }
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else focusMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
