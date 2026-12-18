import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseJson3, parseVtt } from "@/lib/captions/normalize";

/**
 * 外部（Mac ヘルパースクリプト ytsubs.py 等）からの字幕インポート。
 * POST { videoId, lang: "en"|"ja", format: "json3"|"vtt", raw: string }
 */
export async function POST(req: Request) {
  let b: { videoId?: string; lang?: string; format?: string; raw?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const videoId = String(b.videoId || "");
  const lang = b.lang === "ja" ? "ja" : b.lang === "en" ? "en" : null;
  if (!/^[\w-]{11}$/.test(videoId) || !lang)
    return NextResponse.json({ error: "videoId/lang が不正" }, { status: 400 });
  let segments;
  try {
    segments = b.format === "vtt" ? parseVtt(String(b.raw || "")) : parseJson3(JSON.parse(String(b.raw || "{}")));
  } catch (e) {
    return NextResponse.json({ error: "解析失敗: " + (e instanceof Error ? e.message : String(e)) }, { status: 400 });
  }
  if (!segments.length)
    return NextResponse.json({ error: "字幕パース結果が空" }, { status: 400 });
  db()
    .prepare(
      "insert into captions(videoId,lang,source,segmentsJson,fetchedAt) values(?,?,?,?,?) on conflict(videoId,lang) do update set source=excluded.source, segmentsJson=excluded.segmentsJson, fetchedAt=excluded.fetchedAt",
    )
    .run(videoId, lang, "import", JSON.stringify(segments), Date.now());
  return NextResponse.json({ ok: true, count: segments.length });
}
