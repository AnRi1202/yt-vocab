import { cookieHeader } from "./captions/cookies";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

export interface HomeVideo {
  id: string;
  title: string;
  channel: string;
  meta: string; // 「12万 回視聴 • 3 日前」など
  duration: string | null;
}

export interface HomeFeed {
  loggedIn: boolean;
  videos: HomeVideo[];
}

/** html から `var <marker> = {...};` のオブジェクトを波括弧カウントで取り出す */
export function extractJsonVar(html: string, marker: string): unknown | null {
  const i = html.indexOf(marker);
  if (i === -1) return null;
  const brace = html.indexOf("{", i);
  if (brace === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = brace; j < html.length; j++) {
    const c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(brace, j + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

type Obj = Record<string, unknown>;

function text(v: unknown): string {
  if (!v || typeof v !== "object") return typeof v === "string" ? v : "";
  const o = v as Obj;
  if (typeof o.simpleText === "string") return o.simpleText;
  if (typeof o.content === "string") return o.content;
  if (Array.isArray(o.runs)) return o.runs.map((r) => String((r as Obj).text ?? "")).join("");
  return "";
}

/** 再帰的に key を探して最初の値 */
function find(v: unknown, key: string, depth = 0): unknown {
  if (!v || typeof v !== "object" || depth > 12) return undefined;
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = find(x, key, depth + 1);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  const o = v as Obj;
  if (key in o) return o[key];
  for (const x of Object.values(o)) {
    const r = find(x, key, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}

function durationIn(v: unknown): string | null {
  // サムネイル右下のバッジ（12:34 など）
  const s = JSON.stringify(v ?? {});
  const m = s.match(/"(?:text|simpleText|content)":"(\d{1,2}(?::\d{2}){1,2})"/);
  return m ? m[1] : null;
}

function fromVideoRenderer(r: Obj): HomeVideo | null {
  const id = String(r.videoId ?? "");
  if (!/^[\w-]{11}$/.test(id)) return null;
  return {
    id,
    title: text(r.title),
    channel: text(r.ownerText) || text(r.longBylineText) || text(r.shortBylineText),
    meta: [text(r.shortViewCountText) || text(r.viewCountText), text(r.publishedTimeText)]
      .filter(Boolean)
      .join(" • "),
    duration: text(r.lengthText) || durationIn(r.thumbnailOverlays),
  };
}

function fromLockup(r: Obj): HomeVideo | null {
  if (r.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null;
  const id = String(r.contentId ?? "");
  if (!/^[\w-]{11}$/.test(id)) return null;
  const md = find(r.metadata, "lockupMetadataViewModel") as Obj | undefined;
  const rows = (find(md?.metadata, "metadataRows") as Obj[] | undefined) ?? [];
  const rowText = rows.map((row) =>
    ((row.metadataParts as Obj[] | undefined) ?? [])
      .map((p) => text(p.text))
      .filter(Boolean)
      .join(" • "),
  );
  return {
    id,
    title: text(md?.title),
    // ホームは [チャンネル] [再生数 • 投稿日] の 2 行。1 行だけならチャンネル名なし
    channel: rowText.length > 1 ? rowText[0] : "",
    meta: (rowText.length > 1 ? rowText.slice(1) : rowText).filter(Boolean).join(" • "),
    duration: durationIn(r.contentImage),
  };
}

/** ytInitialData から動画カードを出現順に集める（Shorts・広告・プレイリストは除外） */
export function parseFeed(data: unknown): HomeVideo[] {
  const out: HomeVideo[] = [];
  const seen = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== "object" || depth > 40) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Obj;
    for (const [k, x] of Object.entries(o)) {
      if (k === "reelShelfRenderer" || k === "richSectionRenderer" || k === "adSlotRenderer") continue;
      let vid: HomeVideo | null = null;
      if (k === "videoRenderer" && x && typeof x === "object") vid = fromVideoRenderer(x as Obj);
      else if (k === "lockupViewModel" && x && typeof x === "object") vid = fromLockup(x as Obj);
      if (vid) {
        if (!seen.has(vid.id) && vid.title) {
          seen.add(vid.id);
          out.push(vid);
        }
        continue;
      }
      walk(x, depth + 1);
    }
  };
  walk(data, 0);
  return out;
}

/** ログイン済み cookies.txt で youtube.com のホーム（おすすめ）を取得 */
export async function fetchHome(): Promise<HomeFeed> {
  const headers: Record<string, string> = {
    "User-Agent": UA,
    "Accept-Language": "ja,en;q=0.8",
  };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;
  const res = await fetch("https://www.youtube.com/?hl=ja&gl=JP", {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`youtube.com ${res.status}`);
  const html = await res.text();
  const loggedIn = /"LOGGED_IN":true/.test(html);
  const data = extractJsonVar(html, "var ytInitialData");
  return { loggedIn, videos: data ? parseFeed(data) : [] };
}
