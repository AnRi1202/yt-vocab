"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import YouTubePlayer, { type PlayerHandle } from "@/components/YouTubePlayer";
import Transcript from "@/components/Transcript";
import type { Segment } from "@/lib/captions/normalize";

interface Favorite {
  id: number;
  type: "word" | "sentence";
  word: string;
  videoId: string;
  videoTitle: string;
  source: string;
  tStart: number;
  tEnd: number;
  contextSentence: string;
  jpMeaning: string;
  examplesJson: string;
  deckSyncedAt: number | null;
}

export default function Review() {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [selected, setSelected] = useState<Favorite | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [time, setTime] = useState(0);
  const [loopOn, setLoopOn] = useState(true);
  const [cloze, setCloze] = useState(true);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState({ pre: 3, post: 5 });
  const handleRef = useRef<PlayerHandle | null>(null);

  const onTime = useCallback((t: number) => setTime(t), []);

  useEffect(() => {
    apiFetch("/api/favorites")
      .then((r) => r.json())
      .then((j) => {
        const fs: Favorite[] = j.favorites || [];
        setFavorites(fs);
        const wantId = Number(new URLSearchParams(window.location.search).get("id"));
        if (wantId) {
          const hit = fs.find((f) => f.id === wantId);
          if (hit) setSelected(hit);
        }
      })
      .catch(() => {});
    apiFetch("/api/settings")
      .then((r) => r.json())
      .then((j) =>
        setLoop({
          pre: Number(j.settings?.loopPre) || 3,
          post: Number(j.settings?.loopPost) || 5,
        }),
      )
      .catch(() => {});
  }, []);

  // ループ再生: 200ms ポーリングで範囲外なら巻き戻し
  useEffect(() => {
    if (!selected?.videoId || !loopOn) return;
    const start = selected.tStart - loop.pre;
    const end = selected.tEnd + loop.post;
    const iv = setInterval(() => {
      const h = handleRef.current;
      if (!h) return;
      let t: number;
      try {
        t = h.getTime();
      } catch {
        return;
      }
      if (t >= end || t < start - 0.5) h.seekTo(start);
    }, 200);
    return () => clearInterval(iv);
  }, [selected, loopOn, loop]);

  useEffect(() => {
    if (!selected?.videoId) return;
    let stale = false;
    setSegments([]);
    setTime(selected.tStart - loop.pre);
    apiFetch(`/api/transcript?videoId=${selected.videoId}`)
      .then((r) => r.json())
      .then((j) => { if (!stale) setSegments(j.en?.segments || []); })
      .catch(() => {});
    return () => { stale = true; };
  }, [selected, loop.pre]);

  useEffect(() => {
    handleRef.current?.setRate(rate);
  }, [rate, selected]);

  const activeIndex = useMemo(() => {
    let idx = 0;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].start <= time + 0.25) idx = i;
      else break;
    }
    return idx;
  }, [segments, time]);

  async function remove(f: Favorite) {
    if (!confirm(`"${f.word}" を削除しますか？`)) return;
    await apiFetch(`/api/favorites?id=${f.id}`, { method: "DELETE" });
    setFavorites((fs) => fs.filter((x) => x.id !== f.id));
    if (selected?.id === f.id) setSelected(null);
  }

  return (
    <div className="grid h-full grid-cols-1 gap-4 p-4 lg:grid-cols-[22rem_1fr]">
      <div className="overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 p-2">
        {!favorites.length && (
          <p className="p-4 text-sm text-neutral-500">
            まだ単語がありません。視聴ページで字幕の単語をクリック → ★お気に入り。
          </p>
        )}
        {favorites.map((f) => (
          <div
            key={f.id}
            onClick={() => setSelected(f)}
            className={`mb-1 cursor-pointer rounded-lg p-2 text-sm ${selected?.id === f.id ? "bg-neutral-700" : "hover:bg-neutral-800"}`}
          >
            <div className="flex items-center justify-between">
              <span className="min-w-0 truncate font-bold text-amber-300">
                {f.type === "sentence" ? `“${f.word}”` : f.word}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span
                  className={`rounded px-1.5 text-xs ${f.type === "sentence" ? "bg-sky-500/20 text-sky-300" : "bg-neutral-700 text-neutral-400"}`}
                >
                  {f.type === "sentence" ? "文" : "語"}
                </span>
                <span
                  className={`rounded px-1.5 text-xs ${f.deckSyncedAt ? "bg-emerald-500/20 text-emerald-300" : "bg-neutral-700 text-neutral-400"}`}
                >
                  {f.deckSyncedAt ? "deck済" : "未同期"}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(f);
                  }}
                  className="text-neutral-600 hover:text-red-400"
                >
                  ✕
                </button>
              </span>
            </div>
            <div className="text-neutral-300">{f.jpMeaning}</div>
            <div className="text-xs text-neutral-500">{f.contextSentence}</div>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-col gap-3">
        {!selected ? (
          <p className="self-center text-neutral-500">左の単語を選んで復習できます</p>
        ) : !selected.videoId ? (
          <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
            <p className="text-xs text-neutral-400">{selected.source}</p>
            <h2 className="mt-2 text-xl font-bold text-amber-300">{selected.word}</h2>
            <p className="mt-1 text-neutral-200">{selected.jpMeaning}</p>
            {selected.contextSentence && <p className="mt-3 text-neutral-400">{selected.contextSentence}</p>}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={loopOn} onChange={(e) => setLoopOn(e.target.checked)} />
                ループ
              </label>
              {selected.type !== "sentence" && (
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={cloze} onChange={(e) => setCloze(e.target.checked)} />
                  空所 ({selected.word})
                </label>
              )}
              <select
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="rounded border border-neutral-700 bg-neutral-900 px-1"
              >
                {[0.5, 0.75, 1, 1.25].map((r) => (
                  <option key={r} value={r}>
                    {r}x
                  </option>
                ))}
              </select>
              <a
                className="text-sky-400 underline"
                href={`https://youtu.be/${selected.videoId}?t=${Math.floor(selected.tStart)}`}
                target="_blank"
              >
                YouTube で開く
              </a>
            </div>
            <div className="flex shrink-0 gap-3">
              <div className="min-w-0 flex-[3]">
                <YouTubePlayer videoId={selected.videoId} onTime={onTime} handleRef={handleRef} />
              </div>
              <div className="flex min-w-0 flex-[2] flex-col overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-sm">
                <span className="font-bold text-amber-300">{selected.word}</span>{" "}
                <span className="text-neutral-200">{selected.jpMeaning}</span>
                <ul className="mt-2 list-disc pl-5 text-neutral-400">
                  {(safeParse(selected.examplesJson) as string[]).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="min-h-0 flex-1">
              <Transcript
                segments={segments}
                jaLines={new Array(segments.length).fill(null)}
                activeIndex={activeIndex}
                knownMap={{}}
                clozeWord={cloze && selected.type !== "sentence" ? selected.word : undefined}
                onSeek={(t) => handleRef.current?.seekTo(t)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function safeParse(s: string): unknown {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
