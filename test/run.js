// node test/run.js — Electron なしで保存形式と Notion 取り込みを確かめる
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseEntry, serializeEntry } = require('../lib/entry');
const { Store } = require('../lib/store');
const notion = require('../lib/notion');

(async () => {
  // 1. 往復
  const e = {
    file: null, date: '2026-11-30', title: '研究の日 "quote"', status: '書いた', tags: ['研究', 'カフェ'], place: '研究室',
    done: ['実験を回した', 'SST-Merge: 図を直した'], feelings: ['ちょっと疲れた'], tasks: [{ text: '論文を読む', done: true }, { text: '洗濯', done: false }],
    stars: ['紅茶がおいしかった'], body: '今日は寒かった。\n\n## 見出しっぽい行も\n本文として残る', photos: ['attachments/2026-11/a b.jpg'], notion_id: '', extra: ['mood: "good"'],
  };
  const md = serializeEntry(e, '2026/2026-11-30.md');
  const back = parseEntry(md, '2026/2026-11-30.md');
  for (const k of ['date', 'title', 'status', 'place', 'body']) assert.strictEqual(back[k], e[k], k);
  assert.deepStrictEqual(back.tags, e.tags);
  assert.deepStrictEqual(back.done, e.done);
  assert.deepStrictEqual(back.tasks, e.tasks);
  assert.deepStrictEqual(back.photos, e.photos);
  assert.deepStrictEqual(back.extra, e.extra);
  assert.ok(md.includes('![](../attachments/2026-11/a%20b.jpg)'));
  console.log('✓ Markdown 往復');

  // 2. Obsidian で手書きした日記も読める
  const hand = parseEntry('---\ndate: 2026-12-01\ntags:\n  - 散歩\n---\n普通に書いた本文\n', '2026/2026-12-01.md');
  assert.strictEqual(hand.body, '普通に書いた本文');
  assert.deepStrictEqual(hand.tags, ['散歩']);
  console.log('✓ 手書き Markdown');

  // 3. Store
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hibi-test-'));
  const store = new Store(path.join(tmp, 'Diary'));
  const img = path.join(tmp, 'p.png');
  fs.writeFileSync(img, Buffer.from('89504e470d0a1a0a', 'hex'));
  const rel = await store.importPhoto(img, '2026-11-30');
  let s1 = await store.save({ ...e, photos: [rel] });
  assert.strictEqual(s1.file, '2026/2026-11-30.md');
  const s2 = await store.save({ ...e, file: null, title: '2件目' });
  assert.strictEqual(s2.file, '2026/2026-11-30-2.md');
  s1 = await store.save({ ...s1, date: '2026-12-02' }); // 日付変更でファイル移動
  assert.strictEqual(s1.file, '2026/2026-12-02.md');
  assert.ok(!fs.existsSync(store.abs('2026/2026-11-30.md')));
  const list = await store.list();
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].date, '2026-12-02');
  assert.strictEqual(list[0].photos[0], rel);
  assert.ok(fs.existsSync(store.abs(list[0].photos[0])));
  console.log('✓ 保存・日付変更・一覧');

  // 4. Notion 形式
  assert.strictEqual(notion.parseDate('November 30, 2026'), '2026-11-30');
  assert.strictEqual(notion.parseDate('September 18, 2024 1:00 AM'), '2024-09-18');
  assert.strictEqual(notion.parseDate('2025/06/19 0:27'), '2025-06-19');
  assert.strictEqual(notion.parseDate('2025年6月9日'), '2025-06-09');
  const exp = path.join(tmp, 'export');
  const dbDir = path.join(exp, '日記 1234567890abcdef1234567890abcdef', 'Diary 0123456789abcdef0123456789abcdef');
  fs.mkdirSync(path.join(dbDir, '海に行った 11112222333344445555666677778888'), { recursive: true });
  fs.writeFileSync(path.join(dbDir, '海に行った 11112222333344445555666677778888', 'IMG_0001.jpeg'), 'x');
  fs.writeFileSync(path.join(dbDir, '海に行った 11112222333344445555666677778888.md'), [
    '# 海に行った', '', 'ステータス: Done', 'タグ: 旅行, 友達', '日付: July 5, 2026', '場所: 江ノ島', 'アルバム: 夏 (../Gallery/夏.md)', '',
    '<aside>', '<img src="https://www.notion.so/icons/compose_gray.svg" alt="x" width="40px" />', '', '**今日できたこと**', '', '- 泳いだ', '- かき氷', '', '</aside>',
    '<aside>', '➡️ **気持ち**', '', '- たのしい', '</aside>',
    '<aside>', '✔️ **タスク**', '', '- [x] 日焼け止め', '- [ ] 写真整理', '</aside>',
    '<aside>', '💡 ☆', '', '- 夕日', '</aside>',
    '', '# 日記', '', '朝から電車で向かった。', '', '![IMG_0001.jpeg](%E6%B5%B7%E3%81%AB%E8%A1%8C%E3%81%A3%E3%81%9F%2011112222333344445555666677778888/IMG_0001.jpeg)', '',
  ].join('\n'));
  fs.writeFileSync(path.join(dbDir, 'New Diary aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md'), '# New Diary\n\nステータス: Not started\n日付: November 30, 2026\n\n<aside>\n**今日できたこと**\n\n- \n</aside>\n');
  fs.writeFileSync(path.join(dbDir, '日付なし bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.md'), '# 日付なし\n\nステータス: Not started\n\nなにか\n');
  const moodDir = path.join(exp, '日記 1234567890abcdef1234567890abcdef', 'Mood cccccccccccccccccccccccccccccccc');
  fs.mkdirSync(moodDir, { recursive: true });
  fs.writeFileSync(path.join(moodDir, '作業を頑張った dddddddddddddddddddddddddddddddd.md'), '# 作業を頑張った\n\n気分: 幸せ\n日付: September 18, 2024 1:00 AM\n');

  const sc = await notion.scan(exp);
  const diary = sc.groups.find((g) => g.name === 'Diary');
  assert.strictEqual(diary.pages, 3);
  assert.ok(sc.groups.find((g) => g.name === 'Mood'));
  const store2 = new Store(path.join(tmp, 'Diary2'));
  const r = await notion.runImport(store2, sc.dir, ['Diary']);
  assert.strictEqual(r.imported, 1);
  assert.strictEqual(r.empty, 1);
  assert.strictEqual(r.noDate.length, 1);
  assert.strictEqual(r.photos, 1);
  const [imp] = await store2.list();
  assert.strictEqual(imp.title, '海に行った');
  assert.strictEqual(imp.date, '2026-07-05');
  assert.strictEqual(imp.place, '江ノ島');
  assert.deepStrictEqual(imp.tags, ['旅行', '友達']);
  assert.deepStrictEqual(imp.done, ['泳いだ', 'かき氷']);
  assert.deepStrictEqual(imp.feelings, ['たのしい']);
  assert.deepStrictEqual(imp.tasks, [{ text: '日焼け止め', done: true }, { text: '写真整理', done: false }]);
  assert.deepStrictEqual(imp.stars, ['夕日']);
  assert.strictEqual(imp.body, '朝から電車で向かった。');
  assert.strictEqual(imp.photos.length, 1);
  assert.ok(fs.existsSync(store2.abs(imp.photos[0])));
  const again = await notion.runImport(store2, sc.dir, ['Diary']);
  assert.strictEqual(again.imported, 0);
  assert.strictEqual(again.duplicate, 1);
  console.log('✓ Notion 取り込み（重複スキップ含む）');
  console.log('\n' + fs.readFileSync(store2.abs(imp.file), 'utf8'));
})().catch((err) => { console.error(err); process.exit(1); });

// 5. zip（Zip64・ID なし・入れ子）
(async () => {
  await new Promise((r) => setTimeout(r, 50));
  const { execFileSync } = require('child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hibi-zip-'));
  const zip = path.join(tmp, 'ExportBlock.zip');
  execFileSync('python3', [path.join(__dirname, 'zip.py'), zip]);
  const sc = await notion.scan(zip);
  assert.deepStrictEqual(sc.errors, []);
  const names = sc.groups.map((g) => g.name).sort();
  assert.deepStrictEqual(names, ['Diary DB テンプレ', 'Galleryテンプレ']);
  const st = new Store(path.join(tmp, 'Diary'));
  const r = await notion.runImport(st, sc.dir, names);
  assert.strictEqual(r.imported, 2);
  assert.strictEqual(r.photos, 2);
  const r2 = await notion.runImport(st, sc.dir, names);
  assert.strictEqual(r2.duplicate, 2);
  const list = await st.list();
  assert.ok(list.find((e) => e.title === '海に行った' && e.done[0] === '泳いだ' && e.body === '楽しかった'));
  assert.ok(list.find((e) => e.date === '2024-12-16' && e.tags.includes('Galleryテンプレ') && e.photos.length === 1));
  console.log('✓ zip 展開（Zip64・入れ子・ID なし）');
})().catch((err) => { console.error(err); process.exit(1); });
