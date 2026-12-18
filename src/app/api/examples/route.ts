import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { chatJSON } from "@/lib/gateway";
import { examplesMessages } from "@/lib/prompts";

export async function POST(req: Request) {
  let body: { word?: string; context?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const word = String(body.word || "").trim();
  if (!word) return NextResponse.json({ error: "word 必須" }, { status: 400 });
  const flavor = "daily";
  const context = String(body.context || "").toLowerCase().replace(/\s+/g, " ").trim();

  const hit = db()
    .prepare("select sentencesJson from examples where word=? and flavor=? and context=?")
    .get(word.toLowerCase(), flavor, context) as { sentencesJson: string } | undefined;
  if (hit) {
    try {
      return NextResponse.json({ examples: JSON.parse(hit.sentencesJson) });
    } catch {
      // 再生成
    }
  }

  try {
    const r = await chatJSON<{ examples?: unknown }>(
      examplesMessages(word, context || undefined),
    );
    const examples = (Array.isArray(r?.examples) ? r.examples : [])
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!examples.length) throw new Error("例文が取得できませんでした");
    db()
      .prepare(
        "insert into examples(word,flavor,context,sentencesJson,createdAt) values(?,?,?,?,?) on conflict(word,flavor,context) do update set sentencesJson=excluded.sentencesJson",
      )
      .run(word.toLowerCase(), flavor, context, JSON.stringify(examples), Date.now());
    return NextResponse.json({ examples });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
