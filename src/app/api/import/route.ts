import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { chatJSON } from "@/lib/gateway";
import { chatVocabMessages } from "@/lib/prompts";
import { parseChat } from "@/lib/chat-import";

/**
 * 動画以外からの単語取り込み（LINE のトーク履歴・手入力）。
 * - parse:   履歴テキスト → 未取り込みの発言だけ返す（importedMessages と hash で照合）
 * - extract: 発言 ≤80 件 → gateway で英語の語・表現を抽出（既に登録済みの語には exists）
 * - save:    選んだ語を favorites（videoId=''、source=出どころ）に入れ、発言を取り込み済みにする
 */
const MAX_TEXT = 3_000_000;
const MAX_LINES = 80;

interface Item {
  expr: string;
  jp: string;
  example: string;
}

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function existingWords(): Set<string> {
  const rows = db().prepare("select lower(word) as w from favorites").all() as { w: string }[];
  return new Set(rows.map((r) => r.w));
}

export async function GET() {
  const d = db();
  const messages = d
    .prepare("select source, count(*) as n, max(importedAt) as last from importedMessages group by source")
    .all() as { source: string; n: number; last: number }[];
  const words = d
    .prepare("select source, count(*) as n from favorites where source != 'youtube' group by source")
    .all() as { source: string; n: number }[];
  const map = new Map<string, { source: string; messages: number; words: number; last: number | null }>();
  for (const m of messages) map.set(m.source, { source: m.source, messages: m.n, words: 0, last: m.last });
  for (const w of words) {
    const cur = map.get(w.source) ?? { source: w.source, messages: 0, words: 0, last: null };
    cur.words = w.n;
    map.set(w.source, cur);
  }
  return NextResponse.json({ sources: [...map.values()] });
}

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad json");
    b = body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (b.action === "parse") {
    const text = String(b.text ?? "");
    if (!text.trim()) return NextResponse.json({ error: "テキストが空です" }, { status: 400 });
    if (text.length > MAX_TEXT) return NextResponse.json({ error: "大きすぎます（3MB まで）" }, { status: 413 });
    const { messages, noise } = parseChat(text);
    if (!messages.length && !noise) {
      return NextResponse.json({ error: "LINEのトーク履歴の形式を確認してください" }, { status: 400 });
    }
    const seen = db().prepare("select 1 from importedMessages where hash=?");
    const fresh = messages.filter((m) => !seen.get(m.hash));
    return NextResponse.json({
      total: messages.length,
      already: messages.length - fresh.length,
      noise,
      messages: fresh,
    });
  }

  if (b.action === "extract") {
    const lines = (Array.isArray(b.lines) ? b.lines : [])
      .map((l) => String(l ?? "").slice(0, 2000))
      .filter((l) => l.trim())
      .slice(0, MAX_LINES);
    if (!lines.length) return NextResponse.json({ items: [] });
    let r: { items?: unknown };
    try {
      r = await chatJSON<{ items?: unknown }>(chatVocabMessages(lines), {
        maxTokens: 4000,
        timeoutMs: 150000,
      });
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
    }
    if (!Array.isArray(r?.items)) return NextResponse.json({ error: "抽出結果の形式が不正です" }, { status: 502 });
    const have = existingWords();
    const items = r.items
      .map((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        return { expr: clean(o.expr, 100), jp: clean(o.jp, 200), example: clean(o.example, 400) };
      })
      .filter((i) => /[A-Za-z]/.test(i.expr))
      .map((i) => ({ ...i, exists: have.has(i.expr.toLowerCase()) }));
    return NextResponse.json({ items });
  }

  if (b.action === "save") {
    const source = clean(b.source, 60) || "取り込み";
    if (source.toLowerCase() === "youtube") return NextResponse.json({ error: "source 名が不正" }, { status: 400 });
    const items: Item[] = (Array.isArray(b.items) ? b.items : [])
      .slice(0, 2000)
      .map((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        return { expr: clean(o.expr, 100), jp: clean(o.jp, 200), example: clean(o.example, 400) };
      })
      .filter((i) => /[A-Za-z]/.test(i.expr));
    const hashes = (Array.isArray(b.hashes) ? b.hashes : [])
      .map((h) => String(h))
      .filter((h) => /^[0-9a-f]{40}$/.test(h));
    const d = db();
    if (!items.length && !hashes.length) {
      return NextResponse.json({ error: "英語の語句を入力してください" }, { status: 400 });
    }
    const ins = d.prepare(
      `insert or ignore into favorites(type,word,videoId,videoTitle,tStart,tEnd,contextSentence,jpMeaning,examplesJson,source,createdAt)
       values('word',@word,'',@source,0,0,@context,@jp,@examples,@source,@createdAt)`,
    );
    const mark = d.prepare("insert or ignore into importedMessages(hash,source,importedAt) values(?,?,?)");
    let added = 0;
    let skipped = 0;
    const now = Date.now();
    let marked = 0;
    d.transaction(() => {
      const have = existingWords();
      items.forEach((it, i) => {
        const key = it.expr.toLowerCase();
        if (have.has(key)) {
          skipped++;
          return;
        }
        have.add(key);
        ins.run({
          word: it.expr,
          source,
          context: it.example,
          jp: it.jp,
          examples: JSON.stringify(it.example ? [it.example] : []),
          createdAt: now + i, // 並び順（新しい順）を保存順に揃える
        });
        added++;
      });
      for (const h of hashes) marked += mark.run(h, source, now).changes;
    }).immediate();
    return NextResponse.json({ added, skipped, marked });
  }

  return NextResponse.json({ error: "action は parse / extract / save" }, { status: 400 });
}
