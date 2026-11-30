# Hibi — 自分用の日記アプリ

Notion の日記テンプレート（Diary / Gallery）を置き換える Mac アプリ。
日記は **1日1ファイルの Markdown** で保存するので、ResearchVault に置けば Android からも Syncthing＋Obsidian で読み書きできる。

## 使い方

```bash
cd ~/lab/application/Hibi
npm install
npm start            # 開発用に起動
npm run install-app  # Hibi.app を作って /Applications に入れる（Dock に置ける）
npm test             # 保存形式と Notion 取り込みのテスト
```

## 保存先

- 初期値：`~/lab/application/MDnote/ResearchVault/Diary`（無ければ `~/Documents/Hibi`）
- 左下の「保存先を変更」で変えられる

```
Diary/
  2026/2026-11-30.md          ← 1日1ファイル（同じ日に2件目は -2.md）
  attachments/2026-11/...jpg  ← 写真（iPhone の HEIC は JPEG に変換）
```

```markdown
---
title: "研究の日"
date: 2026-11-30
tags: ["研究"]
place: "研究室"
---

## 今日できたこと
- 実験を回した

## 気持ち
- 達成感

## タスク
- [x] 論文を読む

## ☆
- 紅茶がおいしかった

## 日記
本文…

## アルバム
![](../attachments/2026-11/2026-11-30-a1b2c3.jpg)
```

Obsidian・スマホで書き足しても、上の見出しのまま書けばアプリに反映される（見出しが無ければ全部「日記」の本文扱い）。

## Notion からの取り込み

1. Notion の「日記」ページ → ••• → エクスポート
2. 「Markdown & CSV」、サブページを含める・ファイルとイメージを含める をオン
3. アプリ左下「Notion から取り込む」で zip を選ぶ → 取り込むデータベース（Diary / Gallery）にチェック

- 日付の無いページ、中身が空のページ（未記入の New Diary）はスキップ
- 同じページは二度取り込まない（`notion_id` で判定）
- Gallery など Diary 以外のページにはデータベース名がタグとして付く

## ショートカット

⌘N 今日の日記 / ⌘F 検索 / Esc 閉じる / ← → 月移動 / 日記の中で Enter で項目追加・空行で Backspace で削除
