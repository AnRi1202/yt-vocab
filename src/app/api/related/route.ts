import { NextResponse } from "next/server";
import { relatedVideos } from "@/lib/search";

const ID = /^[\w-]{11}$/;

/** ?videoId=x → 次に見る候補 [{id,title,channel}] */
export async function GET(req: Request) {
  const videoId = new URL(req.url).searchParams.get("videoId") || "";
  if (!ID.test(videoId)) return NextResponse.json({ error: "videoId が不正です" }, { status: 400 });
  try {
    return NextResponse.json({ items: await relatedVideos(videoId) });
  } catch (e) {
    return NextResponse.json(
      { items: [], error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
