// Notion の「Markdown & CSV」エクスポートを日記に取り込む
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { extractZip } = require('./unzip');
const { emptyEntry, isEmptyEntry } = require('./entry');
const { IMAGE_EXT } = require('./store');

const ID_RE = /\s+([0-9a-f]{32})$/i;
const stripId = (name) => name.replace(/\.(md|csv)$/i, '').replace(ID_RE, '').trim();
const idOf = (name) => { const m = name.replace(/\.(md|csv)$/i, '').match(ID_RE); return m ? m[1].toLowerCase() : ''; };

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

function parseDate(s) {
  if (!s) return '';
  s = s.trim();
  let m = s.match(/(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
  m = s.match(/(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); // US 形式 MM/DD/YYYY
  if (m) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  return '';
}

const PROP = {
  date: ['日付', 'date', '日時', 'day', 'created', '作成日時', 'created time', '作成日'],
  tags: ['タグ', 'tags', 'tag', 'カテゴリ', 'category'],
  place: ['場所', 'place', 'location'],
  status: ['ステータス', 'status'],
};
const propKind = (k) => Object.keys(PROP).find((kind) => PROP[kind].includes(k.trim().toLowerCase()));

const SECTION_WORDS = {
  '今日できたこと': 'done', 'できたこと': 'done',
  '気持ち': 'feelings', '気分': 'feelings',
  'タスク': 'tasks', 'todo': 'tasks', 'to do': 'tasks',
  '☆': 'stars', '★': 'stars', '⭐': 'stars', '⭐️': 'stars',
  '日記': 'body', 'diary': 'body', 'メモ': 'body',
};

function cleanMarker(line) {
  return line
    .replace(/<[^>]+>/g, '')
    .replace(/^\s*(#{1,6}\s+|>\s*)/, '')
    .replace(/\*\*|__|~~/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2190}-\u{21FF}\u{2700}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{2600}-\u{2604}\u{2607}-\u{26FF}]/gu, '')
    .trim()
    .toLowerCase();
}

/** 1ページ分の Markdown を読む */
function parsePage(text, mdAbs) {
  const lines = text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  let title = '';
  if (i < lines.length && /^#\s+/.test(lines[i])) { title = lines[i].replace(/^#\s+/, '').trim(); i++; }
  while (i < lines.length && !lines[i].trim()) i++;

  const props = {};
  while (i < lines.length && /^[^:：\s][^:：]{0,30}[:：]\s?.*/.test(lines[i]) && !/^\s*[-*+]\s/.test(lines[i]) && !/^https?:/.test(lines[i])) {
    const m = lines[i].match(/^([^:：]+)[:：]\s?(.*)$/);
    props[m[1].trim()] = m[2].trim();
    i++;
  }

  const e = emptyEntry('');
  e.title = /^(New Diary|Untitled|無題)$/i.test(title) ? '' : title;
  for (const [k, v] of Object.entries(props)) {
    const kind = propKind(k);
    if (kind === 'date' && !e.date) e.date = parseDate(v);
    else if (kind === 'tags') e.tags = v.split(/\s*,\s*/).filter(Boolean);
    else if (kind === 'place') e.place = v;
    else if (kind === 'status') e.status = v;
  }

  const images = [];
  const dir = path.dirname(mdAbs);
  const addImage = (src) => {
    if (/^(https?:|data:)/.test(src)) return false;
    let p = src;
    try { p = decodeURIComponent(src); } catch (_) { /* そのまま */ }
    const abs = path.resolve(dir, p);
    if (IMAGE_EXT.test(abs) && fs.existsSync(abs)) { images.push(abs); return true; }
    return false;
  };

  let sec = 'body';
  const body = [];
  for (; i < lines.length; i++) {
    let line = lines[i];
    if (/^\s*<\/?aside>\s*$/.test(line)) continue;
    // 画像
    let hadImage = false;
    line = line.replace(/!\[[^\]]*\]\(<?([^)>]+?)>?\)/g, (all, src) => (addImage(src.split(' "')[0]) ? (hadImage = true, '') : all));
    line = line.replace(/<img\s[^>]*src="([^"]+)"[^>]*>/g, (all, src) => (addImage(src) ? (hadImage = true, '') : ''));
    if (hadImage && !line.trim()) continue;
    if (/^<aside>/.test(line.trim())) line = line.replace(/<\/?aside>/g, '');

    const marker = cleanMarker(line);
    if (marker && SECTION_WORDS[marker] && line.trim().length < 40) { sec = SECTION_WORDS[marker]; continue; }
    if (sec === 'body') { body.push(line.replace(/<\/?aside>/g, '')); continue; }
    if (!line.trim()) continue;
    if (sec === 'tasks') {
      const m = line.match(/^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/);
      if (m) { if (m[2].trim()) e.tasks.push({ text: m[2].trim(), done: m[1] !== ' ' }); continue; }
    }
    const t = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/, '').trim();
    if (!t) continue;
    if (sec === 'tasks') e.tasks.push({ text: t, done: false });
    else e[sec].push(t);
  }
  e.body = body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { entry: e, images, props, title };
}

async function walkAll(dir, exts, out = []) {
  let items;
  try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const it of items) {
    if (it.name.startsWith('.') || it.name === '__MACOSX') continue;
    const full = path.join(dir, it.name);
    if (it.isDirectory()) await walkAll(full, exts, out);
    else if (exts.test(it.name)) out.push(full);
  }
  return out;
}

/** zip なら一時フォルダに展開（中の zip も展開）してフォルダを返す */
async function prepareSource(src) {
  const st = await fsp.stat(src);
  let dir = src;
  const errors = [];
  if (st.isFile() && /\.zip$/i.test(src)) {
    dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hibi-notion-'));
    errors.push(...extractZip(src, dir).errors);
  }
  for (let round = 0; round < 3; round++) {
    const zips = await walkAll(dir, /\.zip$/i);
    if (!zips.length) break;
    for (const z of zips) {
      try { errors.push(...extractZip(z, path.join(path.dirname(z), path.basename(z, '.zip'))).errors); } catch (err) { errors.push(`${path.basename(z)}: ${err.message}`); }
      await fsp.rename(z, z + '.done').catch(() => {});
    }
  }
  return { dir, errors };
}

/** 取り込み前の下見：データベース（フォルダ）ごとの件数 */
async function scan(src) {
  const { dir, errors } = await prepareSource(src);
  const mds = await walkAll(dir, /\.md$/i);
  const groups = new Map();
  for (const md of mds) {
    const group = stripId(path.basename(path.dirname(md))) || '(トップ)';
    const text = await fsp.readFile(md, 'utf8');
    const { entry } = parsePage(text, md);
    if (!groups.has(group)) groups.set(group, { name: group, pages: 0, withDate: 0, samples: [] });
    const g = groups.get(group);
    g.pages++;
    if (entry.date) g.withDate++;
    if (g.samples.length < 3) g.samples.push(entry.title || stripId(path.basename(md)));
  }
  return { dir, errors, groups: [...groups.values()].sort((a, b) => b.withDate - a.withDate) };
}

/**
 * @param {import('./store').Store} store
 * @param {string} dir prepareSource 済みフォルダ
 * @param {string[]} groupNames 取り込むグループ
 */
async function runImport(store, dir, groupNames, onProgress = () => {}) {
  const existing = new Set((await store.list()).map((e) => e.notion_id).filter(Boolean));
  const mds = (await walkAll(dir, /\.md$/i)).filter((md) => groupNames.includes(stripId(path.basename(path.dirname(md))) || '(トップ)'));
  const result = { imported: 0, duplicate: 0, empty: 0, noDate: [], photos: 0 };
  for (let n = 0; n < mds.length; n++) {
    const md = mds[n];
    onProgress(n + 1, mds.length);
    const { entry, images } = parsePage(await fsp.readFile(md, 'utf8'), md);
    const group = stripId(path.basename(path.dirname(md)));
    // 新しい Notion の書き出しはファイル名に ID が無いので、書き出し内の位置から作る
    entry.notion_id = idOf(path.basename(md))
      || crypto.createHash('sha1').update(path.relative(dir, md).split(path.sep).join('/')).digest('hex').slice(0, 32);
    if (entry.notion_id && existing.has(entry.notion_id)) { result.duplicate++; continue; }
    if (!entry.date) { result.noDate.push(entry.title || stripId(path.basename(md))); continue; }
    for (const img of images) {
      try { entry.photos.push(await store.importPhoto(img, entry.date)); result.photos++; } catch (_) { /* 画像が読めない */ }
    }
    if (isEmptyEntry(entry)) { result.empty++; continue; }
    if (group && !/^(diary|日記)$/i.test(group) && !entry.tags.includes(group)) entry.tags.push(group);
    entry.file = null;
    await store.save(entry);
    if (entry.notion_id) existing.add(entry.notion_id);
    result.imported++;
  }
  return result;
}

module.exports = { parseDate, parsePage, scan, runImport, prepareSource };
