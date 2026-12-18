import { NextResponse } from "next/server";
import { channelPic } from "@/lib/search";

/** ?channelId=UC... → アイコン画像バイトを自ドメインで返す（CSP img-src 'self' のままチャンネル顔を出す） */
export async function GET(req: Request) {
  const channelId = new URL(req.url).searchParams.get("channelId") || "";
  if (!/^UC[\w-]{22}$/.test(channelId))
    return NextResponse.json({ error: "channelId が不正です" }, { status: 400 });
  try {
    const { buf, type } = await channelPic(channelId);
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
