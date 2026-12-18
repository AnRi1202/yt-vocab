import { NextResponse } from "next/server";
import { getKeywords } from "@/lib/keywords";

const ID = /^[\w-]{11}$/;

/** ?videoId=x → 視聴中に画面中央へ出す重要語リスト [{w,jp,t}]（生成済みならキャッシュ） */
export async function GET(req: Request) {
  const videoId = new URL(req.url).searchParams.get("videoId") || "";
  if (!ID.test(videoId)) return NextResponse.json({ error: "videoId が不正です" }, { status: 400 });
  try {
    const items = await getKeywords(videoId);
    return NextResponse.json({ items });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
