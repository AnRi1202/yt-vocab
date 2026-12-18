import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { syncVault } from "@/lib/git";
import { getSetting } from "@/lib/settings";
import { invalidateKnown } from "@/lib/known-words";
import type { Card } from "@/lib/deck";

interface FavRow {
  id: number;
  word: string;
  jpMeaning: string;
  examplesJson: string;
  contextSentence: string;
}

function toCard(r: FavRow): Card {
  let example = "";
  try {
    const ex = JSON.parse(r.examplesJson);
    if (Array.isArray(ex) && ex.length) example = String(ex[0]);
  } catch {
    // ignore
  }
  return {
    word: r.word,
    meaning: r.jpMeaning || "（意味未設定）",
    example: example || r.contextSentence || `I want to use the word "${r.word}" correctly.`,
  };
}

export async function GET() {
  const pending = (
    db().prepare("select count(*) as n from favorites where deckSyncedAt is null").get() as {
      n: number;
    }
  ).n;
  const logs = db()
    .prepare("select at, ok, detail from syncLog order by id desc limit 10")
    .all();
  return NextResponse.json({ pending, logs });
}

// 同時 POST で pull/commit/push が絡み合うと片方の rebase --abort が他方を壊すので1本直列化する
let syncing = false;

export async function POST() {
  if (syncing) return NextResponse.json({ error: "同期実行中です" }, { status: 409 });
  syncing = true;
  try {
    const rows = db()
      .prepare("select id, word, jpMeaning, examplesJson, contextSentence from favorites where deckSyncedAt is null")
      .all() as FavRow[];
    if (!rows.length) return NextResponse.json({ added: 0, skipped: 0, ok: true, log: ["同期待ちなし"] });

    const vaultPath = getSetting("vaultPath");
    if (!vaultPath) {
      return NextResponse.json({ ok: false, log: ["設定で Vault の絶対パスを指定してください"] }, { status: 400 });
    }
    const result = await syncVault(vaultPath, rows.map(toCard));
    if (result.ok) {
      const now = Date.now();
      const stmt = db().prepare("update favorites set deckSyncedAt=? where id=?");
      db().transaction(() => {
        for (const r of rows) stmt.run(now, r.id);
      })();
      invalidateKnown();
    }
    db()
      .prepare("insert into syncLog(at,ok,detail) values(?,?,?)")
      .run(Date.now(), result.ok ? 1 : 0, `+${result.added}/skip ${result.skipped} :: ${result.log.join(" | ")}`.slice(0, 1000));
    return NextResponse.json(result);
  } finally {
    syncing = false;
  }
}
