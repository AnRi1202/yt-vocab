import { NextResponse } from "next/server";
import { suggest } from "@/lib/search";

/** ?q= → 検索予測の文字列配列 */
export async function GET(req: Request) {
  const q = String(new URL(req.url).searchParams.get("q") || "").trim();
  if (!q) return NextResponse.json({ suggestions: [] });
  try {
    return NextResponse.json({ suggestions: await suggest(q) });
  } catch (e) {
    return NextResponse.json({
      suggestions: [],
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
