import { NextResponse } from "next/server";
import { videoInfo } from "@/lib/search";

/** ?videoId=... → 1本の詳細（概要欄・チャンネル・投稿日・再生数）。サーバー側メモリキャッシュ済み */
export async function GET(req: Request) {
  const videoId = new URL(req.url).searchParams.get("videoId") || "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId))
    return NextResponse.json({ error: "videoId が不正です" }, { status: 400 });
  try {
    return NextResponse.json(await videoInfo(videoId));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
