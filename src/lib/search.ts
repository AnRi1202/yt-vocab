import { execFile } from "child_process";
import { homedir } from "os";
import path from "path";
import { promisify } from "util";
import { cookieHeader } from "./captions/cookies";

const execFileP = promisify(execFile);

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** チャンネル/プレイリスト URL を yt-dlp にそのまま渡してよいのは youtube.com 自身だけ */
export const YT_URL = /^https:\/\/([a-z0-9-]+\.)*youtube\.com\//;

export interface SearchResult {
  id: string;
  title: string;
  channel: string;
  channelUrl: string;
  channelId: string;
  duration: number | null;
  views: number | null;
}

export interface PlaylistResult {
  id: string;
  title: string;
  channel: string;
  videoCount: number | null;
  url: string;
  thumb: string; // i.ytimg.com のものだけ CSP を通る
}

export interface VideoInfo {
  title: string;
  channel: string;
  channelUrl: string;
  description: string;
  views: number | null;
  uploadDate: string;
  duration: number | null;
}

async function ytDlpPath(): Promise<string | null> {
  for (const c of ["yt-dlp", path.join(homedir(), ".local", "bin", "yt-dlp")]) {
    try {
      await execFileP(c, ["--version"], { timeout: 10_000 });
      return c;
    } catch {
      // try next
    }
  }
  return null;
}

/** yt-dlp の ytsearch で動画検索（字幕取得と同じ経路なので bot チェック耐性も同じ）。youtube.com の URL（チャンネル/プレイリスト）はそのまま展開 */
export async function searchYouTube(q: string): Promise<SearchResult[]> {
  const bin = await ytDlpPath();
  if (!bin) throw new Error("yt-dlp が見つかりません");
  const target = YT_URL.test(q) ? q : `ytsearch15:${q}`;
  const { stdout } = await execFileP(
    bin,
    [
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--js-runtimes",
      `node:${process.execPath}`,
      "--remote-components",
      "ejs:github",
      target,
    ],
    { timeout: 45_000, maxBuffer: 20 * 1024 * 1024 },
  );
  const j = JSON.parse(stdout.slice(stdout.indexOf("{")));
  const out: SearchResult[] = [];
  for (const e of j.entries || []) {
    if (!e.id || !/^[A-Za-z0-9_-]{11}$/.test(e.id)) continue;
    out.push({
      id: e.id,
      title: String(e.title || ""),
      channel: String(e.channel || e.uploader || ""),
      channelUrl: String(e.channel_url || ""),
      channelId: String(e.channel_id || ""),
      duration: typeof e.duration === "number" ? e.duration : null,
      views: typeof e.view_count === "number" ? e.view_count : null,
    });
  }
  return out;
}

const picCache = new Map<string, { buf: Buffer; type: string }>();

/** チャンネルアイコンをサーバー経由で返す（yt3.googleusercontent.com を CSP 'self' のまま見せる） */
export async function channelPic(channelId: string): Promise<{ buf: Buffer; type: string }> {
  const hit = picCache.get(channelId);
  if (hit) return hit;
  const headers: Record<string, string> = { "User-Agent": UA, "Accept-Language": "en" };
  const html = await (
    await fetch(`https://www.youtube.com/channel/${channelId}`, {
      headers,
      signal: AbortSignal.timeout(15000),
    })
  ).text();
  const m =
    html.match(/"image":\{"url":"(https:\\?\/\\?\/yt3\.googleusercontent\.com\\?\/[^"]+)"/) ||
    html.match(/property="og:image" content="(https:\/\/yt3\.googleusercontent\.com\/[^"]+)"/);
  if (!m) throw new Error("アイコンが見つかりません");
  const url = m[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/");
  const img = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!img.ok) throw new Error(`avatar ${img.status}`);
  const out = {
    buf: Buffer.from(await img.arrayBuffer()),
    type: img.headers.get("content-type") || "image/jpeg",
  };
  picCache.set(channelId, out);
  return out;
}

let cachedCtx: { key: string; ver: string } | null = null;
async function innertubeCtx(): Promise<{ key: string; ver: string }> {
  if (cachedCtx) return cachedCtx;
  const headers: Record<string, string> = { "User-Agent": UA, "Accept-Language": "en" };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;
  const res = await fetch("https://www.youtube.com/?hl=en", {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  const html = await res.text();
  const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  if (!key) throw new Error("INNERTUBE_API_KEY を取得できません");
  cachedCtx = { key, ver: html.match(/"clientVersion":"([^"]+)"/)?.[1] || "2.20251001.01.00" };
  return cachedCtx;
}

/** プレイリスト検索（innertube search API。絞り込みは sp ではなく params、プレイリストは EgIQAw==） */
export async function searchPlaylists(q: string): Promise<PlaylistResult[]> {
  const { key, ver } = await innertubeCtx();
  const res = await fetch(`https://www.youtube.com/youtubei/v1/search?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: ver, hl: "en" } },
      query: q,
      params: "EgIQAw==",
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const j = await res.json();
  const renderers: Record<string, unknown>[] = [];
  walk(j, "playlistRenderer", renderers);
  const out: PlaylistResult[] = [];
  for (const p of renderers) {
    if (!p.playlistId) continue;
    const thumb: string = ((p.thumbnail as { thumbnails?: { url?: string }[] } | undefined)?.thumbnails ?? [])
      .map((t) => t.url || "")
      .find((u) => /^https:\/\/i\.ytimg\.com\//.test(u)) || "";
    out.push({
      id: String(p.playlistId),
      title: ((p.title as { runs?: { text?: string }[] } | undefined)?.runs ?? [])
        .map((r) => r.text || "")
        .join(""),
      channel: ((p.shortBylineText as { runs?: { text?: string }[] } | undefined)?.runs ?? [])
        .map((r) => r.text || "")
        .join(""),
      videoCount:
        Number(
          String(
            (p.videoCountText as { simpleText?: string } | undefined)?.simpleText ||
              (p.videoCountShortText as { simpleText?: string } | undefined)?.simpleText ||
              "",
          ).replace(/\D/g, ""),
        ) || null,
      url: `https://www.youtube.com/playlist?list=${p.playlistId}`,
      thumb,
    });
    if (out.length >= 15) break;
  }
  if (!out.length) {
    // 新配信では検索結果も lockupViewModel。contentId が PL... のものがプレイリスト
    const vms: Record<string, unknown>[] = [];
    walk(j, "lockupViewModel", vms);
    for (const vm of vms) {
      const id = String(vm.contentId || "");
      if (!/^PL[\w-]{10,}$/.test(id)) continue;
      const md = (vm.metadata as Record<string, unknown> | undefined)?.lockupMetadataViewModel as
        | Record<string, unknown>
        | undefined;
      const rows = ((md?.metadata as Record<string, unknown> | undefined)?.contentMetadataViewModel as
        | Record<string, unknown>
        | undefined)?.metadataRows as { metadataParts?: { text?: { content?: string } }[] }[] | undefined;
      const pt = ((vm.contentImage as Record<string, unknown> | undefined)?.collectionThumbnailViewModel as
        | Record<string, unknown>
        | undefined)?.primaryThumbnail as Record<string, unknown> | undefined;
      const ov = (pt?.thumbnailViewModel as Record<string, unknown> | undefined)?.overlays as
        | { thumbnailOverlayBadgeViewModel?: { thumbnailBadges?: { thumbnailBadgeViewModel?: { text?: string } }[] } }[]
        | undefined;
      const badge = ov?.[0]?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text;
      const thumb: string = (((vm.contentImage as Record<string, unknown> | undefined)?.collectionThumbnailViewModel as
        | Record<string, unknown>
        | undefined)?.primaryThumbnail as { thumbnailViewModel?: { image?: { sources?: { url?: string }[] } } } | undefined)
        ?.thumbnailViewModel?.image?.sources
        ?.map((s) => s.url || "")
        .find((u) => /^https:\/\/i\.ytimg\.com\//.test(u)) || "";
      out.push({
        id,
        title: (md?.title as { content?: string } | undefined)?.content || "",
        channel: (rows?.[0]?.metadataParts ?? [])[0]?.text?.content || "",
        videoCount: Number(String(badge || "").replace(/\D/g, "")) || null,
        url: `https://www.youtube.com/playlist?list=${id}`,
        thumb,
      });
      if (out.length >= 15) break;
    }
  }
  return out;
}

/** 検索予測（Google/YouTube の suggest API） */
export async function suggest(q: string): Promise<string[]> {
  const res = await fetch(
    `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=ja&q=${encodeURIComponent(q)}`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) throw new Error(`suggest ${res.status}`);
  const j = await res.json();
  return Array.isArray(j?.[1])
    ? j[1].filter((x: unknown) => typeof x === "string").slice(0, 10)
    : [];
}

export interface RelatedResult {
  id: string;
  title: string;
  channel: string;
  views: string | null; // YouTube の表示文字列のまま（"1.2M views"）
  published: string | null; // "2 years ago" 等
}

function walk(o: unknown, key: string, out: Record<string, unknown>[]) {
  if (!o || typeof o !== "object") return;
  if (Array.isArray(o)) {
    for (const x of o) walk(x, key, out);
    return;
  }
  const r = o as Record<string, unknown>;
  if (r[key] && typeof r[key] === "object") out.push(r[key] as Record<string, unknown>);
  for (const v of Object.values(r)) walk(v, key, out);
}

const relatedCache = new Map<string, RelatedResult[]>();

/** 視聴中の動画の「次に見る候補」。innertube next を再帰探索（旧 compactVideoRenderer / 新 lockupViewModel 両対応） */
export async function relatedVideos(videoId: string): Promise<RelatedResult[]> {
  const hit = relatedCache.get(videoId);
  if (hit) return hit;
  const { key, ver } = await innertubeCtx();
  const res = await fetch(`https://www.youtube.com/youtubei/v1/next?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: ver, hl: "en" } },
      videoId,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`next ${res.status}`);
  const j = await res.json();
  const out: RelatedResult[] = [];
  const seen = new Set<string>([videoId]);
  const push = (id: string, title: string, channel: string, views: string | null, published: string | null) => {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id) || !title) return;
    seen.add(id);
    out.push({ id, title, channel, views, published });
  };
  const old: Record<string, unknown>[] = [];
  walk(j, "compactVideoRenderer", old);
  for (const r of old) {
    const title = r.title as { simpleText?: string; runs?: { text?: string }[] } | undefined;
    const owner = r.ownerText as { runs?: { text?: string }[] } | undefined;
    push(
      String(r.videoId || ""),
      title?.simpleText || (title?.runs ?? []).map((x) => x.text || "").join(""),
      (owner?.runs ?? [])[0]?.text || "",
      (r.viewCountText as { simpleText?: string } | undefined)?.simpleText || null,
      (r.publishedTimeText as { simpleText?: string } | undefined)?.simpleText || null,
    );
  }
  if (!out.length) {
    const vms: Record<string, unknown>[] = [];
    walk(j, "lockupViewModel", vms);
    for (const vm of vms) {
      const md = (vm.metadata as Record<string, unknown> | undefined)?.lockupMetadataViewModel as
        | Record<string, unknown>
        | undefined;
      const title = (md?.title as { content?: string } | undefined)?.content || "";
      const rows = ((md?.metadata as Record<string, unknown> | undefined)?.contentMetadataViewModel as
        | Record<string, unknown>
        | undefined)?.metadataRows as { metadataParts?: { text?: { content?: string } }[] }[] | undefined;
      const p0 = (rows?.[0]?.metadataParts ?? []).map((p) => p.text?.content || "");
      const p1 = (rows?.[1]?.metadataParts ?? []).map((p) => p.text?.content || "");
      // rows[0]=チャンネル, rows[1]=["2M","8mo ago"] の型（新配信）
      push(String(vm.contentId || ""), title, p0[0] || "", p1[0] || null, p1[1] || null);
    }
  }
  const list = out.slice(0, 12);
  if (list.length) relatedCache.set(videoId, list);
  return list;
}

const infoCache = new Map<string, VideoInfo>();

/** 1本の詳細（概要欄など）。yt-dlp のフル展開は重いのでメモリキャッシュ */
export async function videoInfo(videoId: string): Promise<VideoInfo> {
  const hit = infoCache.get(videoId);
  if (hit) return hit;
  const bin = await ytDlpPath();
  if (!bin) throw new Error("yt-dlp が見つかりません");
  const { stdout } = await execFileP(
    bin,
    ["-J", "--no-playlist", "--no-warnings", "--skip-download", `https://www.youtube.com/watch?v=${videoId}`],
    { timeout: 45_000, maxBuffer: 20 * 1024 * 1024 },
  );
  const j = JSON.parse(stdout.slice(stdout.indexOf("{")));
  const info: VideoInfo = {
    title: String(j.title || ""),
    channel: String(j.channel || j.uploader || ""),
    channelUrl: String(j.channel_url || ""),
    description: String(j.description || ""),
    views: typeof j.view_count === "number" ? j.view_count : null,
    uploadDate: String(j.upload_date || ""),
    duration: typeof j.duration === "number" ? j.duration : null,
  };
  infoCache.set(videoId, info);
  return info;
}
