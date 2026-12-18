import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { knownSet, invalidateKnown } from "@/lib/known-words";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const words = url.searchParams.get("words");
  if (words === null) {
    const overrides = db().prepare("select word, mode from knownOverrides order by word").all();
    return NextResponse.json({ overrides });
  }
  const set = knownSet();
  const known: Record<string, boolean> = {};
  for (const w of words.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)) {
    known[w] = set.has(w);
  }
  return NextResponse.json({ known });
}

export async function POST(req: Request) {
  let b: { word?: string; mode?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const word = String(b.word || "").trim().toLowerCase();
  const mode = b.mode === "unknown" ? "unknown" : "known";
  if (!word) return NextResponse.json({ error: "word 必須" }, { status: 400 });
  db()
    .prepare("insert into knownOverrides(word,mode) values(?,?) on conflict(word) do update set mode=excluded.mode")
    .run(word, mode);
  invalidateKnown();
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const word = (new URL(req.url).searchParams.get("word") || "").trim().toLowerCase();
  if (!word) return NextResponse.json({ error: "word 必須" }, { status: 400 });
  db().prepare("delete from knownOverrides where word=?").run(word);
  invalidateKnown();
  return NextResponse.json({ ok: true });
}
