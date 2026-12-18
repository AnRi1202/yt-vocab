import { NextResponse } from "next/server";
import { getTranscript } from "@/lib/captions";

export async function GET(req: Request) {
  const videoId = new URL(req.url).searchParams.get("videoId") || "";
  if (!/^[\w-]{11}$/.test(videoId))
    return NextResponse.json({ error: "videoId が不正です" }, { status: 400 });
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  const result = await getTranscript(videoId, { refresh });
  return NextResponse.json(result);
}
