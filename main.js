'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Store } = require('./lib/store');
const notion = require('./lib/notion');

let win;
let store;
let watcher;
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function defaultRoot() {
  const vault = path.join(os.homedir(), 'lab', 'application', 'MDnote', 'ResearchVault');
  if (fs.existsSync(vault)) return path.join(vault, 'Diary');
  return path.join(os.homedir(), 'Documents', 'Hibi');
}

function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch (_) { return {}; }
}
function saveSettings(s) {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2));
}

function openStore(root) {
  store = new Store(root);
  fs.mkdirSync(root, { recursive: true });
  if (watcher) watcher.close();
  let timer;
  try {
    // Syncthing などで外から変わったら画面を更新
    watcher = fs.watch(root, { recursive: true }, (_ev, file) => {
      if (!file || !String(file).endsWith('.md') || String(file).includes('.tmp-')) return;
      clearTimeout(timer);
      timer = setTimeout(() => win && win.webContents.send('vault-changed'), 400);
    });
  } catch (_) { watcher = null; }
}

function withUrls(e) {
  return { ...e, photoUrls: e.photos.map((p) => store.photoUrl(p)) };
}

function createWindow() {
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'Hibi',
    backgroundColor: '#191919',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  const s = loadSettings();
  openStore(s.root || defaultRoot());

  ipcMain.handle('settings:get', () => ({ root: store.root }));
  ipcMain.handle('settings:chooseRoot', async () => {
    const r = await dialog.showOpenDialog(win, { title: '日記を保存するフォルダ', properties: ['openDirectory', 'createDirectory'], defaultPath: store.root });
    if (r.canceled || !r.filePaths[0]) return null;
    const s2 = loadSettings(); s2.root = r.filePaths[0]; saveSettings(s2);
    openStore(r.filePaths[0]);
    return { root: store.root };
  });
  ipcMain.handle('settings:reveal', () => shell.openPath(store.root));

  ipcMain.handle('entries:list', async () => (await store.list()).map(withUrls));
  ipcMain.handle('entries:save', async (_e, entry) => withUrls(await store.save(entry)));
  ipcMain.handle('entries:delete', async (_e, rel) => {
    await shell.trashItem(store.abs(rel));
    return true;
  });
  ipcMain.handle('entries:reveal', (_e, rel) => shell.showItemInFolder(store.abs(rel)));

  ipcMain.handle('photos:choose', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '写真を追加', properties: ['openFile', 'multiSelections'],
      filters: [{ name: '画像', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif'] }],
    });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('photos:import', async (_e, paths, date) => {
    const out = [];
    for (const p of paths) {
      try { const rel = await store.importPhoto(p, date); out.push({ rel, url: store.photoUrl(rel) }); } catch (err) { console.error(err); }
    }
    return out;
  });

  let prepared = null;
  ipcMain.handle('notion:scan', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Notion のエクスポート（zip またはフォルダ）',
      properties: ['openFile', 'openDirectory'],
      filters: [{ name: 'Notion export', extensions: ['zip'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const res = await notion.scan(r.filePaths[0]);
    prepared = res.dir;
    return res;
  });
  ipcMain.handle('notion:import', async (_e, groups) => {
    if (!prepared) throw new Error('先にエクスポートを選んでください');
    return notion.runImport(store, prepared, groups, (n, total) => win.webContents.send('notion:progress', n, total));
  });

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
