import { NextResponse } from "next/server";
import { searchYouTube, searchPlaylists, YT_URL } from "@/lib/search";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = String(sp.get("q") || "").trim();
  if (!q) return NextResponse.json({ error: "q 必須" }, { status: 400 });
  // URL 展開は youtube.com 自身だけ許可（他ドメインへの SSRF 防止）
  if (/^https?:\/\//.test(q) && !YT_URL.test(q))
    return NextResponse.json({ error: "URL は youtube.com のものだけ使えます" }, { status: 400 });
  try {
    const results = sp.get("type") === "playlist" ? await searchPlaylists(q) : await searchYouTube(q);
    return NextResponse.json({ results });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
