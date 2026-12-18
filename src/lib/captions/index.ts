import { db } from "../db";
import { fetchWithYtdlp, ytDlpAvailable, type LangData } from "./ytdlp";
import { fetchWithInnertube } from "./innertube";

export interface TranscriptResult {
  en: LangData | null;
  ja: LangData | null;
  error?: string;
}

function loadCached(videoId: string, lang: "en" | "ja"): LangData | null {
  const row = db()
    .prepare("select source, segmentsJson from captions where videoId=? and lang=?")
    .get(videoId, lang) as { source: string; segmentsJson: string } | undefined;
  if (!row) return null;
  try {
    return { source: row.source, segments: JSON.parse(row.segmentsJson) };
  } catch {
    return null;
  }
}

function save(videoId: string, lang: "en" | "ja", data: LangData) {
  db()
    .prepare(
      "insert into captions(videoId,lang,source,segmentsJson,fetchedAt) values(?,?,?,?,?) on conflict(videoId,lang) do update set source=excluded.source, segmentsJson=excluded.segmentsJson, fetchedAt=excluded.fetchedAt",
    )
    .run(videoId, lang, data.source, JSON.stringify(data.segments), Date.now());
}

// 同じ動画の同時取得（視聴画面と要約の先読みなど）は 1 回の yt-dlp にまとめる
const inflight = new Map<string, Promise<TranscriptResult>>();

export function getTranscript(
  videoId: string,
  opts?: { refresh?: boolean },
): Promise<TranscriptResult> {
  const key = videoId + (opts?.refresh ? ":r" : "");
  const hit = inflight.get(key);
  if (hit) return hit;
  const p = fetchTranscript(videoId, opts).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function fetchTranscript(
  videoId: string,
  opts?: { refresh?: boolean },
): Promise<TranscriptResult> {
  const en = loadCached(videoId, "en");
  const ja = loadCached(videoId, "ja");
  if (en && !opts?.refresh) return { en, ja };
  // 英語字幕なし・日本語のみの動画はキャッシュ済みならそれを返す（要約用）
  if (!en && ja && !opts?.refresh) return { en: null, ja, error: "英語字幕がありません" };

  let fetched: Partial<Record<"en" | "ja", LangData>> = {};
  if (ytDlpAvailable()) {
    try {
      fetched = await fetchWithYtdlp(videoId);
    } catch {
      // フォールバックへ
    }
  }
  if (!fetched.en || !fetched.ja) {
    try {
      const r = await fetchWithInnertube(videoId);
      if (!fetched.en && r.en) fetched.en = r.en;
      if (!fetched.ja && r.ja) fetched.ja = r.ja;
    } catch {
      // どちらも失敗 → error
    }
  }
  if (!fetched.en) {
    // refresh 時に取得失敗（429等）ならキャッシュへフォールバック
    if (en) return { en, ja };
    if (fetched.ja) {
      save(videoId, "ja", fetched.ja);
      return { en: null, ja: fetched.ja, error: "英語字幕がありません" };
    }
    return {
      en: null,
      ja: null,
      error: "字幕を取得できませんでした（字幕なし動画の可能性があります）",
    };
  }
  save(videoId, "en", fetched.en);
  if (fetched.ja) save(videoId, "ja", fetched.ja);
  return { en: fetched.en, ja: fetched.ja ?? null };
}
