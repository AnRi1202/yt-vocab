import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { chatJSON } from "@/lib/gateway";
import { wordMessages, sentencesMessages } from "@/lib/prompts";

interface Item {
  text: string;
  context?: string;
}
interface Result {
  text: string;
  jp: string;
  note?: string;
}

function wordKey(text: string, context?: string): string {
  return `${text.toLowerCase()}|${(context || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80)}`;
}
function sentenceKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function cached(kind: string, key: string): Result | null {
  const row = db()
    .prepare("select en, jp, note from translations where kind=? and key=?")
    .get(kind, key) as { en: string; jp: string; note: string | null } | undefined;
  return row ? { text: row.en, jp: row.jp, note: row.note ?? undefined } : null;
}

function store(kind: string, key: string, en: string, jp: string, note?: string) {
  db()
    .prepare(
      "insert into translations(kind,key,en,jp,note,createdAt) values(?,?,?,?,?,?) on conflict(key) do update set jp=excluded.jp, note=excluded.note",
    )
    .run(kind, key, en, jp, note ?? null, Date.now());
}

async function translateWord(text: string, context?: string): Promise<Result> {
  const r = await chatJSON<{ jp?: string; note?: string }>(wordMessages(text, context));
  const jp = String(r?.jp ?? "").trim() || "（訳取得失敗）";
  const note = String(r?.note ?? "").trim() || undefined;
  store("word", wordKey(text, context), text, jp, note);
  return { text, jp, note };
}

async function translateSentenceBatch(lines: string[]): Promise<Result[]> {
  const r = await chatJSON<{ jp?: unknown }>(sentencesMessages(lines));
  const arr = r?.jp;
  if (!Array.isArray(arr) || arr.length !== lines.length)
    throw new Error("翻訳結果の行数が一致しません");
  return lines.map((l, i) => {
    const jp = String(arr[i] ?? "").trim() || "（訳取得失敗）";
    store("sentence", sentenceKey(l), l, jp);
    return { text: l, jp };
  });
}

export async function POST(req: Request) {
  let body: { kind?: string; items?: Item[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const kind = body.kind === "word" ? "word" : "sentence";
  const items = (body.items ?? []).filter((i) => i && typeof i.text === "string" && i.text.trim()).slice(0, 200);

  const results: Result[] = [];
  const misses: Item[] = [];
  for (const it of items) {
    const key = kind === "word" ? wordKey(it.text, it.context) : sentenceKey(it.text);
    const hit = cached(kind, key);
    if (hit) results.push({ ...hit, text: it.text });
    else misses.push(it);
  }

  try {
    if (kind === "word") {
      for (const it of misses) results.push(await translateWord(it.text, it.context));
    } else {
      const uniq = [...new Map(misses.map((m) => [sentenceKey(m.text), m])).values()];
      for (let i = 0; i < uniq.length; i += 20) {
        const chunk = uniq.slice(i, i + 20);
        try {
          results.push(...(await translateSentenceBatch(chunk.map((c) => c.text))));
        } catch {
          for (const c of chunk) {
            try {
              results.push(...(await translateSentenceBatch([c.text])));
            } catch {
              results.push({ text: c.text, jp: "（訳取得失敗）" });
            }
          }
        }
      }
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err), partial: results },
      { status: 502 },
    );
  }
  return NextResponse.json({ results });
}
