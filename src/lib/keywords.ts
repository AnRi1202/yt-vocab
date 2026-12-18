import { db } from "./db";
import { getTranscript } from "./captions";
import { chatJSON } from "./gateway";
import { keywordsMessages, wordsBatchMessages } from "./prompts";
import { freqRanks, knownSet } from "./known-words";
import { transcriptText } from "./summary";
import type { Segment } from "./captions/normalize";

// 視聴中に画面中央へフラッシュ表示する「重要語・コロケーション」
// 主経路: gateway が字幕から選ぶ（訳も同時取得）。gateway 障害時のみローカル頻度スコアにフォールバック

export interface KeywordItem {
  w: string; // 英語の語または表現
  jp: string; // 日本語の意味
  t: number; // 字幕中の最初の出現時刻（秒）
}

const MAX_ITEMS = 25;
const KNOWN_RANK = 3000; // この順位以内の単独語は「知っている」扱いで落とす（熟語は対象外）
const CACHE_VER = "2"; // 選定プロンプトを変えたら上げる（古いキャッシュ無効化）

export function cachedKeywords(videoId: string): KeywordItem[] | null {
  const row = db()
    .prepare("select itemsJson, source from keywords where videoId=?")
    .get(videoId) as { itemsJson: string; source: string } | undefined;
  if (!row || !row.source.endsWith(CACHE_VER)) return null;
  try {
    const arr = JSON.parse(row.itemsJson) as KeywordItem[];
    return Array.isArray(arr) ? arr : null;
  } catch {
    return null;
  }
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 表現が最初に現れるセグメントの開始時刻（活用語尾 s/es/d/ed/ing は許容）。見つからなければ null */
function firstTime(segments: Segment[], phrase: string): number | null {
  const p = phrase.toLowerCase().replace(/\s+/g, " ").trim();
  if (!p) return null;
  const re = new RegExp(`(^|[^a-z])${escapeRe(p)}(s|es|d|ed|ing)?([^a-z]|$)`);
  for (const s of segments) if (re.test(s.text.toLowerCase())) return s.start;
  return null;
}

/** gateway 障害時のフォールバック: 未知語を「希少さ・動画内回数・語長」でスコアリング */
function localCandidates(segments: Segment[], limit: number): string[] {
  const known = knownSet();
  const ranks = freqRanks();
  const maxRank = Math.max(1000, ranks.size);
  const count = new Map<string, number>();
  for (const s of segments) {
    for (const tok of s.tokens) {
      const w = tok.w.toLowerCase().replace(/[^a-z']/g, "");
      if (w.length < 3 || !/^[a-z']+$/.test(w) || known.has(w)) continue;
      count.set(w, (count.get(w) ?? 0) + 1);
    }
  }
  const scored = [...count.entries()].map(([w, c]) => {
    const rank = ranks.get(w) ?? maxRank + 1; // リスト外 = 最希少
    const rarity = Math.max(0, Math.min(1, (maxRank + 1 - rank) / (maxRank + 1)));
    const score =
      0.55 * rarity + 0.3 * (Math.min(c, 5) / 5) + 0.15 * (Math.min(w.length, 12) / 12);
    return { w, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.w);
}

/** 単語帳に既に保存済みの語と重複を除外 */
function dedupe(items: KeywordItem[]): KeywordItem[] {
  const saved = new Set(
    (db().prepare("select distinct word from favorites").all() as { word: string }[]).map((r) =>
      r.word.toLowerCase(),
    ),
  );
  const seen = new Set<string>();
  const out: KeywordItem[] = [];
  for (const it of items) {
    const k = it.w.toLowerCase();
    if (saved.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

const jobs = new Map<string, Promise<KeywordItem[]>>();

/** 重要語リストを取得（キャッシュ済みなら即返す）。同じ動画の生成中なら相乗りする */
export function getKeywords(videoId: string): Promise<KeywordItem[]> {
  const hit = cachedKeywords(videoId);
  if (hit) return Promise.resolve(hit);
  let p = jobs.get(videoId);
  if (!p) {
    p = (async () => {
      const tr = await getTranscript(videoId);
      const lang = tr.en;
      if (!lang?.segments.length) throw new Error(tr.error || "字幕がないため単語を選べません");
      const segs = lang.segments;

      let items: KeywordItem[] = [];
      let source = "ai" + CACHE_VER;
      try {
        const r = await chatJSON<{ items?: { w?: unknown; jp?: unknown }[] }>(
          keywordsMessages("", transcriptText(segs)),
        );
        const ranks = freqRanks();
        for (const it of r?.items ?? []) {
          const w = String(it?.w ?? "").trim();
          const jp = String(it?.jp ?? "").trim();
          if (!w || !jp) continue;
          if (!w.includes(" ") && (ranks.get(w.toLowerCase()) ?? Infinity) <= KNOWN_RANK) continue;
          const t = firstTime(segs, w);
          if (t == null) continue; // 字幕に実際に出ない語は表示できない
          items.push({ w, jp, t });
        }
        items = dedupe(items).slice(0, MAX_ITEMS);
      } catch {
        items = [];
      }

      if (!items.length) {
        // gateway 障害時: ローカルスコアで選び、まとめて1回だけ翻訳する
        source = "local" + CACHE_VER;
        const cands = dedupe(
          localCandidates(segs, MAX_ITEMS).map((w) => ({ w, jp: "", t: firstTime(segs, w) ?? 0 })),
        );
        try {
          const r = await chatJSON<{ jp?: unknown }>(wordsBatchMessages(cands.map((c) => c.w)));
          const arr = Array.isArray(r?.jp) ? r.jp : [];
          cands.forEach((c, i) => {
            c.jp = String(arr[i] ?? "").trim();
          });
        } catch {
          // 訳が取れなければ表示しない
        }
        items = cands.filter((c) => c.jp);
      }

      items.sort((a, b) => a.t - b.t);
      if (items.length)
        db()
          .prepare(
            "insert into keywords(videoId,itemsJson,source,createdAt) values(?,?,?,?) on conflict(videoId) do update set itemsJson=excluded.itemsJson, source=excluded.source, createdAt=excluded.createdAt",
          )
          .run(videoId, JSON.stringify(items), source, Date.now());
      return items;
    })().finally(() => jobs.delete(videoId));
    jobs.set(videoId, p);
  }
  return p;
}
