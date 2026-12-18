import { NextResponse } from "next/server";
import { fetchHome, type HomeFeed } from "@/lib/home";
import { exportCookiesFromBrowser } from "@/lib/captions/cookies";
import { getSetting } from "@/lib/settings";
import { prefetchSummaries } from "@/lib/summary";

// おすすめは数分で変わらないのでプロセス内に短時間キャッシュ
let cache: { at: number; feed: HomeFeed } | null = null;
let lastAutoCookie = 0;
const PREFETCH = 12;

export async function GET(req: Request) {
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  try {
    let feed = !refresh && cache && Date.now() - cache.at < 10 * 60_000 ? cache.feed : null;
    if (!feed) {
      feed = await fetchHome();
      // 一度手動で読み込み済みなら、ログアウト扱いになったときブラウザから自動で読み直す（1時間に1回まで）
      if (!feed.loggedIn && getSetting("cookiesAuto") === "1" && Date.now() - lastAutoCookie > 3600_000) {
        lastAutoCookie = Date.now();
        if ((await exportCookiesFromBrowser()).ok) feed = await fetchHome();
      }
      cache = { at: Date.now(), feed };
    }
    if (getSetting("prefetchSummaries") === "1" && getSetting("gatewayUrl") && getSetting("model")) {
      prefetchSummaries(feed.videos.slice(0, PREFETCH).map((v) => ({ id: v.id, title: v.title })));
    }
    return NextResponse.json(feed);
  } catch (e) {
    return NextResponse.json(
      { loggedIn: false, videos: [], error: e instanceof Error ? e.message : String(e) },
      { status: 502 },
    );
  }
}
