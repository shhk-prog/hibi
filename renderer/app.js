'use strict';
/* global hibi */

// ---------- 小道具 ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const $ = (s) => document.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const fmtDate = (s) => { const d = new Date(s + 'T00:00:00'); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
const clone = (o) => JSON.parse(JSON.stringify(o));

function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---------- 状態 ----------
const state = {
  view: 'calendar',
  month: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  entries: [],
  query: '',
  editing: null, // 編集中の日記
};

async function reload() {
  try { state.entries = await hibi.list(); } catch (e) { console.error(e); toast('読み込みに失敗しました'); }
  render();
}

function emptyEntry(date) {
  return { file: null, date, title: '', status: '', tags: [], place: '', done: [], feelings: [], tasks: [], stars: [], body: '', photos: [], photoUrls: [], notion_id: '', extra: [] };
}

function entryText(e) {
  return [e.title, e.place, e.body, ...e.tags, ...e.done, ...e.feelings, ...e.stars, ...e.tasks.map((t) => t.text)].join('\n').toLowerCase();
}
function filtered() {
  const q = state.query.trim().toLowerCase();
  if (!q) return state.entries;
  const words = q.split(/\s+/);
  return state.entries.filter((e) => { const t = entryText(e); return words.every((w) => t.includes(w)); });
}
function snippet(e) {
  const s = e.body || [...e.done, ...e.feelings, ...e.stars].join(' / ');
  return s.replace(/[#>*_`]/g, '').replace(/\s+/g, ' ').slice(0, 160);
}

// ---------- 画面 ----------
function render() {
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  const view = $('#view');
  view.replaceChildren();
  if (state.view === 'calendar') renderCalendar(view);
  else if (state.view === 'list') renderList(view);
  else renderGallery(view);
}

function renderCalendar(view) {
  const m = state.month;
  const byDate = new Map();
  for (const e of filtered()) { if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); }
  const total = state.entries.filter((e) => e.date.startsWith(`${m.getFullYear()}-${pad(m.getMonth() + 1)}`)).length;

  view.append(
    h('div', { class: 'bar' }, 'DIARY'),
    h('div', { class: 'toolbar' },
      h('div', { class: 'month' }, `${m.getFullYear()}年 ${m.getMonth() + 1}月`, h('span', { class: 'count', style: 'margin-left:10px;font-weight:400' }, `${total}件`)),
      h('button', { class: 'tb-btn', onclick: () => moveMonth(-1), title: '前の月' }, '‹'),
      h('button', { class: 'tb-btn', onclick: () => { const d = new Date(); state.month = new Date(d.getFullYear(), d.getMonth(), 1); render(); } }, 'Today'),
      h('button', { class: 'tb-btn', onclick: () => moveMonth(1), title: '次の月' }, '›'),
      h('button', { class: 'tb-btn primary', onclick: () => openNew(todayStr()) }, 'New')),
    h('div', { class: 'cal-head' }, WD.map((w) => h('div', {}, w))),
  );

  const start = new Date(m); start.setDate(1 - m.getDay());
  const end = new Date(m.getFullYear(), m.getMonth() + 1, 0);
  const days = Math.ceil((end.getDate() + m.getDay()) / 7) * 7;
  const cal = h('div', { class: 'cal' });
  const today = todayStr();
  for (let i = 0; i < days; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const ds = ymd(d);
    const list = byDate.get(ds) || [];
    const cell = h('div', {
      class: `day${d.getMonth() !== m.getMonth() ? ' other' : ''}${ds === today ? ' today' : ''}`,
      onclick: () => (list.length ? openEntry(list[0]) : openNew(ds)),
    },
    h('button', { class: 'add', title: 'この日に書く', onclick: (ev) => { ev.stopPropagation(); openNew(ds); } }, '+'),
    h('div', { class: 'num' }, d.getDate() === 1 && d.getMonth() !== m.getMonth() ? `${d.getMonth() + 1}/1` : d.getDate()),
    list.map((e) => h('button', { class: 'chip', onclick: (ev) => { ev.stopPropagation(); openEntry(e); } },
      h('span', { class: `t${e.title ? '' : ' untitled'}` }, '✎ ', e.title || '（無題）'),
      e.photoUrls[0] ? h('img', { src: e.photoUrls[0], loading: 'lazy' }) : null)));
    cal.append(cell);
  }
  view.append(cal);
}

function moveMonth(n) { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + n, 1); render(); }

function renderList(view) {
  const list = filtered();
  view.append(
    h('div', { class: 'bar' }, state.query ? 'SEARCH' : 'DIARY'),
    h('div', { class: 'toolbar' },
      h('div', { class: 'month' }, state.query ? `「${state.query}」の検索結果` : 'すべての日記', h('span', { class: 'count', style: 'margin-left:10px;font-weight:400' }, `${list.length}件`)),
      h('button', { class: 'tb-btn primary', onclick: () => openNew(todayStr()) }, 'New')),
  );
  if (!list.length) {
    view.append(h('div', { class: 'empty' }, state.query ? '見つかりませんでした' : 'まだ日記がありません。左の「New Diary」から書き始めましょう。'));
    return;
  }
  const wrap = h('div', { class: 'list' });
  for (const e of list) {
    const d = new Date(e.date + 'T00:00:00');
    wrap.append(h('div', { class: 'row', onclick: () => openEntry(e) },
      h('div', { class: 'd' }, h('b', {}, `${d.getMonth() + 1}/${d.getDate()}`), `${d.getFullYear()} (${WD[d.getDay()]})`),
      h('div', { class: 'c' },
        h('div', { class: 'title' }, e.title || h('span', { style: 'color:var(--muted)' }, '（無題）')),
        h('div', { class: 'snip' }, snippet(e)),
        e.tags.length || e.place ? h('div', { class: 'tags' }, e.tags.map((t) => h('span', { class: 'tag' }, t)), e.place ? h('span', { class: 'tag', style: 'background:#2b3d4f;color:#d6e6f5' }, '📍 ' + e.place) : null) : null),
      e.photoUrls[0] ? h('img', { class: 'thumb', src: e.photoUrls[0], loading: 'lazy' }) : null));
  }
  view.append(wrap);
}

function allPhotos() {
  const out = [];
  for (const e of filtered()) e.photoUrls.forEach((url, i) => url && out.push({ url, entry: e, i }));
  return out;
}

function renderGallery(view) {
  const photos = allPhotos();
  view.append(
    h('div', { class: 'bar' }, 'GALLERY'),
    h('div', { class: 'toolbar' }, h('div', { class: 'month' }, '写真', h('span', { class: 'count', style: 'margin-left:10px;font-weight:400' }, `${photos.length}枚`))),
  );
  if (!photos.length) {
    view.append(h('div', { class: 'empty' }, '写真はまだありません。', h('br'), '日記を開いて「アルバム」に写真をドラッグすると、ここに並びます。'));
    return;
  }
  let cur = ''; let grid;
  photos.forEach((p, idx) => {
    const mon = p.entry.date.slice(0, 7);
    if (mon !== cur) {
      cur = mon;
      view.append(h('div', { class: 'g-month' }, `${mon.slice(0, 4)}年${Number(mon.slice(5))}月`));
      grid = h('div', { class: 'grid' }); view.append(grid);
    }
    grid.append(h('div', { class: 'tile', onclick: () => lightbox(photos, idx) },
      h('img', { src: p.url, loading: 'lazy' }),
      h('div', { class: 'cap' }, `${Number(p.entry.date.slice(8))}日 ${p.entry.title || ''}`)));
  });
}

function lightbox(photos, idx) {
  const lb = h('div', { class: 'lb' });
  const show = () => {
    const p = photos[idx];
    lb.replaceChildren(
      h('button', { class: 'close', onclick: close }, '✕'),
      photos.length > 1 ? h('button', { class: 'nav prev', onclick: (e) => { e.stopPropagation(); idx = (idx - 1 + photos.length) % photos.length; show(); } }, '‹') : null,
      h('img', { src: p.url, onclick: (e) => e.stopPropagation() }),
      h('div', { class: 'cap' }, fmtDate(p.entry.date), p.entry.title ? ` ${p.entry.title}` : '',
        p.entry.file ? h('button', { class: 'tb-btn', style: 'border:1px solid #555', onclick: (e) => { e.stopPropagation(); close(); const fresh = state.entries.find((x) => x.file === p.entry.file) || p.entry; openEntry(fresh); } }, '日記を開く') : null),
      photos.length > 1 ? h('button', { class: 'nav next', onclick: (e) => { e.stopPropagation(); idx = (idx + 1) % photos.length; show(); } }, '›') : null,
    );
  };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft') { idx = (idx - 1 + photos.length) % photos.length; show(); }
    else if (e.key === 'ArrowRight') { idx = (idx + 1) % photos.length; show(); }
  };
  function close() { lb.remove(); window.removeEventListener('keydown', key, true); }
  lb.addEventListener('click', close);
  window.addEventListener('keydown', key, true);
  show();
  document.body.append(lb);
}

// ---------- エディタ ----------
let saveTimer = null;
let saveChain = Promise.resolve();
let dirty = false;

function openNew(date) { openEditor(emptyEntry(date)); }
function openEntry(e) { openEditor(clone(e)); }

function isBlank(e) {
  return !e.title.trim() && !e.body.trim() && !e.place.trim() && !e.tags.length && !e.photos.length
    && !e.done.some((s) => s.trim()) && !e.feelings.some((s) => s.trim()) && !e.stars.some((s) => s.trim()) && !e.tasks.some((t) => t.text.trim());
}

function scheduleSave() {
  dirty = true;
  setStatus('編集中…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 500);
}

function flushSave() {
  clearTimeout(saveTimer);
  const e = state.editing;
  if (!e || !dirty) return saveChain;
  dirty = false;
  if (!e.file && isBlank(e)) { setStatus(''); return saveChain; }
  const snapshot = clone(e);
  saveChain = saveChain.then(async () => {
    try {
      const saved = await hibi.save(snapshot);
      if (state.editing === e) e.file = saved.file;
      const i = state.entries.findIndex((x) => x.file === snapshot.file || x.file === saved.file);
      if (i >= 0) state.entries[i] = saved; else state.entries.push(saved);
      state.entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      if (state.editing === e && !dirty) setStatus('保存しました');
    } catch (err) {
      console.error(err); setStatus('保存に失敗しました'); toast('保存に失敗しました: ' + err.message, 4000);
    }
  });
  return saveChain;
}

function setStatus(s) { const el = $('#ed-status'); if (el) el.textContent = s; }

async function closeEditor() {
  await flushSave();
  state.editing = null;
  $('#modal').classList.add('hidden');
  $('#modal').replaceChildren();
  render();
}

function listEditor(arr, { placeholder = 'List', tasks = false } = {}) {
  const box = h('div', { class: 'items' });
  if (!arr.length) arr.push(tasks ? { text: '', done: false } : '');
  const draw = (focusIdx, caretEnd = true) => {
    let toFocus = null;
    box.replaceChildren();
    arr.forEach((val, i) => {
      const text = tasks ? val.text : val;
      const input = h('input', {
        type: 'text', value: text, placeholder: i === 0 && arr.length === 1 ? placeholder : '',
        oninput: (ev) => { if (tasks) arr[i].text = ev.target.value; else arr[i] = ev.target.value; scheduleSave(); },
        onkeydown: (ev) => {
          if (ev.isComposing || ev.keyCode === 229) return;
          if (ev.key === 'Enter') {
            ev.preventDefault();
            const pos = ev.target.selectionStart; const full = ev.target.value;
            if (tasks) { arr[i].text = full.slice(0, pos); arr.splice(i + 1, 0, { text: full.slice(pos), done: false }); }
            else { arr[i] = full.slice(0, pos); arr.splice(i + 1, 0, full.slice(pos)); }
            scheduleSave(); draw(i + 1, false);
          } else if (ev.key === 'Backspace' && ev.target.selectionStart === 0 && ev.target.selectionEnd === 0 && i > 0) {
            ev.preventDefault();
            const rest = ev.target.value;
            const prevLen = (tasks ? arr[i - 1].text : arr[i - 1]).length;
            if (tasks) arr[i - 1].text += rest; else arr[i - 1] += rest;
            arr.splice(i, 1); scheduleSave(); draw(i - 1, prevLen);
          } else if (ev.key === 'ArrowUp' && i > 0) { ev.preventDefault(); box.children[i - 1].querySelector('input[type=text]').focus(); }
          else if (ev.key === 'ArrowDown' && i < arr.length - 1) { ev.preventDefault(); box.children[i + 1].querySelector('input[type=text]').focus(); }
        },
      });
      const row = h('div', { class: `item${tasks && val.done ? ' checked' : ''}` },
        tasks ? h('input', { type: 'checkbox', checked: val.done, onchange: (ev) => { arr[i].done = ev.target.checked; row.classList.toggle('checked', ev.target.checked); scheduleSave(); } })
          : h('span', { class: 'dot' }),
        input);
      box.append(row);
      if (i === focusIdx) toFocus = input;
    });
    if (toFocus) { toFocus.focus(); const p = caretEnd === true ? toFocus.value.length : caretEnd === false ? 0 : caretEnd; toFocus.setSelectionRange(p, p); }
  };
  draw(-1);
  return box;
}

function tagEditor(e) {
  const wrap = h('div', { class: 'tag-input' });
  const all = [...new Set(state.entries.flatMap((x) => x.tags))].sort();
  const dl = h('datalist', { id: 'tag-list' }, all.map((t) => h('option', { value: t })));
  const draw = () => {
    const input = h('input', {
      type: 'text', placeholder: e.tags.length ? '' : 'タグを追加（Enter）', list: 'tag-list',
      onkeydown: (ev) => {
        if (ev.isComposing || ev.keyCode === 229) return;
        const v = ev.target.value.trim().replace(/,$/, '');
        if ((ev.key === 'Enter' || ev.key === ',') && v) {
          ev.preventDefault(); if (!e.tags.includes(v)) e.tags.push(v); scheduleSave(); draw(); wrap.querySelector('input').focus();
        } else if (ev.key === 'Backspace' && !ev.target.value && e.tags.length) {
          e.tags.pop(); scheduleSave(); draw(); wrap.querySelector('input').focus();
        }
      },
      onblur: (ev) => { const v = ev.target.value.trim(); if (v && !e.tags.includes(v)) { e.tags.push(v); scheduleSave(); draw(); } },
    });
    input.setAttribute('list', 'tag-list');
    wrap.replaceChildren(
      ...e.tags.map((t, i) => h('span', { class: 'tag' }, t, h('button', { title: '外す', onclick: () => { e.tags.splice(i, 1); scheduleSave(); draw(); } }, '✕'))),
      input, dl);
  };
  draw();
  return wrap;
}

function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }

function openEditor(e) {
  state.editing = e;
  dirty = false;
  if (!e.photoUrls) e.photoUrls = [];
  const modal = $('#modal');

  const body = h('textarea', {
    class: 'ed-body', value: e.body, placeholder: '今日のことを自由に…',
    oninput: (ev) => { e.body = ev.target.value; autoGrow(ev.target); scheduleSave(); },
  });

  const album = h('div', { class: 'album' });
  const addPhotos = async (paths) => {
    if (!paths.length) return;
    const res = await hibi.importPhotos(paths, e.date);
    for (const r of res) { e.photos.push(r.rel); e.photoUrls.push(r.url); }
    if (res.length < paths.length) toast('読み込めない写真がありました');
    drawAlbum(); scheduleSave();
  };
  const drawAlbum = () => {
    album.replaceChildren(
      ...e.photos.map((p, i) => h('div', { class: 'ph' },
        h('img', { src: e.photoUrls[i] || '', onclick: () => lightbox(e.photos.map((_, j) => ({ url: e.photoUrls[j], entry: { ...e, file: null }, i: j })), i) }),
        h('button', { class: 'rm', title: 'アルバムから外す', onclick: () => { e.photos.splice(i, 1); e.photoUrls.splice(i, 1); drawAlbum(); scheduleSave(); } }, '✕'))),
      h('div', { class: 'drop', onclick: async () => addPhotos(await hibi.choosePhotos()) }, '＋ 写真を追加', h('br'), 'ここにドラッグ'),
    );
  };
  drawAlbum();

  const dateInput = h('input', {
    type: 'date', value: e.date,
    onchange: (ev) => { if (/^\d{4}-\d{2}-\d{2}$/.test(ev.target.value)) { e.date = ev.target.value; sub.textContent = fmtDate(e.date); scheduleSave(); } },
  });
  const sub = h('span', { class: 'sub' }, fmtDate(e.date));

  const card = (icon, title, el) => h('div', { class: 'card' }, h('h3', {}, h('span', {}, icon), title), el);

  const sheet = h('div', { class: 'sheet', onclick: (ev) => ev.stopPropagation() },
    h('div', { class: 'sheet-top' },
      h('span', { class: 'status', id: 'ed-status' }, ''),
      h('button', { class: 'tb-btn', title: '前の日', onclick: () => jumpDay(-1) }, '‹ 前の日'),
      h('button', { class: 'tb-btn', title: '次の日', onclick: () => jumpDay(1) }, '次の日 ›'),
      h('button', { class: 'tb-btn', title: 'Finder で表示', onclick: async () => { await flushSave(); if (e.file) hibi.reveal(e.file); } }, 'Finder'),
      h('button', { class: 'tb-btn', title: '削除', onclick: () => removeEntry(e) }, '削除'),
      h('button', { class: 'tb-btn', title: '閉じる（Esc）', onclick: closeEditor }, '✕')),
    h('div', {
      class: 'ed',
      ondragover: (ev) => { ev.preventDefault(); album.querySelector('.drop').classList.add('over'); },
      ondragleave: () => album.querySelector('.drop')?.classList.remove('over'),
      ondrop: (ev) => {
        ev.preventDefault(); album.querySelector('.drop')?.classList.remove('over');
        const paths = [...ev.dataTransfer.files].filter((f) => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name)).map((f) => hibi.pathForFile(f)).filter(Boolean);
        addPhotos(paths);
      },
    },
    h('div', { class: 'ed-icon' }, '✎'),
    h('input', { class: 'ed-title', type: 'text', value: e.title, placeholder: 'New Diary', oninput: (ev) => { e.title = ev.target.value; scheduleSave(); } }),
    h('div', { class: 'props' },
      h('div', { class: 'k' }, '▦ 日付'), h('div', { class: 'v' }, dateInput),
      h('div', { class: 'k' }, '☰ タグ'), h('div', { class: 'v' }, tagEditor(e)),
      h('div', { class: 'k' }, '⌖ 場所'), h('div', { class: 'v' }, h('input', { type: 'text', value: e.place, placeholder: 'Empty', oninput: (ev) => { e.place = ev.target.value; scheduleSave(); } })),
      h('div', { class: 'k' }, '◌ ステータス'), h('div', { class: 'v' }, h('select', { onchange: (ev) => { e.status = ev.target.value; scheduleSave(); } },
        ['', '書きかけ', '書いた', ...(e.status && !['書きかけ', '書いた'].includes(e.status) ? [e.status] : [])].map((s) => h('option', { value: s, selected: s === e.status }, s || '—'))))),
    h('div', { class: 'cards' },
      card('✎', '今日できたこと', listEditor(e.done)),
      card('↗', '気持ち', listEditor(e.feelings)),
      card('✓', 'タスク', listEditor(e.tasks, { tasks: true, placeholder: 'To-do' })),
      card('💡', '☆', listEditor(e.stars))),
    h('div', { class: 'ed-bar' }, '日記', sub),
    body,
    h('div', { class: 'ed-bar', style: 'margin-top:26px' }, 'アルバム'),
    album));

  modal.replaceChildren(sheet);
  modal.onclick = closeEditor;
  modal.classList.remove('hidden');
  modal.scrollTop = 0;
  requestAnimationFrame(() => autoGrow(body));
  if (!e.file) setTimeout(() => sheet.querySelector('.ed-title').focus(), 30);
}

async function jumpDay(n) {
  const cur = state.editing; if (!cur) return;
  await flushSave();
  const d = new Date(cur.date + 'T00:00:00'); d.setDate(d.getDate() + n);
  const ds = ymd(d);
  const hit = state.entries.find((x) => x.date === ds);
  if (hit) openEntry(hit); else openNew(ds);
}

async function removeEntry(e) {
  if (!e.file) { closeEditor(); return; }
  if (!confirm(`${fmtDate(e.date)} の日記を削除しますか？\n（ゴミ箱に移動します。写真ファイルは残ります）`)) return;
  clearTimeout(saveTimer); dirty = false;
  await saveChain;
  await hibi.remove(e.file);
  state.entries = state.entries.filter((x) => x.file !== e.file);
  state.editing = null;
  $('#modal').classList.add('hidden'); $('#modal').replaceChildren();
  render(); toast('ゴミ箱に移動しました');
}

// ---------- Notion 取り込み ----------
function importDialog() {
  const modal = $('#modal');
  const dlg = h('div', { class: 'dialog', onclick: (ev) => ev.stopPropagation() });
  const close = () => { modal.classList.add('hidden'); modal.replaceChildren(); };
  const step1 = () => dlg.replaceChildren(
    h('h2', {}, 'Notion から取り込む'),
    h('p', {}, 'Notion の日記を書き出して、このアプリの日記（Markdown）に変換します。同じページは二度取り込まれません。'),
    h('ol', {},
      h('li', {}, 'Notion で「日記」ページを開き、右上の ••• →「エクスポート」'),
      h('li', {}, '形式「Markdown & CSV」、「サブページを含める」をオン、「ファイルとイメージを含める」をオン'),
      h('li', {}, 'ダウンロードした zip（展開したフォルダでも可）を次で選ぶ')),
    h('div', { class: 'actions' },
      h('button', { class: 'tb-btn', onclick: close }, 'キャンセル'),
      h('button', { class: 'tb-btn primary', onclick: pick }, 'エクスポートを選ぶ…')));
  async function pick() {
    dlg.replaceChildren(h('h2', {}, '読み込み中…'), h('p', {}, 'zip を展開してページを数えています。'));
    let res;
    try { res = await hibi.notionScan(); } catch (err) { dlg.replaceChildren(h('h2', {}, '読み込めませんでした'), h('p', {}, String(err.message || err)), h('div', { class: 'actions' }, h('button', { class: 'tb-btn', onclick: close }, '閉じる'))); return; }
    if (!res) { step1(); return; }
    if (!res.groups.length) { dlg.replaceChildren(h('h2', {}, 'ページが見つかりませんでした'), h('p', {}, '「Markdown & CSV」形式で書き出したか確認してください。'), h('div', { class: 'actions' }, h('button', { class: 'tb-btn', onclick: step1 }, '戻る'))); return; }
    const checks = res.groups.map((g) => {
      const on = /diary|日記|gallery|ギャラリー/i.test(g.name) && g.withDate > 0;
      const cb = h('input', { type: 'checkbox', checked: on, value: g.name });
      return h('label', { class: 'grp' }, cb, h('div', {},
        h('div', { class: 'n' }, g.name),
        h('div', { class: 's' }, `${g.pages}ページ（日付あり ${g.withDate}）  例: ${g.samples.join('、')}`)));
    });
    dlg.replaceChildren(
      h('h2', {}, '取り込むデータベースを選ぶ'),
      h('p', {}, '日付のあるページだけ取り込みます。Diary 以外から取り込んだページには、そのデータベース名がタグとして付きます。'),
      res.errors && res.errors.length ? h('p', { style: 'color:#e0a050' }, `zip の中の ${res.errors.length} 個のファイルは読めなかったので飛ばします（例: ${res.errors[0]}）`) : null,
      ...checks,
      h('div', { class: 'actions' },
        h('button', { class: 'tb-btn', onclick: close }, 'キャンセル'),
        h('button', { class: 'tb-btn primary', onclick: () => run(checks.map((c) => c.querySelector('input')).filter((c) => c.checked).map((c) => c.value)) }, '取り込む')));
  }
  async function run(groups) {
    if (!groups.length) { toast('データベースを選んでください'); return; }
    const bar = h('div', {});
    const label = h('p', {}, '0 / ?');
    dlg.replaceChildren(h('h2', {}, '取り込み中…'), label, h('div', { class: 'progress' }, bar));
    hibi.onNotionProgress((n, t) => { label.textContent = `${n} / ${t}`; bar.style.width = `${(n / t) * 100}%`; });
    try {
      const r = await hibi.notionImport(groups);
      await reload();
      dlg.replaceChildren(
        h('h2', {}, '取り込みました'),
        h('p', {}, `日記 ${r.imported} 件、写真 ${r.photos} 枚を取り込みました。`,
          r.duplicate ? h('br') : null, r.duplicate ? `取り込み済みのため ${r.duplicate} 件をスキップ。` : null,
          r.empty ? h('br') : null, r.empty ? `中身が空のページ ${r.empty} 件をスキップ。` : null,
          r.noDate.length ? h('br') : null, r.noDate.length ? `日付がないページ ${r.noDate.length} 件をスキップ（${r.noDate.slice(0, 5).join('、')}${r.noDate.length > 5 ? ' など' : ''}）。` : null),
        h('div', { class: 'actions' }, h('button', { class: 'tb-btn primary', onclick: close }, '閉じる')));
    } catch (err) {
      dlg.replaceChildren(h('h2', {}, '取り込みに失敗しました'), h('p', {}, String(err.message || err)), h('div', { class: 'actions' }, h('button', { class: 'tb-btn', onclick: close }, '閉じる')));
    }
  }
  step1();
  modal.replaceChildren(dlg);
  modal.onclick = close;
  modal.classList.remove('hidden');
}

// ---------- 起動 ----------
async function showRoot() {
  const s = await hibi.getSettings();
  $('#root-path').textContent = s.root.replace(/^\/Users\/[^/]+/, '~');
  $('#root-path').title = s.root;
}

document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => { state.view = b.dataset.view; render(); }));
$('#btn-new').addEventListener('click', () => {
  const hit = state.entries.find((x) => x.date === todayStr());
  if (hit) openEntry(hit); else openNew(todayStr());
});
$('#btn-import').addEventListener('click', importDialog);
$('#btn-root').addEventListener('click', async () => { const r = await hibi.chooseRoot(); if (r) { await showRoot(); await reload(); toast('保存先を変更しました'); } });
$('#root-path').addEventListener('click', () => hibi.revealRoot());
$('#search').addEventListener('input', (ev) => {
  state.query = ev.target.value;
  if (state.query && state.view === 'calendar') state.view = 'list';
  render();
});

window.addEventListener('keydown', (ev) => {
  const mod = ev.metaKey || ev.ctrlKey;
  if (ev.key === 'Escape' && !$('#modal').classList.contains('hidden')) {
    if (state.editing) closeEditor(); else { $('#modal').classList.add('hidden'); $('#modal').replaceChildren(); }
  } else if (mod && ev.key === 'n') { ev.preventDefault(); $('#btn-new').click(); }
  else if (mod && ev.key === 'f') { ev.preventDefault(); $('#search').focus(); }
  else if (mod && ev.key === 's') { ev.preventDefault(); flushSave(); }
  else if (!state.editing && $('#modal').classList.contains('hidden') && state.view === 'calendar' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    if (ev.key === 'ArrowLeft') moveMonth(-1);
    else if (ev.key === 'ArrowRight') moveMonth(1);
  }
});
window.addEventListener('beforeunload', () => { flushSave(); });

let extTimer;
hibi.onVaultChanged(() => {
  clearTimeout(extTimer);
  extTimer = setTimeout(async () => {
    const list = await hibi.list().catch(() => null);
    if (!list) return;
    state.entries = list;
    if (!state.editing) render();
  }, 300);
});

showRoot();
reload();
