"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useState } from "react";
import Link from "next/link";

interface Card {
  id: number;
  word: string;
  source: string;
  contextSentence: string;
  jpMeaning: string;
  examplesJson: string;
}

const sessionSize = 10;
const primary = "rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-neutral-950 hover:bg-amber-300 disabled:opacity-50";
const secondary = "rounded-lg border border-neutral-700 px-4 py-2.5 text-sm text-neutral-200 hover:border-neutral-400 disabled:opacity-50";

function exampleFor(card: Card) {
  if (card.contextSentence) return card.contextSentence;
  try {
    const examples = JSON.parse(card.examplesJson || "[]");
    return Array.isArray(examples) && typeof examples[0] === "string" ? examples[0] : "";
  } catch {
    return "";
  }
}

export default function StudyReview() {
  const [queue, setQueue] = useState<Card[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [direction, setDirection] = useState<"en" | "jp">("en");
  const [meaning, setMeaning] = useState("");
  const [typed, setTyped] = useState("");
  const [score, setScore] = useState({ remembered: 0, forgotten: 0, skipped: 0 });
  const [requestId, setRequestId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gradeError, setGradeError] = useState("");
  const card = queue[index];
  const needsMeaning = card ? !card.jpMeaning.trim() : false;
  const fromMeaning = direction === "jp" && !needsMeaning;

  useEffect(() => {
    let active = true;
    apiFetch(`/api/test?limit=${sessionSize}`)
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { due, dueCount } = await response.json();
        if (!active) return;
        setQueue(due);
        setDueCount(dueCount);
        setIndex(0);
        setRevealed(false);
        setMeaning("");
        setTyped("");
        setScore({ remembered: 0, forgotten: 0, skipped: 0 });
      })
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [requestId]);

  function load() {
    setLoading(true);
    setLoadError(false);
    setGradeError("");
    setRequestId((previous) => previous + 1);
  }

  function advance() {
    setIndex((previous) => previous + 1);
    setRevealed(false);
    setMeaning("");
    setTyped("");
    setGradeError("");
  }

  async function grade(ok: boolean) {
    if (!card || busy || (needsMeaning && !meaning.trim())) return;
    setBusy(true);
    setGradeError("");
    try {
      const response = await apiFetch("/api/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: card.id, ok, meaning: needsMeaning ? meaning.trim() : undefined }),
      });
      if (response.status === 409) {
        setGradeError("このカードはすでに復習済みです。「スキップ」で次のカードに進めます。");
        return;
      }
      if (!response.ok) throw new Error();
      const key = ok ? "remembered" : "forgotten";
      setScore((previous) => ({ ...previous, [key]: previous[key] + 1 }));
      setDueCount((previous) => Math.max(previous - 1, 0));
      advance();
    } catch {
      setGradeError("復習結果を保存できませんでした。もう一度押してください。");
    } finally {
      setBusy(false);
    }
  }

  const example = card ? exampleFor(card) : "";

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6 sm:py-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold">今日の復習</h1>
          {!loading && !loadError && <p className="text-sm text-neutral-400">復習待ち {dueCount} 件</p>}
        </div>

        {loading ? (
          <p role="status" className="text-neutral-400">カードを読み込み中…</p>
        ) : loadError ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-red-300">カードを読み込めませんでした。</p>
            <button onClick={load} className={secondary}>再試行</button>
          </div>
        ) : !card ? (
          <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-5">
            <h2 className="text-lg font-semibold">{queue.length ? "このセットの復習は完了" : "現在、復習待ちのカードはありません"}</h2>
            {queue.length > 0 && (
              <p className="mt-2 text-sm text-neutral-300">
                覚えていた {score.remembered} 件 · 忘れていた {score.forgotten} 件 · スキップ {score.skipped} 件
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              {queue.length > 0 && <button onClick={load} className={primary}>復習待ちを確認</button>}
              <Link href="/" className={secondary}>学習ホームへ</Link>
            </div>
          </section>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-400">
              <label className="flex items-center gap-2">
                出題方向
                <select
                  disabled={busy}
                  value={direction}
                  onChange={(event) => {
                    setDirection(event.target.value === "jp" ? "jp" : "en");
                    setRevealed(false);
                    setTyped("");
                  }}
                  className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-neutral-200"
                >
                  <option value="en">英語 → 意味</option>
                  <option value="jp">意味 → 英語</option>
                </select>
              </label>
              <span>{index + 1} / {queue.length}</span>
            </div>
            <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-5 sm:p-7">
              <p className="text-xs text-neutral-400">{card.source === "youtube" ? "YouTube" : card.source}</p>
              <p className="my-5 break-words text-2xl font-semibold text-amber-200" lang={fromMeaning ? "ja" : "en"}>
                {fromMeaning ? card.jpMeaning : card.word}
              </p>

              {fromMeaning && !revealed && (
                <form onSubmit={(event) => { event.preventDefault(); setRevealed(true); }} className="mb-5">
                  <label className="flex flex-col gap-1 text-sm text-neutral-300">
                    英語を書いてみる（任意）
                    <input
                      lang="en"
                      autoComplete="off"
                      autoCapitalize="off"
                      value={typed}
                      onChange={(event) => setTyped(event.target.value)}
                      className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-base"
                    />
                  </label>
                </form>
              )}

              {revealed && (
                <div className="mb-5 flex flex-col gap-2">
                  {needsMeaning ? (
                    <label className="flex flex-col gap-1 text-sm text-neutral-300">
                      意味をメモ
                      <input
                        value={meaning}
                        maxLength={200}
                        readOnly={busy}
                        onChange={(event) => setMeaning(event.target.value)}
                        className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-base"
                      />
                    </label>
                  ) : (
                    <p className="text-xl text-neutral-100" lang={fromMeaning ? "en" : "ja"}>
                      {fromMeaning ? card.word : card.jpMeaning}
                    </p>
                  )}
                  {fromMeaning && typed.trim() && <p className="text-sm text-neutral-400">入力した答え <span lang="en">{typed}</span></p>}
                  {example && <p className="text-sm text-neutral-400" lang="en">{example}</p>}
                </div>
              )}

              {gradeError && <p role="alert" className="mb-3 text-sm text-red-300">{gradeError}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {revealed ? (
                  <>
                    <button onClick={() => grade(false)} disabled={busy || (needsMeaning && !meaning.trim())} className={secondary}>忘れていた</button>
                    <button onClick={() => grade(true)} disabled={busy || (needsMeaning && !meaning.trim())} className={primary}>覚えていた</button>
                  </>
                ) : (
                  <button onClick={() => setRevealed(true)} className={primary}>
                    {needsMeaning ? "意味をメモする" : "答えを見る"}
                  </button>
                )}
                <button onClick={() => {
                  setScore((previous) => ({ ...previous, skipped: previous.skipped + 1 }));
                  advance();
                }} disabled={busy} className="px-2 py-2 text-sm text-neutral-400 hover:text-neutral-100 disabled:opacity-50">スキップ</button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
