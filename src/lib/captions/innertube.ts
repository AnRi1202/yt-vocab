import { parseJson3, type Segment } from "./normalize";
import type { LangData } from "./ytdlp";
import { cookieHeader } from "./cookies";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string; // 'asr' = 自動生成
}

/** html から `var ytInitialPlayerResponse = {...};` のオブジェクトを波括弧カウントで取り出す */
function extractPlayerResponse(html: string): unknown | null {
  const marker = "ytInitialPlayerResponse";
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

async function fetchTrack(track: CaptionTrack): Promise<Segment[]> {
  // baseUrl は取得 HTML 由来。ログイン cookie を他所へ送らないよう youtube.com 以外を弾く
  if (!/^https:\/\/([a-z0-9-]+\.)*youtube\.com\//i.test(track.baseUrl))
    throw new Error("bad baseUrl");
  const url = track.baseUrl + (track.baseUrl.includes("?") ? "&" : "?") + "fmt=json3";
  const headers: Record<string, string> = { "User-Agent": UA };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`timedtext ${res.status}`);
  return parseJson3(await res.json());
}

/** innertube/watch page → captionTracks → timedtext (yt-dlp 不要のフォールバック) */
export async function fetchWithInnertube(
  videoId: string,
): Promise<Partial<Record<"en" | "ja", LangData>>> {
  const headers: Record<string, string> = { "User-Agent": UA, "Accept-Language": "en" };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`watch page ${res.status}`);
  const pr = extractPlayerResponse(await res.text()) as Record<string, unknown> | null;
  const tracks =
    (
      (pr?.captions as Record<string, unknown> | undefined)
        ?.playerCaptionsTracklistRenderer as Record<string, unknown> | undefined
    )?.captionTracks as CaptionTrack[] | undefined;
  if (!tracks?.length) throw new Error("captionTracks なし");

  const out: Partial<Record<"en" | "ja", LangData>> = {};
  for (const base of ["en", "ja"] as const) {
    const cands = tracks
      .filter((t) => t.languageCode === base || t.languageCode.startsWith(base + "-"))
      .sort((a, b) => (a.kind === "asr" ? 1 : 0) - (b.kind === "asr" ? 1 : 0));
    for (const t of cands) {
      try {
        const segments = await fetchTrack(t);
        if (segments.length) {
          out[base] = { source: `innertube:${t.languageCode}${t.kind === "asr" ? "(auto)" : ""}`, segments };
          break;
        }
      } catch {
        // 次の候補へ
      }
    }
  }
  return out;
}
