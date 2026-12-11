// Oholio Slides — Electron main process
'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, session, net, screen, clipboard } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const os = require('os');
const { pathToFileURL, fileURLToPath } = require('url');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const JSZip = require('jszip');

const APP_NAME = 'Oholio Slides';
app.setName(APP_NAME);
if (process.env.OHOLIO_SLIDES_USER_DATA) app.setPath('userData', process.env.OHOLIO_SLIDES_USER_DATA);
const isMac = process.platform === 'darwin';
// on the Mac the app keeps running after its window closes (tests can ask for the same on other systems)
const staysOpen = isMac || process.env.OHOLIO_SLIDES_STAY_OPEN === '1';
const SRC = path.join(__dirname, 'src');
const DECK_EXT = '.os';            // Oholio Slides presentations
const OLD_EXT = '.oslides';        // what versions before 0.7 used; still opened, and renamed to .os
const isDeckFile = (p) => /\.(os|oslides)$/i.test(String(p || ''));
const baseName = (p) => path.basename(String(p)).replace(/\.(os|oslides)$/i, '');
const AI_CONN_ERR = /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|net::ERR_|fetch failed|getaddrinfo|socket hang up|network/i;

let win = null;
let rendererReady = false;
let allowClose = false;
let quitting = false;
let closeTimer = 0;
const pendingOpen = [];

/* ---------- settings kept by the app itself (storage folder, phone remote, screens) ---------- */
const CONFIG_FILE = () => path.join(app.getPath('userData'), 'config.json');
let config = null;
function loadConfig() {
  if (config) return config;
  try { config = JSON.parse(fsSync.readFileSync(CONFIG_FILE(), 'utf8')) || {}; } catch (_) { config = {}; }
  return config;
}
async function saveConfig() { await writeAtomic(CONFIG_FILE(), JSON.stringify(loadConfig(), null, 1)); }

function createWindow() {
  const w = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1060,
    minHeight: 680,
    title: APP_NAME,
    backgroundColor: '#0e0d12',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    autoHideMenuBar: !isMac,
    trafficLightPosition: { x: 18, y: 20 },
    icon: path.join(__dirname, 'build', isMac ? 'icon.png' : 'icon-win.png'),
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  win = w;
  w.loadFile(path.join(SRC, 'index.html'));
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show(); });
  allowClose = false;
  clearTimeout(closeTimer);
  // Presentations save themselves. Before the window closes, let the page write the last changes.
  w.on('close', (e) => {
    if (allowClose || !rendererReady) return;
    e.preventDefault();
    w.webContents.send('menu', 'flushAndClose');
    clearTimeout(closeTimer);
    // if the page never answers, close anyway (only this window: a window opened later must not be closed by it)
    closeTimer = setTimeout(() => { if (!w.isDestroyed() && win === w && !allowClose) { allowClose = true; w.close(); } }, 6000);
  });
  w.on('closed', () => {
    clearTimeout(closeTimer);
    if (win === w) { win = null; rendererReady = false; }
    endPresentation();
    if (quitting || !staysOpen) app.quit();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('enter-full-screen', () => win?.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win?.webContents.send('fullscreen', false));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
}

/* ---------- menu ---------- */
function buildMenu() {
  const send = (cmd) => () => win?.webContents.send('menu', cmd);
  const template = [
    ...(isMac ? [{ label: APP_NAME, submenu: [{ role: 'about' }, { label: 'Check for Updates…', click: send('checkUpdates') }, { type: 'separator' }, { label: 'Settings…', accelerator: 'Cmd+,', click: send('settings') }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Presentation', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { label: 'Your Presentations', accelerator: 'Shift+CmdOrCtrl+H', click: send('home') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Save As…', accelerator: 'Shift+CmdOrCtrl+S', click: send('saveAs') },
        { label: 'Duplicate Presentation', click: send('duplicateDeck') },
        { label: 'Export…', accelerator: 'CmdOrCtrl+E', click: send('export') },
        { label: 'Export as PowerPoint…', click: send('exportPptx') },
        { label: 'Export as PDF…', accelerator: 'Alt+CmdOrCtrl+P', click: send('exportPdf') },
        { type: 'separator' },
        { label: 'Slide Size…', click: send('slideSize') },
        { label: 'Show in Folder', click: send('reveal') },
        ...(isMac ? [] : [{ type: 'separator' }, { label: 'Settings…', accelerator: 'Ctrl+,', click: send('settings') }, { type: 'separator' }, { role: 'quit' }]),
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', click: send('redo') },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: send('selectAll') },
        { type: 'separator' },
        { label: 'Duplicate', accelerator: 'CmdOrCtrl+D', click: send('duplicate') },
        { label: 'Delete', click: send('delete') },
      ],
    },
    {
      label: 'Slide',
      submenu: [
        { label: 'New Slide', accelerator: 'Shift+CmdOrCtrl+N', click: send('newSlide') },
        { label: 'Duplicate Slide', click: send('duplicateSlide') },
        { label: 'Delete Slide', click: send('deleteSlide') },
        { label: 'Hide Slide', click: send('hideSlide') },
        { type: 'separator' },
        { label: 'Present from Beginning', accelerator: 'Shift+CmdOrCtrl+Return', click: send('presentStart') },
        { label: 'Present from This Slide', accelerator: 'CmdOrCtrl+Return', click: send('presentHere') },
        { label: 'Phone Remote…', click: send('remote') },
      ],
    },
    {
      label: 'Arrange',
      submenu: [
        { label: 'Bring to Front', accelerator: 'Shift+CmdOrCtrl+]', click: send('front') },
        { label: 'Bring Forward', accelerator: 'CmdOrCtrl+]', click: send('forward') },
        { label: 'Send Backward', accelerator: 'CmdOrCtrl+[', click: send('backward') },
        { label: 'Send to Back', accelerator: 'Shift+CmdOrCtrl+[', click: send('back') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: send('zoomIn') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: send('zoomOut') },
        { label: 'Fit Slide', accelerator: 'CmdOrCtrl+0', click: send('fit') },
        { type: 'separator' },
        { label: 'Light and Dark', click: send('theme') },
        { type: 'separator' },
        { role: 'togglefullscreen' }, { role: 'reload' }, { role: 'toggleDevTools' },
      ],
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Oholio Slides Download Page', click: () => shell.openExternal(DOWNLOAD_PAGE) }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- small file helpers ---------- */
const toBuffer = (data) => {
  if (Buffer.isBuffer(data)) return data;
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return Buffer.from(data);
};
async function writeAtomic(target, buf) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = target + '.saving';
  await fs.writeFile(tmp, buf);
  await fs.rename(tmp, target);
}
const safeFile = (s) => String(s || 'Untitled presentation').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').trim().slice(0, 120) || 'Untitled presentation';
async function uniquePath(dir, base, ext = DECK_EXT, except = null) {
  for (let i = 1; i < 10000; i++) {
    const p = path.join(dir, (i === 1 ? base : `${base} ${i}`) + ext);
    if (p === except) return p;
    try { await fs.access(p); } catch (_) { return p; }
  }
  return path.join(dir, `${base} ${Date.now()}${ext}`);
}
const inside = (dir, p) => { const rel = path.relative(dir, p); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };

ipcMain.handle('save-file', async (_e, { defaultName, filters, data }) => {
  const res = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), defaultName || 'Untitled'), filters });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, toBuffer(data));
  return { path: res.filePath };
});
// where a new presentation's own copy goes (it is also kept in the Oholio Slides folder)
ipcMain.handle('choose-save-path', async (_e, { name, title } = {}) => {
  const c = loadConfig();
  let dir = c.lastSaveDir;
  try { if (!dir || !(await fs.stat(dir)).isDirectory()) dir = null; } catch (_) { dir = null; }
  const res = await dialog.showSaveDialog(win, {
    title: title || 'Save your new presentation',
    message: 'Choose a folder for this presentation. It also stays in Oholio Slides, and both copies save together.',
    buttonLabel: 'Save',
    defaultPath: path.join(dir || app.getPath('documents'), safeFile(name || 'Untitled presentation') + DECK_EXT),
    filters: [{ name: 'Oholio Slides presentation', extensions: ['os'] }],
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  });
  if (res.canceled || !res.filePath) return null;
  let fp = res.filePath;
  if (!isDeckFile(fp)) fp += DECK_EXT;
  else if (path.extname(fp).toLowerCase() === OLD_EXT) fp = fp.slice(0, -OLD_EXT.length) + DECK_EXT;
  c.lastSaveDir = path.dirname(fp);
  saveConfig().catch(() => {});
  return { path: fp, name: baseName(fp), label: placeLabel(path.dirname(fp)) };
});
/* pasting pictures: a picture copied from anywhere, or a picture or video file copied in Finder / Explorer */
ipcMain.handle('clipboard-media', async () => {
  const out = [];
  let items = [];
  try { items = await clipboard.read(); } catch (_) { items = []; }
  // files copied in Finder or Explorer come as file addresses
  const paths = [];
  for (const it of items) {
    for (const t of it.types || []) {
      if (!/uri-list|file-url|FileName/i.test(t)) continue;
      try {
        const blob = await it.getType(t);
        const text = /FileNameW/i.test(t) ? Buffer.from(await blob.arrayBuffer()).toString('ucs2') : await blob.text();
        for (const line of text.split(/[\r\n\0]+/)) {
          const v = line.trim();
          if (/^file:\/\//i.test(v)) { try { paths.push(fileURLToPath(v)); } catch (_) { /* not a file */ } }
          else if (/^([a-z]:\\|\/)/i.test(v)) paths.push(v);
        }
      } catch (_) { /* that kind isn't readable */ }
    }
  }
  for (const p of [...new Set(paths)]) {
    const ext = path.extname(p).slice(1).toLowerCase().replace('jpeg', 'jpg').replace('m4v', 'mp4');
    if (!EXT_MIME[ext] || !/^(image|video)\//.test(EXT_MIME[ext])) continue;
    try { out.push({ name: path.basename(p), mime: EXT_MIME[ext], data: new Uint8Array(await fs.readFile(p)) }); } catch (_) { /* unreadable */ }
  }
  // a picture copied from a website, a screenshot, another app
  if (!out.length) {
    for (const it of items) {
      const t = (it.types || []).find((x) => /^image\/(png|jpeg|gif|webp|bmp)$/i.test(x));
      if (!t) continue;
      try {
        const blob = await it.getType(t);
        const ext = t.split('/')[1].replace('jpeg', 'jpg');
        out.push({ name: 'Pasted picture.' + ext, mime: t, data: new Uint8Array(await blob.arrayBuffer()) });
        break;
      } catch (_) { /* not readable */ }
    }
  }
  return out;
});
ipcMain.handle('open-file', async (_e, { filters } = {}) => {
  const res = await dialog.showOpenDialog(win, { properties: ['openFile'], ...(Array.isArray(filters) && filters.length ? { filters } : {}) });
  if (res.canceled || !res.filePaths.length) return null;
  const p = res.filePaths[0];
  const data = await fs.readFile(p);
  return { name: path.basename(p), path: p, data: new Uint8Array(data) };
});
ipcMain.handle('choose-folder', async (_e, { title, button } = {}) => {
  const res = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'], buttonLabel: button || 'Choose' });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});
ipcMain.handle('write-file', async (_e, { dir, name, data }) => {
  const target = path.join(dir, path.basename(String(name)));
  await fs.writeFile(target, toBuffer(data));
  return { path: target };
});
ipcMain.handle('reveal-path', (_e, p) => { if (p) shell.showItemInFolder(String(p)); return true; });
ipcMain.handle('open-external', (_e, url) => { if (/^https?:\/\//i.test(String(url))) shell.openExternal(String(url)); return true; });
ipcMain.on('renderer-ready', async (e) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents) return;
  rendererReady = true;
  while (pendingOpen.length) openPathInWindow(pendingOpen.shift());
});
async function openPathInWindow(p) {
  try {
    const data = await fs.readFile(p);
    win?.webContents.send('open-path', { name: path.basename(p), path: p, data: new Uint8Array(data) });
  } catch (err) { console.error(err); }
}
ipcMain.on('close-ok', () => { allowClose = true; win?.close(); });
// the page is asking whether to save changes (auto-save off): wait for the answer, and stay open on Cancel
ipcMain.on('close-hold', () => clearTimeout(closeTimer));
ipcMain.on('close-cancel', () => { clearTimeout(closeTimer); quitting = false; });
app.on('before-quit', () => { quitting = true; });

/* ---------- where presentations are kept: iCloud Drive › Oholio Slides ----------
   The folder holds one .os file per presentation. Its "App Data" folder holds the library list
   (names and dates) and the thumbnails. Moving the folder moves all of it; on the same disk a move is
   a rename, so it's instant and never makes a second copy. */
const ICLOUD_DRIVE = process.env.OHOLIO_SLIDES_ICLOUD_DIR || (process.platform === 'win32' ? path.join(os.homedir(), 'iCloudDrive') : path.join(os.homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs'));
const STORE_NAME = 'Oholio Slides';
function icloudAvailableSync() {
  if (!isMac && process.platform !== 'win32' && !process.env.OHOLIO_SLIDES_ICLOUD_DIR) return false;
  try { return fsSync.statSync(ICLOUD_DRIVE).isDirectory(); } catch (_) { return false; }
}
function storeRoot() {
  const c = loadConfig();
  if (!c.root) {
    c.root = icloudAvailableSync() ? path.join(ICLOUD_DRIVE, STORE_NAME) : path.join(app.getPath('documents'), STORE_NAME);
    saveConfig().catch(() => {});
  }
  return c.root;
}
const LIB = {
  dir: () => storeRoot(),
  // templates are presentations too, kept in their own folder
  tdir: () => path.join(storeRoot(), 'Templates'),
  dirFor: (template) => (template ? LIB.tdir() : LIB.dir()),
  data: () => path.join(storeRoot(), 'App Data'),
  index: () => path.join(LIB.data(), 'index.json'),
  thumb: (id) => path.join(LIB.data(), 'thumbs', String(id).replace(/[^a-z0-9-]/gi, '') + '.jpg'),
};
const cloudStandIn = (p) => path.join(path.dirname(p), '.' + path.basename(p) + '.icloud');
async function fileState(p) {
  try { await fs.access(p); return 'here'; } catch (_) { /* not on this computer */ }
  try { await fs.access(cloudStandIn(p)); return 'cloud'; } catch (_) { return 'missing'; }
}
async function ensureLocal(p) {
  const st = await fileState(p);
  if (st !== 'cloud') return st === 'here';
  if (isMac) execFile('/usr/bin/brctl', ['download', p], () => {});
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { await fs.access(p); return true; } catch (_) { /* still downloading */ }
  }
  return false;
}
function placeLabel(dir) {
  if (inside(ICLOUD_DRIVE, dir) || dir === ICLOUD_DRIVE) return 'iCloud Drive › ' + path.relative(ICLOUD_DRIVE, dir).split(path.sep).join(' › ');
  const home = os.homedir();
  if (inside(home, dir)) return path.relative(home, dir).split(path.sep).join(' › ');
  return dir;
}

let libIndex = null;
let libChain = Promise.resolve();
const libQueue = (fn) => { const p = libChain.then(fn); libChain = p.catch(() => {}); return p; };
async function libLoad() {
  if (libIndex) return libIndex;
  try { libIndex = JSON.parse(await fs.readFile(LIB.index(), 'utf8')); } catch (_) { libIndex = null; }
  if (!libIndex || !Array.isArray(libIndex.decks)) libIndex = { version: 1, decks: [] };
  await migrateExt();
  return libIndex;
}
/* Presentations used to end in .oslides; now they end in .os. Renaming keeps every byte of the file (and
   its identity, so Finder keeps tracking it). A file still only in iCloud is renamed once it downloads. */
async function toNewExt(p) {
  if (!p || path.extname(p).toLowerCase() !== OLD_EXT) return p;
  if ((await fileState(p)) !== 'here') return p;
  const target = await uniquePath(path.dirname(p), baseName(p), DECK_EXT);
  try { await fs.rename(p, target); return target; } catch (err) { console.warn('Rename to .os:', err.message); return p; }
}
async function migrateExt() {
  let n = 0;
  for (const e of libIndex.decks) {
    const np = await toNewExt(e.path);
    if (np !== e.path) { e.path = np; n++; }
    if (e.link) { const nl = await toNewExt(e.link); if (nl !== e.link) { e.link = nl; n++; } }
  }
  if (n) await libWrite();
}
async function libWrite() { await writeAtomic(LIB.index(), JSON.stringify(libIndex)); }
const findEntry = (id) => libIndex.decks.find((d) => d.id === id);
async function entryOut(e) {
  const where = await fileState(e.path);
  let thumbUrl = null;
  try { await fs.access(LIB.thumb(e.id)); thumbUrl = pathToFileURL(LIB.thumb(e.id)).href + '?v=' + (e.thumbAt || e.updated || 0); } catch (_) { /* no thumbnail yet */ }
  const out = { ...e, missing: where === 'missing', cloud: where === 'cloud', thumbUrl };
  if (e.link) { out.linkLabel = placeLabel(path.dirname(e.link)); out.linkFolder = path.basename(path.dirname(e.link)); }
  const notice = moveNotices.get(e.id);
  if (notice) { out.notice = notice; moveNotices.delete(e.id); }
  return out;
}
/* the second copy of a presentation, in a folder the person chose: written every time the app's copy is */
async function writeLink(e, d, fresh = false) {
  if (!e.link || e.linkLost) return null;
  try {
    const st = await fileState(e.link);
    if (st === 'missing' && !fresh) { e.linkLost = true; return null; } // moved or deleted outside the app: don't make a new one
    const buf = await deckBuffer(d, e.id);
    if (st === 'here') await writeInPlace(e.link, buf);
    else { await fs.mkdir(path.dirname(e.link), { recursive: true }); await writeAtomic(e.link, buf); }
    return null;
  } catch (err) { return `The copy in ${placeLabel(path.dirname(e.link))} couldn’t be saved (${err.code || err.message}). It’s still saved in Oholio Slides.`; }
}
async function renameLink(e) {
  if (!e.link) return;
  const target = await uniquePath(path.dirname(e.link), safeFile(e.name), DECK_EXT, e.link);
  if (target !== e.link) { try { await fs.rename(e.link, target); e.link = target; } catch (_) { /* keep the old name */ } }
}
async function mtime(p) { try { return (await fs.stat(p)).mtimeMs; } catch (_) { return 0; } }

/* ---------- renaming a presentation's file in Finder renames it in the app ----------
   Each file's identity (disk + file number) is remembered after every write. Renaming or moving a file
   in Finder keeps its identity, so when the remembered path is gone the app looks for the same file in
   that folder (or, when it's opened from somewhere else, by its identity), and takes its new name. */
async function fileId(p) { try { const st = await fs.stat(p, { bigint: true }); return `${st.dev}:${st.ino}`; } catch (_) { return null; } }
/* macOS keeps track of a file wherever it's moved on the same disk: a "file reference" (disk id + file
   number) always leads to its current place. Asked through osascript only when a file has gone missing. */
const JXA_FILEREF = `ObjC.import('Foundation');
function run(argv) {
  var out = [];
  for (var i = 1; i < argv.length; i++) {
    var r = '';
    try {
      if (argv[0] === 'ref') { var u = $.NSURL.fileURLWithPath(argv[i]).fileReferenceURL; r = (u && !u.isNil()) ? u.absoluteString.js : ''; }
      else { var v = $.NSURL.URLWithString(argv[i]).filePathURL; r = (v && !v.isNil()) ? v.path.js : ''; }
    } catch (e) { r = ''; }
    out.push(r);
  }
  return out.join('\\n');
}`;
function fileRefJxa(args) {
  if (!isMac) return Promise.resolve('');
  return new Promise((res) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA_FILEREF, ...args], { timeout: 15000 }, (err, out) => res(err ? '' : String(out).replace(/\n$/, ''))));
}
// the disk id macOS uses in file references, learned once per disk
const volIds = new Map();
async function learnVolume(p, dev) {
  if (!isMac || volIds.has(dev)) return;
  const known = loadConfig().volIds?.[dev];
  if (known) { volIds.set(dev, known); return; }
  volIds.set(dev, null);
  const ref = await fileRefJxa(['ref', p]);
  const m = /\.file\/id=(\d+)\.(\d+)/.exec(ref);
  if (m) { volIds.set(dev, m[1]); const c = loadConfig(); c.volIds = { ...(c.volIds || {}), [dev]: m[1] }; saveConfig().catch(() => {}); } else volIds.delete(dev);
}
async function resolveMoved(fid) {
  if (!isMac || !fid) return null;
  const [dev, ino] = String(fid).split(':');
  const vol = volIds.get(dev) || loadConfig().volIds?.[dev] || dev;
  const p = (await fileRefJxa(['path', `file:///.file/id=${vol}.${ino}`])).trim();
  if (!p || (await fileId(p)) !== fid) return null;
  return p;
}
const inTrash = (p) => /[\\/]\.Trash(es)?([\\/]|$)/.test(p) || /[\\/]\$Recycle\.Bin[\\/]/i.test(p);
// where a missing file went: { path } when found, { trashed } when it's in the Trash, null when unknown
async function locate(p, fid) {
  if (!fid) return null;
  const q = (await findById(path.dirname(p), fid)) || (await resolveMoved(fid));
  if (!q) return null;
  return inTrash(q) ? { trashed: q } : { path: q };
}
const moveNotices = new Map();
// a file that is a presentation's moved copy: same presentation id inside, or (files saved by older
// versions) exactly the same slides as a presentation whose folder copy has gone missing
async function jsonOf(p) { try { const z = await JSZip.loadAsync(await fs.readFile(p)); return await z.file('presentation.json')?.async('string'); } catch (_) { return null; } }
async function findLostOwner(p, exceptId) {
  const lost = [];
  for (const d of libIndex.decks) {
    if (d.id === exceptId || d.template || d.path === p || d.link === p) continue;
    if (d.link && !d.linkLost && (await fileState(d.link)) !== 'missing') continue;
    if (!d.link && !d.linkLost) continue;
    lost.push(d);
  }
  if (!lost.length) return null;
  const pid = await presentationIdOf(p);
  if (pid) { const hit = lost.find((d) => d.id === pid); if (hit) return hit; }
  const mine = await jsonOf(p);
  if (!mine) return null;
  for (const d of lost) if ((await fileState(d.path)) === 'here' && (await jsonOf(d.path)) === mine) return d;
  return null;
}
async function rememberIds(e) {
  e.fid = await fileId(e.path) || e.fid;
  if (e.link) e.linkFid = await fileId(e.link) || e.linkFid; else delete e.linkFid;
  for (const [p, f] of [[e.path, e.fid], [e.link, e.linkFid]]) if (p && f) learnVolume(p, f.split(':')[0]).catch(() => {});
}
async function findById(dir, fid) {
  if (!fid) return null;
  let names;
  try { names = await fs.readdir(dir); } catch (_) { return null; }
  for (const n of names) {
    if (!isDeckFile(n)) continue;
    const p = path.join(dir, n);
    if ((await fileId(p)) === fid) return p;
  }
  return null;
}
async function renameLibCopy(e) {
  if (!e.owned || !inside(LIB.dir(), e.path)) return;
  const target = await uniquePath(path.dirname(e.path), safeFile(e.name), DECK_EXT, e.path);
  if (target !== e.path) { try { await fs.rename(e.path, target); e.path = target; } catch (_) { /* keep the old file name */ } }
}
// returns true when the entry changed (a file was renamed, moved or trashed outside the app)
async function followRenames(e) {
  let newName = null, changed = false;
  if (e.link) {
    const st = await fileState(e.link);
    if (st !== 'missing') { if (e.linkLost) { delete e.linkLost; changed = true; } }
    else {
      const r = await locate(e.link, e.linkFid);
      if (r?.path) {
        const movedTo = path.dirname(r.path) !== path.dirname(e.link) ? placeLabel(path.dirname(r.path)) : null;
        e.link = r.path; delete e.linkLost; newName = baseName(r.path); changed = true;
        if (movedTo) moveNotices.set(e.id, `“${newName}” moved to ${movedTo}. It saves there now (and in Oholio Slides).`);
      } else if (r?.trashed) {
        moveNotices.set(e.id, `The copy of “${e.name}” in ${placeLabel(path.dirname(e.link))} was moved to the Trash, so it isn’t saved there anymore. It’s still in Oholio Slides.`);
        delete e.link; delete e.linkFid; delete e.linkLost; changed = true;
      } else if (!e.linkLost) {
        e.linkLost = true; changed = true;
        moveNotices.set(e.id, `Oholio Slides can’t find the copy of “${e.name}” that was in ${placeLabel(path.dirname(e.link))}. It’s still saved in Oholio Slides. Double-click the file wherever it is now, or use ☰ › Save to a different folder…`);
      }
    }
  }
  if ((await fileState(e.path)) === 'missing') {
    const r = await locate(e.path, e.fid);
    if (r?.path) { e.path = r.path; newName = newName || baseName(r.path); changed = true; }
  }
  if (newName && newName !== e.name) {
    e.name = newName.slice(0, 200);
    // the other copy takes the same name
    if (baseName(e.path) !== safeFile(e.name)) await renameLibCopy(e);
    if (e.link && baseName(e.link) !== safeFile(e.name)) await renameLink(e);
  }
  if (changed) await rememberIds(e);
  return changed;
}
// folders with presentations are watched, so a rename in Finder shows on the dashboard right away
const dirWatchers = new Map();
const changedDirs = new Set();
let dirTimer = null;
function syncWatchers() {
  if (!libIndex) return;
  const dirs = new Set();
  for (const e of libIndex.decks) { dirs.add(path.dirname(e.path)); if (e.link) dirs.add(path.dirname(e.link)); }
  for (const [d, w] of dirWatchers) if (!dirs.has(d)) { try { w.close(); } catch (_) { /* closed */ } dirWatchers.delete(d); }
  for (const d of dirs) {
    if (dirWatchers.has(d)) continue;
    try {
      const w = fsSync.watch(d, { persistent: false }, () => { changedDirs.add(d); clearTimeout(dirTimer); dirTimer = setTimeout(checkRenames, 700); });
      w.on('error', () => { try { w.close(); } catch (_) { /* closed */ } dirWatchers.delete(d); });
      dirWatchers.set(d, w);
    } catch (_) { /* folder not there right now */ }
  }
}
async function checkRenames() {
  const dirs = new Set(changedDirs);
  changedDirs.clear();
  const changed = await libQueue(async () => {
    await libLoad();
    const out = [];
    for (const e of libIndex.decks) {
      if (!dirs.has(path.dirname(e.path)) && !(e.link && dirs.has(path.dirname(e.link)))) continue;
      if (await followRenames(e)) out.push(e);
    }
    if (out.length) await libWrite();
    return Promise.all(out.map(entryOut));
  }).catch(() => []);
  for (const e of changed) { win?.webContents.send('lib-changed', { ...e, notice: moveNotices.get(e.id) || null }); moveNotices.delete(e.id); }
  if (changed.length) { syncWatchers(); queueFileIcons(...changed.map((e) => e.id)); }
}

/* ---------- presentations in memory: the JSON and its pictures and videos ----------
   A .os file is a zip: presentation.json plus media/<id>.<ext>. The window sends only what changed
   (the JSON every save, new media once), and the zip is written from here. */
const decks = new Map(); // id → { json, media: Map(mid → { mime, data }), ver, size }
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'image/bmp': 'bmp', 'image/x-emf': 'emf', 'image/x-wmf': 'wmf', 'image/tiff': 'tif' };
const EXT_MIME = Object.fromEntries(Object.entries(MIME_EXT).map(([m, e]) => [e, m]));
function deckRefs(json) { return new Set(String(json).match(/m_[a-z0-9]{6,64}/g) || []); }
async function readDeckFile(p) {
  const buf = await fs.readFile(p);
  const zip = await JSZip.loadAsync(buf);
  const jf = zip.file('presentation.json');
  if (!jf) throw new Error('This file isn’t an Oholio Slides presentation.');
  const json = await jf.async('string');
  const media = new Map();
  await Promise.all(Object.keys(zip.files).filter((n) => n.startsWith('media/') && !zip.files[n].dir).map(async (n) => {
    const base = path.basename(n);
    const id = base.replace(/\.[^.]+$/, '');
    const ext = (base.split('.').pop() || '').toLowerCase();
    media.set(id, { mime: EXT_MIME[ext] || 'application/octet-stream', data: await zip.file(n).async('nodebuffer') });
  }));
  return { json, media };
}
async function deckBuffer(deck, entryId) {
  const zip = new JSZip();
  zip.file('presentation.json', deck.json);
  // which presentation this file belongs to, so a copy moved anywhere can find its way back
  if (entryId) zip.file('oholio.json', JSON.stringify({ app: APP_NAME, presentation: entryId }));
  const refs = deckRefs(deck.json);
  for (const [id, m] of deck.media) {
    if (!refs.has(id)) continue;
    zip.file(`media/${id}.${MIME_EXT[m.mime] || 'bin'}`, m.data, { compression: 'STORE' });
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
async function writeDeckFile(p, deck, entryId) { await writeAtomic(p, await deckBuffer(deck, entryId)); }
// rewrite a file's contents without replacing the file, so Finder keeps tracking it (moves, tags, its icon)
async function writeInPlace(p, buf) {
  const fh = await fs.open(p, 'r+');
  try { await fh.write(buf, 0, buf.length, 0); await fh.truncate(buf.length); await fh.sync().catch(() => {}); } finally { await fh.close(); }
}
async function presentationIdOf(p) {
  try { const zip = await JSZip.loadAsync(await fs.readFile(p)); const f = zip.file('oholio.json'); return f ? JSON.parse(await f.async('string')).presentation || null : null; } catch (_) { return null; }
}
function deckOut(id) {
  const d = decks.get(id);
  if (!d) return null;
  return { json: d.json, ver: d.ver, media: [...d.media].map(([mid, m]) => ({ id: mid, mime: m.mime, data: new Uint8Array(m.data.buffer, m.data.byteOffset, m.data.byteLength) })) };
}
function deckMeta(json) {
  try {
    const d = JSON.parse(json);
    return { w: d.size?.w || 1920, h: d.size?.h || 1080, count: (d.slides || []).length };
  } catch (_) { return { w: 1920, h: 1080, count: 0 }; }
}
function putDeck(id, json, mediaList, replace = false) {
  let d = decks.get(id);
  if (!d || replace) { d = { json: '{}', media: replace && d ? d.media : new Map(), ver: d ? d.ver : 0 }; decks.set(id, d); }
  if (json != null) d.json = String(json);
  for (const m of mediaList || []) if (m && m.id && m.data) d.media.set(String(m.id), { mime: String(m.mime || 'application/octet-stream'), data: toBuffer(m.data) });
  d.ver++;
  d.size = deckMeta(d.json);
  return d;
}
// keep memory in check: only the open presentation (and the one being shown) stay loaded
function trimDecks(keep) {
  for (const id of [...decks.keys()]) if (!keep.includes(id)) decks.delete(id);
}
ipcMain.handle('deck-get', (_e, id) => deckOut(String(id)));
ipcMain.handle('deck-push', (_e, { id, json, media }) => { const d = putDeck(String(id), json, media); return { ver: d.ver }; });
ipcMain.handle('deck-has', (_e, id) => { const d = decks.get(String(id)); return d ? [...d.media.keys()] : []; });

/* ---------- Finder shows each presentation's first slide as its icon (Mac) ----------
   A picture of the first slide (with the app's icon in the corner) is set as the file's own icon, on the
   app's copy and the copy in the person's folder. Saving replaces the file, so it's set again after each
   save, once the new thumbnail is ready. Files on other computers show the Oholio Slides document icon. */
const ICON_JXA = `ObjC.import('AppKit');
function run(argv) {
  var img = $.NSImage.alloc.initWithContentsOfFile(argv[0]);
  if (!img || img.isNil()) return 'no image';
  var ws = $.NSWorkspace.sharedWorkspace, ok = 0;
  for (var i = 1; i < argv.length; i++) { if (ws.setIconForFileOptions(img, argv[i], 0)) ok++; }
  return String(ok);
}`;
const fileIconPath = (id) => path.join(LIB.data(), 'icons', String(id).replace(/[^a-z0-9-]/gi, '') + '.png');
let iconBadge = null;
async function setFileIcons(id) {
  if (!isMac && !process.env.OHOLIO_SLIDES_ICON_TEST) return false;
  const e = libIndex?.decks.find((d) => d.id === id);
  if (!e) return false;
  const files = [];
  for (const p of [e.path, e.link].filter(Boolean)) if ((await fileState(p)) === 'here') files.push(p);
  if (!files.length) return false;
  let thumb;
  try { thumb = await fs.readFile(LIB.thumb(id)); } catch (_) { return false; }
  if (!iconBadge) iconBadge = 'data:image/png;base64,' + (await fs.readFile(path.join(SRC, 'brand', 'app-icon-128.png'))).toString('base64');
  await ensureRenderWin();
  const url = await renderWin.webContents.executeJavaScript(`window.iconJob(${JSON.stringify({ src: 'data:image/jpeg;base64,' + thumb.toString('base64'), badge: iconBadge, size: 512 })})`);
  if (!/^data:image\/png;base64,/.test(String(url))) return false;
  const png = fileIconPath(id);
  await fs.mkdir(path.dirname(png), { recursive: true });
  await fs.writeFile(png, Buffer.from(String(url).split(',')[1], 'base64'));
  if (isMac) await new Promise((res) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', ICON_JXA, png, ...files], { timeout: 20000 }, () => res()));
  e.iconAt = Date.now();
  return true;
}
const iconQueue = new Set();
let iconRunning = false;
async function queueFileIcons(...ids) {
  for (const id of ids) if (id) iconQueue.add(id);
  if (iconRunning) return;
  iconRunning = true;
  try {
    while (iconQueue.size) {
      const id = iconQueue.values().next().value;
      iconQueue.delete(id);
      try { if (await setFileIcons(id)) await libQueue(async () => { await libWrite(); }); } catch (err) { console.warn('File icon:', err.message || err); }
    }
  } finally { iconRunning = false; }
}
// after an update, or after the folder moves: give every presentation without a fresh icon one
async function iconPass() {
  await libQueue(async () => { await libLoad(); });
  const due = libIndex.decks.filter((e) => !e.iconAt || e.iconAt < (e.updated || 0)).map((e) => e.id);
  if (due.length) queueFileIcons(...due);
}

const thumbTimers = new Map();
function scheduleThumb(id, delay = 1200) {
  clearTimeout(thumbTimers.get(id));
  thumbTimers.set(id, setTimeout(async () => {
    thumbTimers.delete(id);
    try {
      const buf = await renderImage({ deckId: id, slide: 0, width: 640, format: 'jpeg', quality: 82 });
      if (!buf) return;
      await fs.mkdir(path.dirname(LIB.thumb(id)), { recursive: true });
      await fs.writeFile(LIB.thumb(id), buf);
      await libQueue(async () => { await libLoad(); const e = findEntry(id); if (e) { e.thumbAt = Date.now(); await libWrite(); } });
      win?.webContents.send('thumb-updated', { id, url: pathToFileURL(LIB.thumb(id)).href + '?v=' + Date.now() });
      queueFileIcons(id);
    } catch (err) { console.warn('Thumbnail:', err.message || err); }
  }, delay));
}

ipcMain.handle('lib', (_e, req = {}) => libQueue(async () => {
  await libLoad();
  try { return await libOp(req); } finally { syncWatchers(); }
}));
async function libOp(req) {
  const now = Date.now();
  switch (req.op) {
    case 'list': {
      // files renamed or moved in Finder since last time
      let moved = false;
      for (const e of libIndex.decks) {
        if (await followRenames(e)) moved = true;
        else if ((!e.fid || (e.link && !e.linkFid)) && (await fileState(e.path)) === 'here') { await rememberIds(e); moved = true; }
      }
      if (libIndex.decks.some((d) => d.linkLost)) {
        for (const b of [...libIndex.decks]) {
          if (b.owned || b.link || b.template || inside(LIB.dir(), b.path) || (await fileState(b.path)) !== 'here') continue;
          const a = await findLostOwner(b.path, b.id);
          if (!a) continue;
          a.link = b.path; delete a.linkLost; a.name = b.name;
          await renameLibCopy(a);
          await rememberIds(a);
          libIndex.decks = libIndex.decks.filter((d) => d.id !== b.id);
          try { await fs.unlink(LIB.thumb(b.id)); } catch (_) { /* none */ }
          moved = true;
        }
      }
      if (moved) await libWrite();
      const out = await Promise.all(libIndex.decks.map(entryOut));
      return { decks: out, dir: LIB.dir(), label: placeLabel(LIB.dir()) };
    }
    case 'create': {
      const dir = LIB.dirFor(!!req.template);
      await fs.mkdir(dir, { recursive: true });
      const id = crypto.randomUUID();
      const p = await uniquePath(dir, safeFile(req.name));
      const d = putDeck(id, req.json, req.media, true);
      await writeDeckFile(p, d, id);
      const e = { id, name: String(req.name || 'Untitled presentation').slice(0, 200), path: p, created: now, updated: now, opened: now, owned: true, ...(req.template ? { template: true } : {}), ...d.size };
      // the person's own folder (unless they picked the Oholio Slides folder itself)
      if (req.link && !req.template && path.resolve(path.dirname(String(req.link))) !== path.resolve(LIB.dir())) e.link = String(req.link);
      libIndex.decks.push(e);
      const linkError = await writeLink(e, d, true);
      await rememberIds(e);
      await libWrite();
      scheduleThumb(id, 300);
      return { ...(await entryOut(e)), linkError };
    }
    case 'save': {
      const e = findEntry(req.id);
      if (!e) throw new Error('That presentation is no longer in your library.');
      const renamedOutside = await followRenames(e);
      const d = putDeck(e.id, req.json, req.media);
      await writeDeckFile(e.path, d, e.id);
      // a new name typed in the window is used, unless the file was renamed in Finder since the window last heard
      if (req.name && req.name !== e.name && !renamedOutside && (!req.prevName || req.prevName === e.name)) {
        e.name = String(req.name).slice(0, 200);
        if (e.owned && inside(LIB.dir(), e.path)) {
          const target = await uniquePath(path.dirname(e.path), safeFile(e.name), DECK_EXT, e.path);
          if (target !== e.path) { try { await fs.rename(e.path, target); e.path = target; } catch (_) { /* keep the old file name */ } }
        }
        await renameLink(e);
      }
      const linkError = await writeLink(e, d);
      Object.assign(e, { updated: now, ...d.size });
      await rememberIds(e);
      await libWrite();
      scheduleThumb(e.id);
      return { ...(await entryOut(e)), linkError };
    }
    case 'open': {
      const e = findEntry(req.id);
      if (!e) throw new Error('That presentation is no longer in your library.');
      await followRenames(e);
      if ((await fileState(e.path)) === 'missing' && e.link && !e.linkLost && (await fileState(e.link)) === 'here') {
        const p = await uniquePath(LIB.dirFor(!!e.template), safeFile(e.name));
        await fs.mkdir(path.dirname(p), { recursive: true });
        await fs.copyFile(e.link, p);
        e.path = p; e.owned = true;
      }
      if (!(await ensureLocal(e.path))) throw new Error('This presentation is still in iCloud and hasn’t downloaded yet. Check that your computer is online, then try again.');
      e.path = await toNewExt(e.path);
      if (e.link) e.link = await toNewExt(e.link);
      let from = e.path;
      if (e.link && (await fileState(e.link)) === 'here' && (await mtime(e.link)) > (await mtime(e.path)) + 2000) from = e.link;
      const { json, media } = await readDeckFile(from);
      decks.set(e.id, { json, media, ver: 1, size: deckMeta(json) });
      // keep the two copies the same
      if (from !== e.path) { try { await writeDeckFile(e.path, decks.get(e.id), e.id); scheduleThumb(e.id, 1500); } catch (_) { /* written on the next save */ } }
      await rememberIds(e);
      trimDecks([e.id, presenting?.deckId].filter(Boolean));
      e.opened = now;
      await libWrite();
      if (!e.thumbAt) scheduleThumb(e.id, 2000);
      return { entry: await entryOut(e), deck: deckOut(e.id) };
    }
    case 'register': {
      // a .os file opened from Finder or Explorer: it joins the library where it is
      let p = String(req.path || '');
      if (!isDeckFile(p)) throw new Error('Not an Oholio Slides presentation');
      if (!libIndex.decks.some((d) => d.path === p || d.link === p)) p = await toNewExt(p);
      let e = libIndex.decks.find((d) => d.path === p || d.link === p);
      if (!e) {
        // the same file, moved or renamed: follow it and take its name
        const fid = await fileId(p);
        e = fid ? libIndex.decks.find((d) => d.linkFid === fid || d.fid === fid) : null;
        if (e) {
          if (e.linkFid === fid) { e.link = p; delete e.linkLost; } else e.path = p;
        } else {
          // copied to another disk (a new file number): the presentation id inside the file says whose it is,
          // as long as that presentation's own copy isn't still where it was (then this is a separate copy)
          const cand = await findLostOwner(p);
          if (cand) {
            e = cand;
            if (inside(LIB.dir(), p)) e.path = p; else { e.link = p; delete e.linkLost; }
          }
        }
        if (e) {
          e.name = baseName(p).slice(0, 200);
          if (e.link === p) await renameLibCopy(e); else if (e.link) await renameLink(e);
          await rememberIds(e);
        }
      }
      if (!e) {
        e = { id: crypto.randomUUID(), name: baseName(p), path: p, created: now, updated: now, owned: inside(LIB.dir(), p) };
        libIndex.decks.push(e);
      }
      e.opened = now;
      if (!e.fid) await rememberIds(e);
      await libWrite();
      return entryOut(e);
    }
    case 'rename': {
      const e = findEntry(req.id); if (!e) return null;
      e.name = String(req.name || e.name).slice(0, 200);
      if (e.owned && inside(LIB.dir(), e.path)) {
        const target = await uniquePath(path.dirname(e.path), safeFile(e.name), DECK_EXT, e.path);
        if (target !== e.path) { try { await fs.rename(e.path, target); e.path = target; } catch (_) { /* keep the old file name */ } }
      }
      await renameLink(e);
      await rememberIds(e);
      await libWrite();
      return entryOut(e);
    }
    case 'duplicate': {
      // also how a template becomes a new presentation ("Use"): pass template: false
      const e = findEntry(req.id); if (!e) return null;
      const template = 'template' in req ? !!req.template : !!e.template;
      const dir = LIB.dirFor(template);
      await fs.mkdir(dir, { recursive: true });
      const name = req.name || e.name + ' copy';
      const p = await uniquePath(dir, safeFile(name));
      await ensureLocal(e.path);
      await fs.copyFile(e.path, p);
      const d = { ...e, id: crypto.randomUUID(), name, path: p, created: now, updated: now, opened: template ? 0 : now, owned: true };
      if (template) d.template = true; else delete d.template;
      delete d.link;
      libIndex.decks.push(d);
      try { await fs.copyFile(LIB.thumb(e.id), LIB.thumb(d.id)); } catch (_) { /* no thumbnail */ }
      await rememberIds(d);
      await libWrite();
      queueFileIcons(d.id);
      return entryOut(d);
    }
    case 'saveTemplate': {
      // the presentation open in the editor, as it is now, saved as a new template
      const src = decks.get(String(req.id));
      if (!src) throw new Error('Open the presentation first.');
      await fs.mkdir(LIB.tdir(), { recursive: true });
      const id = crypto.randomUUID();
      const name = String(req.name || 'Untitled template').slice(0, 200);
      const p = await uniquePath(LIB.tdir(), safeFile(name));
      const d = { json: src.json, media: new Map(src.media), ver: 1, size: deckMeta(src.json) };
      await writeDeckFile(p, d, id);
      decks.set(id, d);
      const e = { id, name, path: p, created: now, updated: now, opened: 0, owned: true, template: true, ...d.size };
      await rememberIds(e);
      libIndex.decks.push(e);
      try { await fs.mkdir(path.dirname(LIB.thumb(id)), { recursive: true }); await fs.copyFile(LIB.thumb(String(req.id)), LIB.thumb(id)); e.thumbAt = now; } catch (_) { /* no thumbnail yet */ }
      await libWrite();
      scheduleThumb(id, 400);
      return entryOut(e);
    }
    case 'delete': {
      const e = findEntry(req.id); if (!e) return true;
      if (e.owned) { try { await shell.trashItem(e.path); } catch (_) { /* already gone */ } }
      if (e.link && req.withLink !== false) { try { await shell.trashItem(e.link); } catch (_) { /* already gone */ } }
      libIndex.decks = libIndex.decks.filter((d) => d.id !== e.id);
      try { await fs.unlink(LIB.thumb(e.id)); } catch (_) { /* none */ }
      decks.delete(e.id);
      await libWrite();
      return true;
    }
    case 'forget': {
      libIndex.decks = libIndex.decks.filter((d) => d.id !== req.id);
      await libWrite();
      return true;
    }
    case 'reveal': {
      const e = req.id ? findEntry(req.id) : null;
      if (e) shell.showItemInFolder(e.path);
      else { await fs.mkdir(LIB.dir(), { recursive: true }); shell.openPath(LIB.dir()); }
      return true;
    }
    case 'path': { const e = findEntry(req.id); return e ? e.path : null; }
    case 'setLink': {
      const e = findEntry(req.id); if (!e) return null;
      if (!req.link) { delete e.link; delete e.linkLost; delete e.linkFid; await libWrite(); return entryOut(e); }
      const link = String(req.link);
      if (path.resolve(path.dirname(link)) === path.resolve(LIB.dir())) throw new Error('That’s the Oholio Slides folder itself. Pick another folder.');
      if (req.name) {
        e.name = String(req.name).slice(0, 200);
        if (e.owned && inside(LIB.dir(), e.path)) {
          const target = await uniquePath(path.dirname(e.path), safeFile(e.name), DECK_EXT, e.path);
          if (target !== e.path) { try { await fs.rename(e.path, target); e.path = target; } catch (_) { /* keep the old file name */ } }
        }
      }
      e.link = link;
      delete e.linkLost;
      await ensureLocal(e.path);
      const d = decks.get(e.id) || await readDeckFile(e.path);
      const linkError = await writeLink(e, d, true);
      if (linkError) { delete e.link; throw new Error(linkError.replace(/ It’s still saved in Oholio Slides\.$/, '')); }
      await rememberIds(e);
      await libWrite();
      queueFileIcons(e.id);
      return entryOut(e);
    }
    case 'revealLink': { const e = findEntry(req.id); if (e?.link) shell.showItemInFolder(e.link); return true; }
    case 'saveAs': {
      // "Save As…": the presentation as it is now becomes a new presentation, saved where the person chose
      const src = decks.get(String(req.id));
      if (!src) throw new Error('Open the presentation first.');
      await fs.mkdir(LIB.dir(), { recursive: true });
      const id = crypto.randomUUID();
      const name = String(req.name || 'Untitled presentation').slice(0, 200);
      const p = await uniquePath(LIB.dir(), safeFile(name));
      const d = { json: src.json, media: new Map(src.media), ver: 1, size: deckMeta(src.json) };
      await writeDeckFile(p, d, id);
      decks.set(id, d);
      const e = { id, name, path: p, created: now, updated: now, opened: now, owned: true, ...d.size };
      if (req.link && path.resolve(path.dirname(String(req.link))) !== path.resolve(LIB.dir())) e.link = String(req.link);
      libIndex.decks.push(e);
      const linkError = await writeLink(e, d, true);
      try { await fs.copyFile(LIB.thumb(String(req.id)), LIB.thumb(id)); e.thumbAt = now; } catch (_) { /* drawn below */ }
      await rememberIds(e);
      await libWrite();
      scheduleThumb(id, 400);
      return { ...(await entryOut(e)), linkError };
    }
    default: throw new Error('Unknown library request');
  }
}

/* moving the whole folder somewhere else */
async function moveAny(from, to) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try { await fs.rename(from, to); return; } catch (err) { if (err.code !== 'EXDEV') throw err; }
  await fs.cp(from, to, { recursive: true, errorOnExist: false, force: true });
  await fs.rm(from, { recursive: true, force: true });
}
async function mergeInto(from, to) {
  let names = [];
  try { names = await fs.readdir(from); } catch (_) { return; }
  await fs.mkdir(to, { recursive: true });
  for (const n of names) {
    if (n === '.DS_Store') continue;
    const a = path.join(from, n), b = path.join(to, n);
    const st = await fs.stat(a).catch(() => null);
    if (!st) continue;
    const there = await fs.stat(b).catch(() => null);
    if (!there) await moveAny(a, b);
    else if (st.isDirectory() && there.isDirectory()) await mergeInto(a, b);
    else if (n !== 'index.json') await moveAny(a, await uniquePath(to, path.basename(n, path.extname(n)), path.extname(n)));
  }
  try { await fs.rmdir(from); } catch (_) { /* something stayed behind */ }
}
async function folderSize(dir, depth = 0) {
  let total = 0, list = [];
  try { list = await fs.readdir(dir, { withFileTypes: true }); } catch (_) { return 0; }
  for (const d of list) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (depth < 5) total += await folderSize(p, depth + 1); }
    else { try { total += (await fs.stat(p)).size; } catch (_) { /* gone */ } }
  }
  return total;
}
async function storageInfo(withSize) {
  const dir = LIB.dir();
  const info = { dir, label: placeLabel(dir), inCloud: inside(ICLOUD_DRIVE, dir), icloud: icloudAvailableSync(), icloudTarget: placeLabel(path.join(ICLOUD_DRIVE, STORE_NAME)) };
  if (withSize) { await libLoad(); info.bytes = await folderSize(dir); info.count = libIndex.decks.length; }
  return info;
}
async function moveLibrary(newRoot) {
  newRoot = path.resolve(newRoot);
  const oldRoot = path.resolve(LIB.dir());
  if (newRoot === oldRoot) return { ok: true, same: true };
  if (inside(oldRoot, newRoot)) return { ok: false, error: 'Pick a folder that isn’t inside your current presentations folder.' };
  return libQueue(async () => {
    await libLoad();
    let theirs = null;
    try { theirs = JSON.parse(await fs.readFile(path.join(newRoot, 'App Data', 'index.json'), 'utf8')); } catch (_) { theirs = null; }
    let moved = 0;
    for (const e of libIndex.decks) {
      if (!e.owned || !inside(oldRoot, e.path)) continue;
      const st = await fileState(e.path);
      if (st === 'missing') continue;
      if (st === 'cloud') await ensureLocal(e.path);
      // keep the folder it was in (Templates stays Templates)
      const sub = path.relative(oldRoot, path.dirname(e.path));
      const dest = sub && !sub.startsWith('..') ? path.join(newRoot, sub) : newRoot;
      await fs.mkdir(dest, { recursive: true });
      const target = await uniquePath(dest, baseName(e.path));
      await moveAny(e.path, target);
      e.path = target; moved++;
    }
    await mergeInto(path.join(oldRoot, 'App Data'), path.join(newRoot, 'App Data'));
    await mergeInto(path.join(oldRoot, 'Uploads'), path.join(newRoot, 'Uploads'));
    upIndex = null;
    if (theirs && Array.isArray(theirs.decks)) {
      const have = new Set(libIndex.decks.map((d) => d.id));
      libIndex.decks.push(...theirs.decks.filter((d) => !have.has(d.id)));
    }
    loadConfig().root = newRoot;
    await saveConfig();
    await libWrite();
    for (const e of libIndex.decks) e.iconAt = 0;
    setTimeout(() => iconPass().catch(() => {}), 3000);
    try { await fs.rmdir(path.join(oldRoot, 'Templates')); } catch (_) { /* not empty or not there */ }
    try { await fs.rmdir(oldRoot); } catch (_) { /* other files are still there; they stay */ }
    return { ok: true, moved };
  });
}
ipcMain.handle('storage', async (_e, req = {}) => {
  switch (req.op) {
    case 'info': return storageInfo(!!req.size);
    case 'move': {
      let root;
      if (req.to === 'icloud') {
        if (!icloudAvailableSync()) return { ok: false, error: 'iCloud Drive isn’t turned on for this computer.' };
        root = path.join(ICLOUD_DRIVE, STORE_NAME);
      } else if (req.to === 'documents') root = path.join(app.getPath('documents'), STORE_NAME);
      else if (req.to === 'choose') {
        const res = await dialog.showOpenDialog(win, { title: 'Choose where to keep your presentations', properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Keep Presentations Here', defaultPath: icloudAvailableSync() ? ICLOUD_DRIVE : app.getPath('documents') });
        if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
        const pick = res.filePaths[0];
        root = path.basename(pick).startsWith(STORE_NAME) ? pick : path.join(pick, STORE_NAME);
      } else throw new Error('Unknown storage place');
      try { const r = await moveLibrary(root); return { ...r, info: await storageInfo(true) }; }
      catch (err) { return { ok: false, error: 'Some files couldn’t be moved: ' + (err.message || err) + '. Nothing was deleted.' }; }
    }
    case 'reveal': { await fs.mkdir(LIB.dir(), { recursive: true }); shell.openPath(LIB.dir()); return true; }
    default: throw new Error('Unknown storage request');
  }
});

/* ---------- Uploads: every picture and video you upload, kept for all your presentations ----------
   The files live in the presentations folder (Oholio Slides › Uploads) as ordinary files; the list (names,
   sizes, dates) is in App Data › uploads.json. The same file uploaded twice is kept once. */
const UP = { dir: () => path.join(storeRoot(), 'Uploads'), index: () => path.join(LIB.data(), 'uploads.json') };
let upIndex = null;
async function upLoad() {
  if (upIndex) return upIndex;
  try { upIndex = JSON.parse(await fs.readFile(UP.index(), 'utf8')); } catch (_) { upIndex = null; }
  if (!upIndex || !Array.isArray(upIndex.items)) upIndex = { version: 1, items: [] };
  return upIndex;
}
async function upWrite() { await writeAtomic(UP.index(), JSON.stringify(upIndex)); }
function upOut(it) { return { ...it, url: pathToFileURL(path.join(UP.dir(), it.file)).href }; }
ipcMain.handle('uploads', (_e, req = {}) => libQueue(async () => {
  await upLoad();
  switch (req.op) {
    case 'list': {
      const items = [];
      for (const it of upIndex.items) { if ((await fileState(path.join(UP.dir(), it.file))) !== 'missing') items.push(upOut(it)); }
      return { items: items.sort((a, b) => (b.used || b.added || 0) - (a.used || a.added || 0)) };
    }
    case 'add': {
      const buf = toBuffer(req.data);
      const hash = crypto.createHash('sha1').update(buf).digest('hex');
      let it = upIndex.items.find((x) => x.hash === hash);
      if (it && (await fileState(path.join(UP.dir(), it.file))) !== 'missing') { it.used = Date.now(); await upWrite(); return upOut(it); }
      await fs.mkdir(UP.dir(), { recursive: true });
      const mime = String(req.mime || '');
      const ext = (path.extname(String(req.name || '')) || '.' + (MIME_EXT[mime] || 'bin')).toLowerCase();
      const base = safeFile(path.basename(String(req.name || 'Upload'), path.extname(String(req.name || '')))).slice(0, 80) || 'Upload';
      const target = await uniquePath(UP.dir(), base, ext);
      await fs.writeFile(target, buf);
      upIndex.items = upIndex.items.filter((x) => x.hash !== hash);
      it = { id: crypto.randomUUID(), file: path.basename(target), name: base, mime, size: buf.length, w: req.w || 0, h: req.h || 0, hash, added: Date.now(), used: Date.now() };
      upIndex.items.push(it);
      await upWrite();
      return upOut(it);
    }
    case 'read': {
      const it = upIndex.items.find((x) => x.id === req.id);
      if (!it) throw new Error('That upload is gone.');
      const p = path.join(UP.dir(), it.file);
      if (!(await ensureLocal(p))) throw new Error('That upload is still in iCloud and hasn’t downloaded yet.');
      it.used = Date.now(); await upWrite();
      return { data: new Uint8Array(await fs.readFile(p)), mime: it.mime, name: it.name };
    }
    case 'remove': {
      const it = upIndex.items.find((x) => x.id === req.id);
      if (!it) return true;
      try { await shell.trashItem(path.join(UP.dir(), it.file)); } catch (_) { /* already gone */ }
      upIndex.items = upIndex.items.filter((x) => x.id !== it.id);
      await upWrite();
      return true;
    }
    case 'removeMany': {
      const ids = new Set((req.ids || []).map(String));
      for (const it of upIndex.items.filter((x) => ids.has(x.id))) { try { await shell.trashItem(path.join(UP.dir(), it.file)); } catch (_) { /* already gone */ } }
      upIndex.items = upIndex.items.filter((x) => !ids.has(x.id));
      await upWrite();
      return true;
    }
    case 'reveal': { await fs.mkdir(UP.dir(), { recursive: true }); shell.openPath(UP.dir()); return true; }
    default: throw new Error('Unknown uploads request');
  }
}));

/* ---------- Photos: free photos from Unsplash ----------
   Unsplash gives a free key (an "Access Key"). It's kept on this computer only. If Oholio Design already has
   one, it's offered so there's nothing to set up twice. A photo is downloaded at full size only when it goes on
   a slide, and Unsplash is told about that download, as its API guidelines ask. */
const UNSPLASH = 'https://api.unsplash.com';
const UTM = 'utm_source=oholio_slides&utm_medium=referral';
const withUtm = (u) => (u ? u + (u.includes('?') ? '&' : '?') + UTM : '');
const secretsPath = () => path.join(app.getPath('userData'), 'keys.json');
async function readSecrets() { try { return JSON.parse(await fs.readFile(secretsPath(), 'utf8')) || {}; } catch (_) { return {}; } }
async function setSecret(name, value) {
  const sec = await readSecrets();
  if (value) sec[name] = value; else delete sec[name];
  await fs.mkdir(path.dirname(secretsPath()), { recursive: true });
  await fs.writeFile(secretsPath(), JSON.stringify(sec, null, 1), { mode: 0o600 });
}
const photoCache = new Map();
async function unsplashGet(url, key, cache = true) {
  const hit = cache && photoCache.get(url);
  if (hit && Date.now() - hit.t < 3600e3) return hit.data;
  const r = await net.fetch(url, { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  if (!r.ok) {
    let msg = text; try { const j = JSON.parse(text); msg = (j.errors && j.errors.join(' ')) || j.error || text; } catch (_) { /* plain text */ }
    throw Object.assign(new Error(String(msg).slice(0, 200) || 'answered ' + r.status), { status: r.status });
  }
  const data = JSON.parse(text);
  if (cache) { photoCache.set(url, { t: Date.now(), data }); if (photoCache.size > 200) photoCache.delete(photoCache.keys().next().value); }
  return data;
}
function photoError(err) {
  const m = String(err && err.message || err);
  if (err && (err.status === 401 || /invalid|access token|OAuth/i.test(m))) return 'Unsplash didn’t accept the key. Check it in Photos › Unsplash key.';
  if (err && (err.status === 429 || (err.status === 403 && /rate limit/i.test(m)))) return 'Unsplash allows 50 searches an hour on a new key. Try again a little later.';
  if (AI_CONN_ERR.test(m) || /TimeoutError|due to timeout/i.test(m)) return 'Couldn’t reach Unsplash. Check your internet connection.';
  return 'Unsplash: ' + m;
}
async function photoSearch(key, q, page, orient) {
  q = String(q || '').trim().slice(0, 100);
  const per = 24;
  const params = new URLSearchParams({ page: String(page || 1), per_page: String(per) });
  let url;
  if (q) {
    params.set('query', q); params.set('content_filter', 'high');
    if (orient && orient !== 'all') params.set('orientation', orient === 'square' ? 'squarish' : orient);
    url = `${UNSPLASH}/search/photos?${params}`;
  } else url = `${UNSPLASH}/photos?${params}`;
  const j = await unsplashGet(url, key);
  const list = Array.isArray(j) ? j : (j.results || []);
  const items = list.filter((p) => p && p.urls && !p.premium && !/plus\.unsplash\.com/.test(p.urls.raw || '')).map((p) => ({
    id: p.id, w: p.width, h: p.height, color: p.color || '#ddd', thumb: p.urls.small, alt: p.alt_description || p.description || '',
    author: (p.user && p.user.name) || 'Unsplash', authorUrl: withUtm(p.user && p.user.links && p.user.links.html), pageUrl: withUtm(p.links && p.links.html),
    full: p.urls.raw ? p.urls.raw + (p.urls.raw.includes('?') ? '&' : '?') + 'w=2400&q=85&fm=jpg&fit=max' : p.urls.full, track: p.links && p.links.download_location,
  }));
  return { items, more: Array.isArray(j) ? list.length === per : (page || 1) < (j.total_pages || 0) };
}
/* Oholio Design keeps its Unsplash key in its window storage; read it from there if it's on this computer */
async function keyFromDesign() {
  const dir = path.join(app.getPath('appData'), 'Oholio Design', 'Local Storage', 'leveldb');
  let names = [];
  try { names = await fs.readdir(dir); } catch (_) { return ''; }
  const found = [];
  for (const n of names.filter((x) => /\.(log|ldb)$/.test(x))) {
    let buf;
    try { buf = await fs.readFile(path.join(dir, n)); } catch (_) { continue; }
    for (const text of [buf.toString('latin1'), buf.toString('utf16le')]) {
      for (const m of text.matchAll(/"unsplash"\s*:\s*"([A-Za-z0-9_-]{30,80})"/g)) found.push(m[1]);
    }
  }
  return found.length ? found[found.length - 1] : '';
}
ipcMain.handle('photos', async (_e, req = {}) => {
  try {
    switch (req.op) {
      case 'status': return { ok: true, hasKey: !!(await readSecrets()).unsplash };
      case 'setKey': {
        const key = String(req.key || '').trim();
        if (!key) { await setSecret('unsplash', ''); return { ok: true, hasKey: false }; }
        await photoSearch(key, 'church', 1);
        await setSecret('unsplash', key);
        return { ok: true, hasKey: true };
      }
      case 'fromDesign': {
        const key = await keyFromDesign();
        if (!key) return { ok: false, error: 'No Unsplash key was found in Oholio Design on this computer.' };
        await photoSearch(key, 'church', 1);
        await setSecret('unsplash', key);
        return { ok: true, hasKey: true };
      }
      case 'search': {
        const key = (await readSecrets()).unsplash;
        if (!key) return { ok: false, needsKey: true };
        return { ok: true, ...(await photoSearch(key, req.q, req.page, req.orient)) };
      }
      case 'image': {
        const key = (await readSecrets()).unsplash;
        const url = String(req.url || '');
        if (!/^https:\/\/([a-z0-9-]+\.)*unsplash\.com\//i.test(url)) throw new Error('That address isn’t an Unsplash photo.');
        const r = await net.fetch(url, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw Object.assign(new Error('The photo didn’t download (' + r.status + ')'), { status: r.status });
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (req.track && key) unsplashGet(req.track + (req.track.includes('?') ? '&' : '?') + 'client_id=' + encodeURIComponent(key), key, false).catch(() => {});
        return { ok: true, bytes, type: r.headers.get('content-type') || 'image/jpeg' };
      }
      default: throw new Error('Unknown photo request');
    }
  } catch (err) { return { ok: false, error: photoError(err) }; }
});

/* ---------- drawing slides into pictures and PDFs ----------
   A hidden window draws a slide with the same code and fonts as the editor and takes a picture of it.
   Used for thumbnails, the phone remote, PNG/JPG export and the parts of a PowerPoint export that
   PowerPoint can't draw itself. PDF export uses a second hidden window and Chromium's PDF printer, so
   text stays real text. */
let renderWin = null, renderReady = null, renderChain = Promise.resolve();
function ensureRenderWin() {
  if (renderWin && !renderWin.isDestroyed()) return renderReady;
  renderWin = new BrowserWindow({
    show: false, width: 1920, height: 1080, useContentSize: true, frame: false, skipTaskbar: true, transparent: true, backgroundColor: '#00000000', paintWhenInitiallyHidden: true,
    webPreferences: { offscreen: true, preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  renderWin.webContents.setFrameRate(60);
  renderWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  renderWin.on('closed', () => { renderWin = null; renderReady = null; });
  renderReady = renderWin.loadFile(path.join(SRC, 'index.html'), { query: { mode: 'render' } }).then(() => renderWin.webContents.executeJavaScript('window.__renderReady'));
  return renderReady;
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function renderImage(job) {
  const run = renderChain.then(async () => {
    const d = decks.get(job.deckId);
    if (!d) return null;
    await ensureRenderWin();
    const info = await renderWin.webContents.executeJavaScript(`window.renderJob(${JSON.stringify({ ...job, ver: d.ver })})`);
    if (!info || info.error) throw new Error(info?.error || 'Nothing to draw');
    const W = Math.max(1, Math.round(info.w)), H = Math.max(1, Math.round(info.h));
    const [cw, ch] = renderWin.getContentSize();
    if (cw !== W || ch !== H) { renderWin.setContentSize(W, H); await delay(60); }
    await renderWin.webContents.executeJavaScript('window.renderSettle()');
    let img = await renderWin.webContents.capturePage();
    if (img.isEmpty() || img.getSize().width !== W) { await delay(120); img = await renderWin.webContents.capturePage(); }
    if (img.getSize().width !== W) img = img.resize({ width: W, height: H, quality: 'best' });
    return job.format === 'png' ? img.toPNG() : img.toJPEG(job.quality || 90);
  });
  renderChain = run.catch(() => null);
  return run;
}
ipcMain.handle('render-image', async (_e, job) => {
  const buf = await renderImage(job);
  return buf ? new Uint8Array(buf) : null;
});
async function renderPdf(job) {
  const d = decks.get(job.deckId);
  if (!d) throw new Error('Open the presentation first.');
  const pdfWin = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  try {
    await pdfWin.loadFile(path.join(SRC, 'index.html'), { query: { mode: 'pdf' } });
    await pdfWin.webContents.executeJavaScript('window.__renderReady');
    const info = await pdfWin.webContents.executeJavaScript(`window.pdfJob(${JSON.stringify(job)})`);
    if (!info || info.error) throw new Error(info?.error || 'Nothing to print');
    return await pdfWin.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  } finally { if (!pdfWin.isDestroyed()) pdfWin.destroy(); }
}
ipcMain.handle('render-pdf', async (_e, job) => new Uint8Array(await renderPdf(job)));

/* ---------- presenting ----------
   The slides are shown in their own full-screen window on the chosen screen. That window owns where the
   show is (slide and animation step). The presenter view, the keyboard and the phone remote send it
   commands; it sends back its state, which goes to the presenter view and to phones. */
let audienceWin = null;
let presenting = null; // { deckId, state }
function displaysOut() {
  const prim = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, i) => ({ id: d.id, label: d.label || `Screen ${i + 1}`, w: d.size.width, h: d.size.height, primary: d.id === prim.id, internal: !!d.internal }));
}
function pickDisplay() {
  const all = screen.getAllDisplays();
  const want = loadConfig().presentDisplay;
  if (want && want !== 'auto') { const d = all.find((x) => String(x.id) === String(want)); if (d) return d; }
  if (all.length < 2) return all[0];
  const here = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  return all.find((d) => d.id !== here.id) || all[0];
}
async function startPresentation({ deckId, start = 0, presenter = 'auto', rehearse = false }) {
  if (!decks.get(deckId)) throw new Error('Open the presentation first.');
  endPresentation(true);
  const all = screen.getAllDisplays();
  const many = all.length > 1;
  const wantPresenter = presenter === true || (presenter === 'auto' && many && loadConfig().presenterView !== false);
  presenting = { deckId, state: null, presenterView: wantPresenter, rehearse: !!rehearse };
  if (rehearse && !many) {
    // one screen and rehearse: the presenter view alone, with the slide shown large
    win?.webContents.send('present-event', { type: 'started', presenterView: true, rehearse: true, deckId, start });
    return { ok: true, presenterView: true };
  }
  const disp = pickDisplay();
  const b = disp.bounds;
  // On the Mac the show uses real full screen, so the red, yellow and green buttons appear when the pointer
  // goes to the top of the screen (the red one ends the show). On Windows it covers the screen.
  audienceWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, backgroundColor: '#000000', show: false, fullscreenable: true, autoHideMenuBar: true, title: 'Oholio Slides – Presenting',
    ...(isMac ? { titleBarStyle: 'hidden' } : { frame: false }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  audienceWin.setMenuBarVisibility(false);
  audienceWin.loadFile(path.join(SRC, 'index.html'), { query: { mode: 'present', deck: deckId, start: String(start) } });
  audienceWin.once('ready-to-show', () => {
    if (!audienceWin) return;
    audienceWin.setBounds(b);
    audienceWin.show();
    audienceWin.setFullScreen(true);
    audienceWin.focus();
    setTimeout(() => { if (audienceWin && !audienceWin.isDestroyed()) audienceWin.focus(); }, 900);
  });
  audienceWin.on('closed', () => { audienceWin = null; if (presenting) endPresentation(); });
  if (wantPresenter && win && !win.isDestroyed()) {
    // the presenter view fills this screen but stays a normal window, with its window buttons
    presenting.wasMax = win.isMaximized();
    win.webContents.send('present-event', { type: 'started', presenterView: true, deckId, start });
    if (!win.isFullScreen()) win.maximize();
  } else win?.webContents.send('present-event', { type: 'started', presenterView: false, deckId, start });
  remotePush();
  return { ok: true, presenterView: wantPresenter };
}
function endPresentation(silent) {
  const was = presenting;
  presenting = null;
  if (audienceWin && !audienceWin.isDestroyed()) { const w = audienceWin; audienceWin = null; if (isMac && w.isFullScreen()) { w.once('leave-full-screen', () => { if (!w.isDestroyed()) w.destroy(); }); w.setFullScreen(false); setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 1500); } else w.destroy(); }
  if (was && win && !win.isDestroyed()) {
    if (was.presenterView && !was.rehearse && !was.wasMax && win.isMaximized()) win.unmaximize();
    if (!silent) win.webContents.send('present-event', { type: 'ended' });
    win.focus();
  }
  if (!silent) remotePush();
}
ipcMain.handle('present-start', (_e, req) => startPresentation(req || {}));
ipcMain.handle('present-end', () => { endPresentation(); return true; });
ipcMain.handle('displays', () => ({ displays: displaysOut(), want: loadConfig().presentDisplay || 'auto', presenterView: loadConfig().presenterView !== false }));
ipcMain.handle('present-settings', async (_e, s = {}) => {
  const c = loadConfig();
  if ('display' in s) c.presentDisplay = String(s.display || 'auto');
  if ('presenterView' in s) c.presenterView = !!s.presenterView;
  await saveConfig();
  return { displays: displaysOut(), want: c.presentDisplay || 'auto', presenterView: c.presenterView !== false };
});
function presentCommand(cmd) {
  if (!presenting) return false;
  if (cmd && cmd.a === 'end') { endPresentation(); return true; }
  if (audienceWin && !audienceWin.isDestroyed()) audienceWin.webContents.send('present-cmd', cmd);
  else win?.webContents.send('present-cmd', cmd); // rehearsing on one screen: the presenter view runs the show
  return true;
}
ipcMain.on('present-cmd', (_e, cmd) => presentCommand(cmd));
ipcMain.on('present-state', (e, st) => {
  if (!presenting) return;
  presenting.state = st;
  if (win && !win.isDestroyed() && e.sender !== win.webContents) win.webContents.send('present-state', st);
  remotePush();
});

/* ---------- phone remote ----------
   A small web server on the local network, like Oholio Present's. A phone on the same Wi-Fi opens it (usually
   by scanning the QR code in Settings) and gets the remote page. The page receives the live state as a
   stream (server-sent events) and sends button presses back as small POST requests. Every request needs
   the 4-digit code shown in Settings. It is off until it is switched on. */
const http = require('http');
const dgram = require('dgram');
const REMOTE_PORT = 4290;
const remote = { server: null, port: 0, pin: '', state: '{}', clients: new Set(), fails: new Map(), error: '', idle: null, pref: '' };
const VIRTUAL = /(vEthernet|Hyper-V|VirtualBox|VMware|VMnet|vboxnet|Docker|WSL|Loopback|Bluetooth|Tailscale|ZeroTier|Npcap|TAP-|OpenVPN|WireGuard|utun|awdl|llw|bridge|anpi|gif|stf)/i;
function primaryIPv4() {
  return new Promise((resolve) => {
    let done = false;
    const s = dgram.createSocket('udp4');
    const fin = (ip) => { if (done) return; done = true; try { s.close(); } catch (_) { /* closed */ } resolve(ip || ''); };
    s.on('error', () => fin(''));
    try { s.connect(53, '8.8.8.8', () => { try { fin(s.address().address); } catch (_) { fin(''); } }); } catch (_) { fin(''); }
    setTimeout(() => fin(''), 1000);
  });
}
let portNames = null;
function macPortNames() {
  if (portNames || !isMac) return Promise.resolve(portNames || {});
  return new Promise((resolve) => execFile('/usr/sbin/networksetup', ['-listallhardwareports'], { timeout: 3000 }, (err, out) => {
    portNames = {};
    if (!err) String(out).split(/\n\s*\n/).forEach((b) => { const n = /Hardware Port: (.+)/.exec(b), d = /Device: (\S+)/.exec(b); if (n && d) portNames[d[1]] = n[1].trim(); });
    resolve(portNames);
  }));
}
async function lanAddresses() {
  const [primary, names] = await Promise.all([primaryIPv4(), macPortNames()]);
  const out = [], seen = new Set();
  for (const [dev, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.') || seen.has(a.address)) continue;
      seen.add(a.address);
      const name = names[dev] || dev;
      out.push({ ip: a.address, name, virt: VIRTUAL.test(dev) || VIRTUAL.test(name), primary: a.address === primary });
    }
  }
  const rank = (a) => (a.primary ? -10 : 0) + (a.virt ? 6 : 0) + (/^192\.168\./.test(a.ip) ? 0 : /^10\./.test(a.ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.ip) ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}
let fwCache = { t: 0, v: null };
function firewallStatus() {
  if (Date.now() - fwCache.t < 20000 && fwCache.v) return Promise.resolve(fwCache.v);
  const done = (v) => { fwCache = { t: Date.now(), v }; return v; };
  if (process.platform === 'win32') {
    return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-NetConnectionProfile | ForEach-Object { $_.InterfaceAlias + '=' + $_.NetworkCategory }"], { windowsHide: true, timeout: 6000 }, (err, out) => {
      const nets = err ? [] : String(out).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.lastIndexOf('='); return { name: x.slice(0, i), kind: x.slice(i + 1) }; });
      resolve(done({ os: 'win', nets, publicNet: nets.some((n) => /public/i.test(n.kind)) }));
    }));
  }
  if (isMac) {
    const fw = '/usr/libexec/ApplicationFirewall/socketfilterfw';
    return new Promise((resolve) => execFile(fw, ['--getglobalstate'], { timeout: 3000 }, (e1, o1) => execFile(fw, ['--getblockall'], { timeout: 3000 }, (e2, o2) => {
      resolve(done({ os: 'mac', on: !e1 && /enabled|State = [12]/i.test(String(o1)), blockAll: !e2 && /enabled/i.test(String(o2)) && !/disabled/i.test(String(o2)) }));
    })));
  }
  return Promise.resolve(done({ os: process.platform }));
}
function windowsFirewallFix() {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, error: 'Only needed on Windows.' });
  return new Promise((resolve) => {
    const exe = process.execPath;
    const script = path.join(os.tmpdir(), `oholio-slides-firewall-${process.pid}.cmd`);
    const lines = ['@echo off', 'chcp 65001 >nul',
      `netsh advfirewall firewall delete rule name=all program="${exe}" >nul 2>&1`,
      'netsh advfirewall firewall delete rule name="Oholio Slides phone remote" >nul 2>&1',
      `netsh advfirewall firewall add rule name="Oholio Slides phone remote" dir=in action=allow program="${exe}" enable=yes profile=any`,
      `netsh advfirewall firewall add rule name="Oholio Slides phone remote" dir=in action=allow protocol=TCP localport=${REMOTE_PORT}-${REMOTE_PORT + 9} enable=yes profile=any`,
      'exit /b %errorlevel%'];
    try { fsSync.writeFileSync(script, lines.join('\r\n') + '\r\n', 'utf8'); } catch (e) { return resolve({ ok: false, error: e.message }); }
    const ps = `$p = Start-Process -FilePath '${script.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 180000 }, (err, out, errOut) => {
      try { fsSync.unlinkSync(script); } catch (_) { /* gone */ }
      fwCache.t = 0;
      if (!err) return resolve({ ok: true });
      const msg = String(errOut || err.message || '');
      resolve({ ok: false, cancelled: /cancel/i.test(msg), error: msg.split(/\r?\n/).find((x) => x.trim()) || 'Unknown error' });
    });
  });
}
function pinOk(given) {
  const a = Buffer.from(String(given || '')), b = Buffer.from(remote.pin);
  return a.length === b.length && b.length > 0 && crypto.timingSafeEqual(a, b);
}
function tooManyFails(ip) {
  const f = remote.fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.t > 60000) { remote.fails.delete(ip); return false; }
  return f.n >= 10;
}
function noteFail(ip) {
  const f = remote.fails.get(ip);
  if (!f || Date.now() - f.t > 60000) remote.fails.set(ip, { n: 1, t: Date.now() }); else f.n++;
}
function sendClientCount() {
  win?.webContents.send('remote-clients', remote.clients.size);
  if (audienceWin && !audienceWin.isDestroyed()) audienceWin.webContents.send('remote-clients', remote.clients.size);
}
/* what phones see: the show when presenting, otherwise the presentation open in the editor */
function remoteStateNow() {
  if (presenting) {
    const st = presenting.state || {};
    const d = decks.get(presenting.deckId);
    return { presenting: true, deckId: presenting.deckId, ver: d ? d.ver : 0, ...st };
  }
  const idle = remote.idle || {};
  const d = idle.deckId ? decks.get(idle.deckId) : null;
  return { presenting: false, deckId: idle.deckId || null, ver: d ? d.ver : 0, title: idle.title || '', slide: idle.slide || 0, total: idle.total || 0, slides: idle.slides || [] };
}
function remotePush() {
  if (!remote.server) return;
  const json = JSON.stringify(remoteStateNow());
  if (json === remote.state) return;
  remote.state = json;
  for (const c of remote.clients) { try { c.res.write(`data: ${json}\n\n`); } catch (_) { /* closed */ } }
}
ipcMain.on('remote-idle', (_e, st) => { remote.idle = st && typeof st === 'object' ? st : null; remotePush(); });
const remoteThumbs = new Map();
function remoteHandler(req, res) {
  const url = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress || '';
  const send = (code, body, type) => { res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return fs.readFile(path.join(SRC, 'remote.html')).then((buf) => send(200, buf, 'text/html; charset=utf-8'), () => send(500, 'Missing remote page'));
  }
  if (req.method === 'GET' && (url.pathname === '/icon.png' || url.pathname === '/touch-icon.png')) {
    const file = url.pathname === '/touch-icon.png' ? 'remote-touch.png' : 'remote-icon.png';
    return fs.readFile(path.join(SRC, 'brand', file)).then((buf) => send(200, buf, 'image/png'), () => send(404, ''));
  }
  if (tooManyFails(ip)) return send(429, 'Too many wrong codes. Wait a minute and try again.');
  const given = req.headers['x-oholio-pin'] || url.searchParams.get('pin');
  if (!pinOk(given)) { noteFail(ip); return send(401, 'Wrong code'); }
  remote.fails.delete(ip);
  if (req.method === 'GET' && url.pathname === '/ping') return send(200, 'ok');
  if (req.method === 'GET' && url.pathname === '/thumb') {
    const deckId = String(url.searchParams.get('d') || '');
    const i = Math.max(0, parseInt(url.searchParams.get('i'), 10) || 0);
    const d = decks.get(deckId);
    if (!d) return send(404, '');
    const key = `${deckId}:${d.ver}:${i}`;
    const hit = remoteThumbs.get(key);
    const reply = (buf) => { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'Content-Length': buf.length }); res.end(buf); };
    if (hit) return reply(hit);
    return renderImage({ deckId, slide: i, width: 640, format: 'jpeg', quality: 78 }).then((buf) => {
      if (!buf) return send(404, '');
      remoteThumbs.set(key, buf);
      if (remoteThumbs.size > 400) remoteThumbs.delete(remoteThumbs.keys().next().value);
      reply(buf);
    }).catch(() => send(500, ''));
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1500\n\n');
    res.write(`data: ${JSON.stringify(remoteStateNow())}\n\n`);
    const client = { res, ping: setInterval(() => { try { res.write(': ping\n\n'); } catch (_) { /* closed */ } }, 15000) };
    remote.clients.add(client);
    sendClientCount();
    req.on('close', () => { clearInterval(client.ping); remote.clients.delete(client); sendClientCount(); });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/cmd') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let cmd = null;
      try { cmd = JSON.parse(body); } catch (_) { return send(400, 'Bad request'); }
      if (!cmd || typeof cmd.a !== 'string') return send(400, 'Bad request');
      if (cmd.a === 'start') win?.webContents.send('menu', cmd.here ? 'presentHere' : 'presentStart');
      else if (!presentCommand(cmd) && cmd.a === 'goto') win?.webContents.send('remote-goto', cmd.i);
      send(204, '');
    });
    return;
  }
  send(404, 'Not found');
}
async function remoteInfo(pref) {
  if (pref !== undefined) remote.pref = pref || '';
  const addrs = remote.server ? (await lanAddresses()).map((a) => ({ ...a, url: `http://${a.ip}:${remote.port}` })) : [];
  const sel = addrs.find((a) => a.ip === remote.pref) || addrs[0];
  if (sel) { addrs.splice(addrs.indexOf(sel), 1); addrs.unshift(sel); }
  let qr = '';
  if (sel) { try { qr = await require('qrcode').toDataURL(`${sel.url}/#k=${remote.pin}`, { margin: 1, width: 360, color: { dark: '#111111', light: '#FFFFFF' } }); } catch (_) { qr = ''; } }
  const fw = remote.server ? await firewallStatus() : null;
  return { on: !!remote.server, port: remote.port, pin: remote.pin, url: sel ? sel.url : '', addrs, qr, clients: remote.clients.size, error: remote.error, fw };
}
function remoteListen(port) {
  return new Promise((resolve) => {
    const srv = http.createServer(remoteHandler);
    srv.once('error', (err) => resolve({ err }));
    srv.listen(port, '0.0.0.0', () => resolve({ srv }));
  });
}
function newPin() { return String(crypto.randomInt(0, 10000)).padStart(4, '0'); }
async function remoteStart() {
  const c = loadConfig();
  if (!c.remotePin) { c.remotePin = newPin(); }
  remote.pin = c.remotePin;
  c.remoteOn = true; await saveConfig();
  if (remote.server) return remoteInfo();
  remote.error = '';
  for (let port = REMOTE_PORT; port < REMOTE_PORT + 10; port++) {
    const r = await remoteListen(port);
    if (r.srv) { remote.server = r.srv; remote.port = port; remote.state = ''; return remoteInfo(); }
    if (r.err && r.err.code !== 'EADDRINUSE') { remote.error = r.err.message; break; }
  }
  if (!remote.error) remote.error = 'No free network port was found.';
  return remoteInfo();
}
async function remoteStop(keepSetting) {
  for (const c of remote.clients) { clearInterval(c.ping); try { c.res.end(); } catch (_) { /* closed */ } }
  remote.clients.clear();
  if (remote.server) { remote.server.close(); if (remote.server.closeAllConnections) remote.server.closeAllConnections(); remote.server = null; }
  remote.port = 0;
  if (!keepSetting) { loadConfig().remoteOn = false; await saveConfig(); }
  sendClientCount();
}
ipcMain.handle('remote', async (_e, req = {}) => {
  switch (req.op) {
    case 'info': return remoteInfo(req.pref);
    case 'start': return remoteStart();
    case 'stop': await remoteStop(); return remoteInfo();
    case 'pin': {
      const c = loadConfig();
      c.remotePin = newPin(); remote.pin = c.remotePin; await saveConfig();
      for (const cl of remote.clients) { try { cl.res.end(); } catch (_) { /* closed */ } }
      return remoteInfo();
    }
    case 'firewall': return windowsFirewallFix();
    default: throw new Error('Unknown remote request');
  }
});

/* ---------- updates ----------
   New versions are published on GitHub (mjdesigns-dev/oholio-slides › Releases). Each launch asks GitHub
   for the newest release. On the Mac, installing downloads the zip, checks it byte for byte against the
   release's checksum, unpacks it and swaps it in once the app has quit, then opens the new version (the app
   isn't signed by Apple, so it can't use the usual macOS updater). On Windows, electron-updater downloads
   the new installer and runs it quietly. */
const UPDATE_OWNER = 'mjdesigns-dev', UPDATE_REPO = 'oholio-slides';
const DOWNLOAD_PAGE = `https://${UPDATE_OWNER}.github.io/${UPDATE_REPO}/`;
const UPDATE_API = process.env.OHOLIO_SLIDES_UPDATE_API || `https://api.github.com/repos/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest`;
const UA = { 'User-Agent': 'Oholio-Slides' };
let updateFound = null, updateBusy = false;
function newerVersion(a, b) {
  const x = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0), y = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
function appVersion() { return process.env.OHOLIO_SLIDES_TEST_VERSION || app.getVersion(); }
function bundlePath() {
  const m = app.getPath('exe').match(/^(.*?\.app)\/Contents\/MacOS\//);
  return m ? m[1] : null;
}
function selfUpdate() {
  if (process.platform === 'win32') return app.isPackaged ? { ok: true, win: true } : { ok: false, why: 'dev' };
  if (!isMac || !app.isPackaged) return { ok: false, why: 'dev' };
  const b = bundlePath();
  if (!b) return { ok: false, why: 'dev' };
  if (/\/AppTranslocation\//.test(b) || b.startsWith('/Volumes/')) return { ok: false, why: 'not-installed' };
  try { fsSync.accessSync(path.dirname(b), fsSync.constants.W_OK); fsSync.accessSync(b, fsSync.constants.W_OK); } catch (_) { return { ok: false, why: 'permission' }; }
  return { ok: true, bundle: b };
}
const runTool = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { timeout: 300000, maxBuffer: 1 << 20 }, (err, out) => (err ? rej(err) : res(String(out)))));
async function checkForUpdate() {
  if (!app.isPackaged && !process.env.OHOLIO_SLIDES_UPDATE_API) return { state: 'none', version: appVersion(), dev: true };
  const r = await net.fetch(UPDATE_API, { headers: { ...UA, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
  if (r.status === 404) return { state: 'none', version: appVersion() };
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  const j = await r.json();
  const v = String(j.tag_name || '').replace(/^v/i, '');
  if (!v || !newerVersion(v, appVersion())) return { state: 'none', version: appVersion() };
  const assets = Array.isArray(j.assets) ? j.assets : [];
  const isWin = process.platform === 'win32';
  const zip = isWin ? assets.find((a) => /\.exe$/i.test(a.name)) : assets.find((a) => /\.zip$/i.test(a.name) && /mac/i.test(a.name)) || assets.find((a) => /\.zip$/i.test(a.name));
  const yml = assets.find((a) => (isWin ? /^latest\.yml$/i : /^latest-mac\.yml$/i).test(a.name));
  updateFound = { version: v, notes: String(j.body || '').slice(0, 2000), zip: zip?.browser_download_url || null, size: zip?.size || 0, zipName: zip?.name || '', yml: yml?.browser_download_url || null };
  const can = selfUpdate();
  const has = !!updateFound.zip && !!updateFound.yml;
  return { state: 'available', version: v, current: appVersion(), notes: updateFound.notes, size: updateFound.size, canInstall: can.ok && has, why: can.ok ? (has ? null : 'no-zip') : can.why, page: DOWNLOAD_PAGE };
}
async function expectedSha512(name) {
  const r = await net.fetch(updateFound.yml, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('The update’s checksum didn’t download (' + r.status + ').');
  const text = await r.text();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*-?\s*url:\s*(.+?)\s*$/);
    if (m && m[1].replace(/^['"]|['"]$/g, '') === name) {
      for (let k = i + 1; k < Math.min(lines.length, i + 4); k++) { const s = lines[k].match(/^\s*sha512:\s*(\S+)/); if (s) return s[1]; }
    }
  }
  const top = text.match(/^path:\s*(.+)$/m), sum = text.match(/^sha512:\s*(\S+)/m);
  if (top && sum && top[1].trim() === name) return sum[1];
  throw new Error('The update’s checksum is missing, so it wasn’t installed.');
}
const SWAP_SCRIPT = `#!/bin/bash
# Oholio Slides update: waits for the app to quit, swaps in the new version, opens it.
PID="$1"; OLD="$2"; NEW="$3"; TMP="$4"
for i in $(seq 1 600); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done
BAK="$OLD.previous-version"
rm -rf "$BAK"
if mv "$OLD" "$BAK"; then
  if mv "$NEW" "$OLD" 2>/dev/null || ditto "$NEW" "$OLD"; then
    rm -rf "$BAK"
  else
    rm -rf "$OLD"; mv "$BAK" "$OLD"
  fi
fi
xattr -dr com.apple.quarantine "$OLD" 2>/dev/null
open "$OLD"
rm -rf "$TMP"
`;
async function installUpdate(sender) {
  if (updateBusy) return { ok: false, error: 'An update is already being installed.' };
  if (!updateFound || !updateFound.zip) return { ok: false, error: 'There’s no update to install. Check for updates first.' };
  const can = selfUpdate();
  if (!can.ok) return { ok: false, why: can.why, page: DOWNLOAD_PAGE };
  const progress = (m) => { try { sender.send('update-progress', m); } catch (_) { /* window closed */ } };
  updateBusy = true;
  if (can.win) return installUpdateWindows(progress);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'oholio-slides-update-'));
  try {
    const want = await expectedSha512(updateFound.zipName);
    const r = await net.fetch(updateFound.zip, { headers: { ...UA, Accept: 'application/octet-stream' } });
    if (!r.ok || !r.body) throw new Error('The download didn’t start (GitHub answered ' + r.status + ').');
    const total = +r.headers.get('content-length') || updateFound.size || 0;
    const zipPath = path.join(tmp, 'update.zip');
    const fh = await fs.open(zipPath, 'w');
    const hash = crypto.createHash('sha512');
    let got = 0, last = 0;
    try {
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        hash.update(value); await fh.write(value); got += value.length;
        if (Date.now() - last > 120) { last = Date.now(); progress({ phase: 'download', got, total }); }
      }
    } finally { await fh.close(); }
    progress({ phase: 'download', got, total: total || got });
    if (hash.digest('base64') !== want) throw new Error('The download didn’t match the release exactly, so it wasn’t installed. Try again.');
    progress({ phase: 'install' });
    const out = path.join(tmp, 'unpacked');
    await fs.mkdir(out);
    await runTool('/usr/bin/ditto', ['-x', '-k', zipPath, out]);
    const name = (await fs.readdir(out)).find((n) => n.endsWith('.app'));
    if (!name) throw new Error('The download didn’t contain the app.');
    const fresh = path.join(out, name);
    const v = (await runTool('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(fresh, 'Contents', 'Info.plist')])).trim();
    if (v !== updateFound.version) throw new Error(`The download is version ${v}, not ${updateFound.version}.`);
    await runTool('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', fresh]).catch(() => {});
    const script = path.join(tmp, 'swap.sh');
    await fs.writeFile(script, SWAP_SCRIPT, { mode: 0o755 });
    spawn('/bin/bash', [script, String(process.pid), can.bundle, fresh, tmp], { detached: true, stdio: 'ignore' }).unref();
    progress({ phase: 'restart' });
    setTimeout(() => { allowClose = true; quitting = true; app.quit(); }, 600);
    return { ok: true };
  } catch (err) {
    updateBusy = false;
    fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
    const m = String(err && err.message || err);
    return { ok: false, error: AI_CONN_ERR.test(m) ? 'Couldn’t reach GitHub to download the update. Check your internet connection.' : m };
  }
}
async function installUpdateWindows(progress) {
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.removeAllListeners('download-progress');
    autoUpdater.on('download-progress', (p) => progress({ phase: 'download', got: p.transferred || 0, total: p.total || 0 }));
    const r = await autoUpdater.checkForUpdates();
    if (!r || !r.updateInfo || !newerVersion(r.updateInfo.version, appVersion())) throw new Error('There’s no newer version to install.');
    await autoUpdater.downloadUpdate();
    progress({ phase: 'restart' });
    setTimeout(() => { allowClose = true; quitting = true; autoUpdater.quitAndInstall(true, true); }, 600);
    return { ok: true };
  } catch (err) {
    updateBusy = false;
    const m = String(err && err.message || err);
    return { ok: false, error: AI_CONN_ERR.test(m) ? 'Couldn’t reach GitHub to download the update. Check your internet connection.' : m };
  }
}
ipcMain.handle('update', async (e, req = {}) => {
  switch (req.op) {
    case 'info': return { version: appVersion(), page: DOWNLOAD_PAGE, packaged: app.isPackaged, platform: process.platform };
    case 'check':
      try { return await checkForUpdate(); } catch (err) {
        const m = String(err && err.message || err);
        return { state: 'error', error: AI_CONN_ERR.test(m) || /Timeout/i.test(m) ? 'Couldn’t reach GitHub to check for updates. Check your internet connection.' : 'Couldn’t check for updates: ' + m };
      }
    case 'install': return installUpdate(e.sender);
    case 'page': shell.openExternal(DOWNLOAD_PAGE); return true;
    default: throw new Error('Unknown update request');
  }
});

/* ---------- who's using it: the first name for the dashboard greeting ---------- */
ipcMain.handle('user-name', async () => {
  const c = loadConfig();
  if (c.userName) return c.userName;
  let full = '';
  if (isMac) { try { full = (await runTool('/usr/bin/id', ['-F'])).trim(); } catch (_) { full = ''; } }
  if (!full) { try { full = os.userInfo().username || ''; } catch (_) { full = ''; } }
  const first = full.split(/[\s._-]+/)[0] || '';
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
});
ipcMain.handle('set-user-name', async (_e, name) => { loadConfig().userName = String(name || '').slice(0, 60); await saveConfig(); return true; });

/* ---------- Satoshi: fetched once from Fontshare (free ITF license) and kept for offline use ---------- */
ipcMain.handle('brand-font', async () => {
  const dir = path.join(app.getPath('userData'), 'fonts', 'satoshi');
  const cssPath = path.join(dir, 'satoshi.css');
  try { await fs.access(cssPath); return { cssUrl: pathToFileURL(cssPath).href, cached: true }; } catch (_) { /* not cached yet */ }
  const cssUrl = 'https://api.fontshare.com/v2/css?f[]=satoshi@300,400,500,700,900,301,401,501,701,901&display=swap';
  const ua = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };
  const res = await net.fetch(cssUrl, { headers: ua });
  if (!res.ok) throw new Error('Fontshare responded ' + res.status);
  let css = await res.text();
  const woffs = [...new Set([...css.matchAll(/url\((['"]?)([^'")]+?\.woff2)\1\)/g)].map((m) => m[2]))];
  if (!woffs.length) throw new Error('No font files found');
  await fs.mkdir(dir, { recursive: true });
  for (const u of woffs) {
    const abs = u.startsWith('//') ? 'https:' + u : new URL(u, cssUrl).href;
    const r = await net.fetch(abs, { headers: ua });
    if (!r.ok) throw new Error('Font download failed');
    const name = path.basename(new URL(abs).pathname);
    await fs.writeFile(path.join(dir, name), Buffer.from(await r.arrayBuffer()));
    css = css.split(u).join('./' + name);
  }
  css = css.replace(/,\s*url\((['"]?)(?:https?:)?\/\/[^)]*\)\s*format\([^)]*\)/g, '');
  await fs.writeFile(cssPath, css);
  return { cssUrl: pathToFileURL(cssPath).href, cached: false };
});

/* ---------- Icons: free icon sets through Iconify's public API (same sets as Oholio Design) ---------- */
const ICON_API = 'https://api.iconify.design';
const ICON_SETS = ['mdi', 'ph', 'tabler', 'lucide', 'la', 'icons8', 'fluent', 'material-symbols', 'mingcute', 'carbon', 'heroicons', 'ion', 'bi', 'iconoir', 'hugeicons'];
const iconCache = new Map();
async function iconGet(url) {
  const hit = iconCache.get(url);
  if (hit && Date.now() - hit.t < 24 * 3600e3) return hit.data;
  const r = await net.fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error('The icon library answered ' + r.status), { status: r.status });
  const data = await r.json();
  iconCache.set(url, { t: Date.now(), data });
  if (iconCache.size > 400) iconCache.delete(iconCache.keys().next().value);
  return data;
}
ipcMain.handle('icons', async (_e, req = {}) => {
  try {
    if (req.op === 'search') {
      const q = String(req.q || '').trim().slice(0, 60);
      if (!q) return { ok: true, icons: [], total: 0 };
      const limit = Math.min(240, Math.max(32, +req.limit || 96)), start = Math.max(0, +req.start || 0);
      const d = await iconGet(`${ICON_API}/search?query=${encodeURIComponent(q)}&limit=${limit}&start=${start}&prefixes=${ICON_SETS.join(',')}`);
      const icons = (d.icons || []).filter((id) => ICON_SETS.includes(String(id).split(':')[0]));
      return { ok: true, icons, total: d.total || icons.length, more: (d.icons || []).length >= limit };
    }
    if (req.op === 'get') {
      const by = {};
      for (const id of (req.ids || []).slice(0, 240)) {
        const [prefix, name] = String(id).split(':');
        if (!ICON_SETS.includes(prefix) || !/^[a-z0-9-]+$/.test(name || '')) continue;
        (by[prefix] = by[prefix] || []).push(name);
      }
      const out = {};
      await Promise.all(Object.entries(by).map(async ([prefix, names]) => {
        for (let i = 0; i < names.length; i += 60) {
          const d = await iconGet(`${ICON_API}/${prefix}.json?icons=${names.slice(i, i + 60).join(',')}`);
          const W = d.width || 16, H = d.height || 16;
          for (const n of names.slice(i, i + 60)) {
            const a = d.aliases && d.aliases[n];
            const ic = d.icons && (d.icons[n] || (a && d.icons[a.parent]));
            if (ic && typeof ic.body === 'string') out[`${prefix}:${n}`] = { body: ic.body.slice(0, 60000), width: ic.width || (a && a.width) || W, height: ic.height || (a && a.height) || H };
          }
        }
      }));
      return { ok: true, icons: out };
    }
    throw new Error('Unknown icon request');
  } catch (err) {
    const m = String(err && err.message || err);
    return { ok: false, error: AI_CONN_ERR.test(m) || /TimeoutError|due to timeout/i.test(m) ? 'Couldn’t reach the icon library. Check your internet connection.' : m };
  }
});

/* ---------- lifecycle ---------- */
function handleOpen(p) {
  if (!p || !/\.(os|oslides|pptx)$/i.test(p)) return;
  if (win && !win.isDestroyed() && rendererReady) { openPathInWindow(p); if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  pendingOpen.push(p);
  // the window was closed (the app keeps running on the Mac): open it, and the file opens once it's ready
  if (app.isReady() && (!win || win.isDestroyed())) createWindow();
}
app.on('open-file', (e, p) => { e.preventDefault(); handleOpen(p); });
const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !process.env.OHOLIO_SLIDES_USER_DATA) app.quit();
app.on('second-instance', (_e, argv) => {
  const p = argv.find((a) => /\.(os|oslides|pptx)$/i.test(a));
  if (p) handleOpen(p);
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.whenReady().then(() => {
  const allowed = ['local-fonts', 'clipboard-sanitized-write', 'fullscreen'];
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.includes(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.includes(permission));
  if (isMac && !app.isPackaged) app.dock?.setIcon?.(path.join(__dirname, 'build', 'icon.png'));
  buildMenu();
  if (!win) createWindow();
  const argFile = process.argv.slice(1).find((a) => /\.(os|oslides|pptx)$/i.test(a));
  if (argFile) handleOpen(argFile);
  if (loadConfig().remoteOn) remoteStart().catch(() => {});
  // presentations saved by older versions get their Finder previews
  setTimeout(() => iconPass().catch(() => {}), 8000);
  // after an update, tell macOS again which files this app opens (.os) so double-clicking and their icon work
  if (isMac && app.isPackaged && loadConfig().lsVersion !== app.getVersion()) {
    const bundle = path.resolve(process.execPath, '..', '..', '..');
    execFile('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', bundle], () => { loadConfig().lsVersion = app.getVersion(); saveConfig().catch(() => {}); });
  }
  screen.on('display-added', () => win?.webContents.send('displays-changed'));
  screen.on('display-removed', () => win?.webContents.send('displays-changed'));
  // clicking the Dock icon after closing the window opens it again (the hidden drawing windows don't count)
  app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
});
app.on('window-all-closed', () => { if (!staysOpen) app.quit(); });
