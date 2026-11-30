// 日記フォルダの読み書き（Electron に依存しない部分）
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { parseEntry, serializeEntry, fileNameFor } = require('./entry');

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i;

const toPosix = (p) => p.split(path.sep).join('/');

async function walk(dir, out = [], base = dir) {
  let items;
  try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const it of items) {
    if (it.name.startsWith('.')) continue;
    const full = path.join(dir, it.name);
    if (it.isDirectory()) {
      if (it.name === 'attachments') continue;
      await walk(full, out, base);
    } else if (it.isFile() && it.name.endsWith('.md')) {
      out.push(toPosix(path.relative(base, full)));
    }
  }
  return out;
}

class Store {
  constructor(root) { this.root = root; }

  abs(rel) {
    const p = path.resolve(this.root, ...rel.split('/'));
    if (!p.startsWith(path.resolve(this.root))) throw new Error('日記フォルダの外は扱えません');
    return p;
  }

  async ensure() { await fsp.mkdir(this.root, { recursive: true }); }

  async list() {
    await this.ensure();
    const files = await walk(this.root);
    const entries = [];
    for (const rel of files) {
      try {
        const text = await fsp.readFile(this.abs(rel), 'utf8');
        const e = parseEntry(text, rel);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue; // 日記以外の md は無視
        entries.push(e);
      } catch (_) { /* 読めないファイルは飛ばす */ }
    }
    entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.file < b.file ? -1 : 1));
    return entries;
  }

  async read(rel) {
    return parseEntry(await fsp.readFile(this.abs(rel), 'utf8'), rel);
  }

  async uniqueName(date, except) {
    let rel = fileNameFor(date);
    for (let i = 2; ; i++) {
      if (rel === except || !fs.existsSync(this.abs(rel))) return rel;
      rel = fileNameFor(date).replace(/\.md$/, `-${i}.md`);
    }
  }

  /** 保存。日付が変わったらファイル名も移す。保存後のエントリを返す */
  async save(entry) {
    await this.ensure();
    let rel = entry.file;
    const sameDay = rel && path.posix.basename(rel).startsWith(entry.date);
    if (!sameDay) rel = await this.uniqueName(entry.date, null);
    const target = this.abs(rel);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const tmp = target + '.tmp-' + process.pid;
    await fsp.writeFile(tmp, serializeEntry(entry, rel), 'utf8');
    await fsp.rename(tmp, target);
    if (entry.file && entry.file !== rel) {
      try { await fsp.unlink(this.abs(entry.file)); } catch (_) { /* もう無い */ }
    }
    return { ...entry, file: rel };
  }

  /** 画像を attachments/YYYY-MM/ にコピーして日記フォルダ相対パスを返す */
  async importPhoto(srcPath, date) {
    const month = date.slice(0, 7);
    const dir = path.join(this.root, 'attachments', month);
    await fsp.mkdir(dir, { recursive: true });
    let ext = path.extname(srcPath).toLowerCase() || '.jpg';
    const id = crypto.randomBytes(3).toString('hex');
    const heic = ext === '.heic' || ext === '.heif';
    if (heic) ext = '.jpg';
    const name = `${date}-${id}${ext}`;
    const dest = path.join(dir, name);
    if (heic && process.platform === 'darwin') {
      // iPhone の HEIC は表示できないので macOS の sips で JPEG に変換
      await new Promise((res, rej) => execFile('sips', ['-s', 'format', 'jpeg', srcPath, '--out', dest], (err) => (err ? rej(err) : res())));
    } else {
      await fsp.copyFile(srcPath, heic ? dest.replace(/\.jpg$/, path.extname(srcPath)) : dest);
    }
    return toPosix(path.relative(this.root, dest));
  }

  photoUrl(rel) {
    if (rel.startsWith('wiki:')) {
      const name = rel.slice(5);
      const guess = [path.join(this.root, 'attachments', name), path.join(this.root, name), path.join(path.dirname(this.root), name)];
      const hit = guess.find((g) => fs.existsSync(g));
      return hit ? require('url').pathToFileURL(hit).href : '';
    }
    return require('url').pathToFileURL(this.abs(rel)).href;
  }
}

module.exports = { Store, walk, IMAGE_EXT };
