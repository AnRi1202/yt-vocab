import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DATA_DIR = path.join(process.cwd(), "data");
let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const d = new Database(path.join(DATA_DIR, "yt-vocab.db"));
  d.pragma("journal_mode = WAL");
  d.exec(`
    create table if not exists captions (
      videoId text not null, lang text not null, source text not null,
      segmentsJson text not null, fetchedAt integer not null,
      primary key (videoId, lang)
    );
    create table if not exists translations (
      id integer primary key autoincrement,
      kind text not null, key text not null unique,
      en text not null, jp text not null, note text,
      createdAt integer not null
    );
    create table if not exists examples (
      id integer primary key autoincrement,
      word text not null, flavor text not null, context text not null,
      sentencesJson text not null, createdAt integer not null,
      unique (word, flavor, context)
    );
    create table if not exists favorites (
      id integer primary key autoincrement,
      word text not null, videoId text not null, videoTitle text not null,
      tStart real not null, tEnd real not null,
      contextSentence text not null, jpMeaning text not null,
      examplesJson text not null default '[]',
      deckSyncedAt integer, createdAt integer not null,
      unique (word, videoId, tStart)
    );
    create table if not exists knownOverrides (
      word text primary key, mode text not null check (mode in ('known','unknown'))
    );
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists summaries (
      videoId text primary key, title text not null default '',
      summary text not null, source text not null, createdAt integer not null
    );
    create table if not exists keywords (
      videoId text primary key, itemsJson text not null, source text not null, createdAt integer not null
    );
    create table if not exists syncLog (
      id integer primary key autoincrement, at integer not null, ok integer not null, detail text not null
    );
  `);
  // 文保存対応用の列追加（既存DBマイグレーション）
  const cols = d.prepare("select name from pragma_table_info('favorites')").all() as {
    name: string;
  }[];
  if (!cols.some((c) => c.name === "type")) {
    d.exec("alter table favorites add column type text not null default 'word'");
  }
  // 単語テスト（ライトナーボックス）用の列追加（既存DBマイグレーション）
  if (!cols.some((c) => c.name === "box")) {
    d.exec("alter table favorites add column box integer not null default 0");
  }
  if (!cols.some((c) => c.name === "nextReviewAt")) {
    d.exec("alter table favorites add column nextReviewAt integer");
  }
  if (!cols.some((c) => c.name === "reviewCount")) {
    d.exec("alter table favorites add column reviewCount integer not null default 0");
  }
  if (!cols.some((c) => c.name === "correctCount")) {
    d.exec("alter table favorites add column correctCount integer not null default 0");
  }
  // 動画以外（LINE のトーク履歴など）から取り込んだ語の出どころ。youtube 以外は videoId='' で入る
  if (!cols.some((c) => c.name === "source")) {
    d.exec("alter table favorites add column source text not null default 'youtube'");
  }
  // 取り込み済みメッセージ（同じトークを書き出し直しても新しい発言だけ処理するため）
  d.exec(`
    create table if not exists importedMessages (
      hash text primary key, source text not null, importedAt integer not null
    );
  `);
  _db = d;
  return d;
}
