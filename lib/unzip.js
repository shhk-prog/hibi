// 外部コマンドを使わない zip 展開（Notion の大きなエクスポート＝Zip64 にも対応）
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let off = 0;
  while (off < len) {
    const n = fs.readSync(fd, buf, off, len - off, pos + off);
    if (n === 0) break;
    off += n;
  }
  return buf.subarray(0, off);
}

const u64 = (buf, o) => Number(buf.readBigUInt64LE(o));

function findEOCD(fd, size) {
  const len = Math.min(size, 65557);
  const tail = readAt(fd, size - len, len);
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) return { buf: tail, i, base: size - len };
  }
  throw new Error('zip ファイルとして読めませんでした（壊れているか、ダウンロードが途中かもしれません）');
}

function listEntries(fd, size) {
  const { buf, i, base } = findEOCD(fd, size);
  let count = buf.readUInt16LE(i + 10);
  let cdSize = buf.readUInt32LE(i + 12);
  let cdOff = buf.readUInt32LE(i + 16);
  // Zip64
  if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) {
    const locPos = base + i - 20;
    const loc = readAt(fd, locPos, 20);
    if (loc.readUInt32LE(0) === 0x07064b50) {
      const z64 = readAt(fd, u64(loc, 8), 56);
      if (z64.readUInt32LE(0) === 0x06064b50) {
        count = u64(z64, 32); cdSize = u64(z64, 40); cdOff = u64(z64, 48);
      }
    }
  }
  const cd = readAt(fd, cdOff, cdSize);
  const entries = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.length; n++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    let csize = cd.readUInt32LE(p + 20);
    let usize = cd.readUInt32LE(p + 24);
    const nlen = cd.readUInt16LE(p + 28);
    const elen = cd.readUInt16LE(p + 30);
    const clen = cd.readUInt16LE(p + 32);
    let lho = cd.readUInt32LE(p + 42);
    const nameBuf = cd.subarray(p + 46, p + 46 + nlen);
    const name = (flags & 0x800) ? nameBuf.toString('utf8') : decodeName(nameBuf);
    // Zip64 拡張フィールド
    let e = p + 46 + nlen;
    const eEnd = e + elen;
    while (e + 4 <= eEnd) {
      const id = cd.readUInt16LE(e); const sz = cd.readUInt16LE(e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (usize === 0xffffffff) { usize = u64(cd, q); q += 8; }
        if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
        if (lho === 0xffffffff) { lho = u64(cd, q); q += 8; }
      }
      e += 4 + sz;
    }
    entries.push({ name, method, csize, usize, lho });
    p = eEnd + clen;
  }
  return entries;
}

function decodeName(buf) {
  const s = buf.toString('utf8');
  if (!s.includes('�')) return s;
  try { return new TextDecoder('shift_jis').decode(buf); } catch (_) { return s; }
}

/**
 * zip を dest に展開する。読めない項目は飛ばして errors に記録する。
 * @returns {{files:number, errors:string[]}}
 */
function extractZip(zipPath, dest) {
  const fd = fs.openSync(zipPath, 'r');
  const result = { files: 0, errors: [] };
  try {
    const size = fs.fstatSync(fd).size;
    const root = path.resolve(dest);
    for (const ent of listEntries(fd, size)) {
      const rel = ent.name.replace(/\\/g, '/');
      if (rel.endsWith('/') || rel.startsWith('__MACOSX/')) continue;
      const out = path.resolve(root, rel);
      if (!out.startsWith(root + path.sep)) { result.errors.push(`${rel}: 不正なパス`); continue; }
      try {
        const lh = readAt(fd, ent.lho, 30);
        if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('ヘッダが壊れています');
        const start = ent.lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
        const comp = readAt(fd, start, ent.csize);
        let data;
        if (ent.method === 0) data = comp;
        else if (ent.method === 8) data = zlib.inflateRawSync(comp);
        else throw new Error(`未対応の圧縮形式 (${ent.method})`);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, data);
        result.files++;
      } catch (err) {
        result.errors.push(`${rel}: ${err.message}`);
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return result;
}

module.exports = { extractZip };
