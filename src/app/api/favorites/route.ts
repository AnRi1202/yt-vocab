import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  const rows = db().prepare("select * from favorites order by createdAt desc").all();
  return NextResponse.json({ favorites: rows });
}

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const word = String(b.word || "").trim();
  const videoId = String(b.videoId || "");
  if (!word || !/^[\w-]{11}$/.test(videoId))
    return NextResponse.json({ error: "word/videoId が不正" }, { status: 400 });
  const rec = {
    word,
    type: b.type === "sentence" ? "sentence" : "word",
    videoId,
    videoTitle: String(b.videoTitle || ""),
    tStart: Number(b.tStart) || 0,
    tEnd: Number(b.tEnd) || (Number(b.tStart) || 0) + 2,
    contextSentence: String(b.contextSentence || ""),
    jpMeaning: String(b.jpMeaning || ""),
    examplesJson: typeof b.examplesJson === "string" ? b.examplesJson : JSON.stringify(b.examplesJson ?? []),
  };
  db()
    .prepare(
      `insert or ignore into favorites(type,word,videoId,videoTitle,tStart,tEnd,contextSentence,jpMeaning,examplesJson,createdAt)
       values(@type,@word,@videoId,@videoTitle,@tStart,@tEnd,@contextSentence,@jpMeaning,@examplesJson,@createdAt)`,
    )
    .run({ ...rec, createdAt: Date.now() });
  const row = db()
    .prepare("select * from favorites where word=? and videoId=? and tStart=?")
    .get(rec.word, rec.videoId, rec.tStart);
  return NextResponse.json({ favorite: row });
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id 必須" }, { status: 400 });
  db().prepare("delete from favorites where id=?").run(id);
  return NextResponse.json({ ok: true });
}
