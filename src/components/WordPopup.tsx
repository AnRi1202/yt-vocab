"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useState } from "react";

interface Props {
  word: string;
  context: string;
  videoId: string;
  videoTitle: string;
  tStart: number;
  tEnd: number;
  onClose: () => void;
  onSaveSentence?: () => void;
}

export default function WordPopup({
  word,
  context,
  videoId,
  videoTitle,
  tStart,
  tEnd,
  onClose,
  onSaveSentence,
}: Props) {
  const [jp, setJp] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [examples, setExamples] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [favorited, setFavorited] = useState(false);

  useEffect(() => {
    let dead = false;
    setLoading(true);
    setError("");
    setFavorited(false);
    (async () => {
      try {
        const tr = await apiFetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "word", items: [{ text: word, context }] }),
        });
        const tj = await tr.json();
        if (dead) return;
        if (!tr.ok) throw new Error(tj.error || "翻訳失敗");
        const r = tj.results?.[0];
        setJp(r?.jp ?? "");
        setNote(r?.note ?? "");
      } catch (e) {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      }
      try {
        const er = await apiFetch("/api/examples", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ word, context }),
        });
        const ej = await er.json();
        if (dead) return;
        setExamples(ej.examples ?? []);
      } catch {
        // 例文は無くても開ける
      }
      if (!dead) setLoading(false);
    })();
    return () => {
      dead = true;
    };
  }, [word, context]);

  async function favorite() {
    await apiFetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word,
        videoId,
        videoTitle,
        tStart,
        tEnd,
        contextSentence: context,
        jpMeaning: jp + (note ? ` (${note})` : ""),
        examplesJson: JSON.stringify(examples),
      }),
    });
    setFavorited(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-[26rem] max-w-[92vw] rounded-xl border border-neutral-700 bg-neutral-900 p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl font-bold text-amber-300">{word}</h2>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200">
            ✕
          </button>
        </div>
        {context && <p className="mb-2 text-xs text-neutral-500">{context}</p>}
        {loading ? (
          <p className="animate-pulse text-neutral-400">翻訳中…</p>
        ) : error ? (
          <p className="text-red-400">{error}</p>
        ) : (
          <>
            <p className="text-lg">{jp}</p>
            {note && <p className="mt-1 text-sm text-sky-300">💡 {note}</p>}
            <ul className="mt-3 list-disc pl-5 text-sm text-neutral-300">
              {examples.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-4 flex items-center justify-between">
          {onSaveSentence ? (
            <button
              onClick={onSaveSentence}
              className="rounded-lg border border-neutral-600 px-3 py-1.5 text-sm text-neutral-300 hover:border-amber-500 hover:text-amber-300"
            >
              ★ この文も保存
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={favorite}
            disabled={loading || !!error || favorited}
            className="rounded-lg bg-amber-500 px-4 py-1.5 font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
          >
            {favorited ? "✓ 登録済み" : "★ お気に入り"}
          </button>
        </div>
      </div>
    </div>
  );
}
