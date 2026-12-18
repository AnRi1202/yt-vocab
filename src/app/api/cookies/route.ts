import { NextResponse } from "next/server";
import { exportCookiesFromBrowser } from "@/lib/captions/cookies";
import { setSetting } from "@/lib/settings";

/** 設定のブラウザプロファイルから YouTube のログイン cookie を読み込む（ユーザー操作時のみ） */
export async function POST() {
  const r = await exportCookiesFromBrowser();
  if (r.ok) setSetting("cookiesAuto", "1");
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
