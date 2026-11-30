// 日記1件 <-> Markdown の変換（Obsidian でそのまま読める形式）
'use strict';
const path = require('path').posix;

const SECTIONS = [
  { key: 'done', name: '今日できたこと', type: 'list' },
  { key: 'feelings', name: '気持ち', type: 'list' },
  { key: 'tasks', name: 'タスク', type: 'tasks' },
  { key: 'stars', name: '☆', type: 'list' },
  { key: 'body', name: '日記', type: 'text' },
  { key: 'photos', name: 'アルバム', type: 'photos' },
];
const SECTION_BY_NAME = Object.fromEntries(SECTIONS.map((s) => [s.name, s]));
SECTION_BY_NAME['★'] = SECTION_BY_NAME['☆'];
SECTION_BY_NAME['写真'] = SECTION_BY_NAME['アルバム'];

const KNOWN_KEYS = ['title', 'date', 'status', 'tags', 'place', 'notion_id'];

function emptyEntry(date) {
  return {
    file: null, date, title: '', status: '', tags: [], place: '',
    done: [], feelings: [], tasks: [], stars: [], body: '', photos: [],
    notion_id: '', extra: [],
  };
}

function parseScalar(v) {
  v = v.trim();
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch (_) { /* fallthrough */ } }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function parseList(v) {
  v = v.trim();
  if (!v) return [];
  if (v.startsWith('[')) {
    try { return JSON.parse(v).map(String); } catch (_) {
      return v.slice(1, -1).split(',').map((s) => parseScalar(s)).filter(Boolean);
    }
  }
  return v.split(',').map((s) => parseScalar(s)).filter(Boolean);
}

function splitFrontmatter(text) {
  text = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return { fm: [], rest: text };
  const end = text.indexOf('\n---', 4);
  if (end < 0) return { fm: [], rest: text };
  const fm = text.slice(4, end).split('\n');
  let rest = text.slice(end + 4);
  rest = rest.replace(/^[^\n]*\n?/, ''); // 閉じ --- の行末
  return { fm, rest };
}

function stripBullet(line) {
  return line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trimEnd();
}

/**
 * @param {string} text Markdown 全文
 * @param {string} relFile 日記フォルダからの相対パス（例 2026/2026-11-30.md）
 */
function parseEntry(text, relFile) {
  const e = emptyEntry('');
  e.file = relFile;
  const { fm, rest } = splitFrontmatter(text);

  // frontmatter
  for (let i = 0; i < fm.length; i++) {
    const line = fm[i];
    const m = line.match(/^([A-Za-z_][\w-]*):\s?(.*)$/);
    if (!m) { if (line.trim()) e.extra.push(line); continue; }
    const [, key, val] = m;
    if (key === 'tags') {
      if (val.trim()) e.tags = parseList(val);
      else { // YAML ブロックリスト
        while (i + 1 < fm.length && /^\s+-\s/.test(fm[i + 1])) e.tags.push(parseScalar(fm[++i].replace(/^\s+-\s/, '')));
      }
    } else if (KNOWN_KEYS.includes(key)) {
      e[key] = String(parseScalar(val));
    } else {
      e.extra.push(line);
      while (i + 1 < fm.length && /^\s/.test(fm[i + 1])) e.extra.push(fm[++i]);
    }
  }
  if (!e.date) {
    const m = relFile && relFile.match(/(\d{4}-\d{2}-\d{2})/);
    if (m) e.date = m[1];
  }

  // 本文のセクション
  const fileDir = relFile ? path.dirname(relFile) : '.';
  let cur = SECTION_BY_NAME['日記'];
  const bodyLines = [];
  for (const line of rest.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h && SECTION_BY_NAME[h[1]]) { cur = SECTION_BY_NAME[h[1]]; continue; }
    if (cur.type === 'text') { bodyLines.push(line); continue; }
    if (!line.trim()) continue;
    if (cur.type === 'list') {
      const t = stripBullet(line);
      e[cur.key].push(t.trim() === '' ? '' : t.replace(/^\s+/, ''));
    } else if (cur.type === 'tasks') {
      const m = line.match(/^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/);
      if (m) e.tasks.push({ text: m[2], done: m[1] !== ' ' });
      else e.tasks.push({ text: stripBullet(line).trim(), done: false });
    } else if (cur.type === 'photos') {
      const re = /!\[[^\]]*\]\(<?([^)>]+)>?\)|!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
      let m; let found = false;
      while ((m = re.exec(line))) {
        found = true;
        if (m[1]) {
          let p = m[1];
          try { p = decodeURI(p); } catch (_) { /* そのまま */ }
          e.photos.push(path.normalize(path.join(fileDir, p)));
        } else {
          e.photos.push('wiki:' + m[2]);
        }
      }
      if (!found) bodyLines.push(line);
    }
  }
  e.body = bodyLines.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
  e.done = e.done.filter((s) => s !== '');
  e.feelings = e.feelings.filter((s) => s !== '');
  e.stars = e.stars.filter((s) => s !== '');
  return e;
}

function q(s) { return JSON.stringify(String(s)); }

function serializeEntry(e, relFile) {
  const fileDir = path.dirname(relFile);
  const out = ['---'];
  out.push(`title: ${q(e.title || '')}`);
  out.push(`date: ${e.date}`);
  if (e.status) out.push(`status: ${q(e.status)}`);
  out.push(`tags: [${(e.tags || []).map(q).join(', ')}]`);
  if (e.place) out.push(`place: ${q(e.place)}`);
  if (e.notion_id) out.push(`notion_id: ${e.notion_id}`);
  for (const l of e.extra || []) out.push(l);
  out.push('---', '');

  const list = (arr) => (arr || []).filter((s) => String(s).trim() !== '').map((s) => `- ${s}`);
  out.push('## 今日できたこと', ...list(e.done), '');
  out.push('## 気持ち', ...list(e.feelings), '');
  out.push('## タスク', ...(e.tasks || []).filter((t) => t.text.trim() !== '').map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`), '');
  out.push('## ☆', ...list(e.stars), '');
  out.push('## 日記', (e.body || '').replace(/\s+$/, ''), '');
  if ((e.photos || []).length) {
    out.push('## アルバム');
    for (const p of e.photos) {
      if (p.startsWith('wiki:')) out.push(`![[${p.slice(5)}]]`);
      else out.push(`![](${encodeURI(path.relative(fileDir, p))})`);
    }
    out.push('');
  }
  return out.join('\n');
}

function fileNameFor(date) {
  return `${date.slice(0, 4)}/${date}.md`;
}

function isEmptyEntry(e) {
  const t = (e.title || '').trim();
  return (!t || /^(New Diary|Untitled|無題)$/i.test(t))
    && !e.done.length && !e.feelings.length && !e.stars.length
    && !e.tasks.some((x) => x.text.trim()) && !(e.body || '').trim() && !e.photos.length;
}

module.exports = { SECTIONS, emptyEntry, parseEntry, serializeEntry, fileNameFor, isEmptyEntry };
