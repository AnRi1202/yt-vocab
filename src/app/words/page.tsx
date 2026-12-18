"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

interface Fav {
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
  deckSyncedAt: number | null;
  box: number;
  reviewCount: number;
  correctCount: number;
}

type Sort = "new" | "old" | "az" | "box" | "weak";

export default function WordsPage() {
  const [favorites, setFavorites] = useState<Fav[]>([]);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "word" | "sentence">("all");
  const [synced, setSynced] = useState<"all" | "yes" | "no">("all");
  const [source, setSource] = useState("");
  const sources = [...new Set(favorites.map((f) => f.source))].sort();
  const [sort, setSort] = useState<Sort>("new");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    setError("");
    apiFetch("/api/favorites")
      .then((r) => {
        if (!r.ok) throw new Error(`API ${r.status}`);
        return r.json();
      })
      .then((j) => setFavorites(j.favorites || []))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = favorites.filter((f) => {
      if (source && f.source !== source) return false;
      if (type !== "all" && f.type !== type) return false;
      if (synced === "yes" && !f.deckSyncedAt) return false;
      if (synced === "no" && f.deckSyncedAt) return false;
      if (
        needle &&
        !f.word.toLowerCase().includes(needle) &&
        !f.jpMeaning.toLowerCase().includes(needle) &&
        !f.contextSentence.toLowerCase().includes(needle)
      )
        return false;
      return true;
    });
    const acc = (f: Fav) => (f.reviewCount ? f.correctCount / f.reviewCount : -1);
    out = [...out].sort((a, b) => {
      switch (sort) {
        case "new":
          return b.id - a.id;
        case "old":
          return a.id - b.id;
        case "az":
          return a.word.toLowerCase().localeCompare(b.word.toLowerCase());
        case "box":
          return b.box - a.box || b.id - a.id;
        case "weak":
          return acc(a) - acc(b) || b.reviewCount - a.reviewCount;
      }
    });
    return out;
  }, [favorites, q, type, synced, source, sort]);

  async function remove(f: Fav) {
    if (!confirm(`"${f.word}" を削除しますか？`)) return;
    await apiFetch(`/api/favorites?id=${f.id}`, { method: "DELETE" });
    setFavorites((fs) => fs.filter((x) => x.id !== f.id));
  }

  const selectCls =
    "rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm outline-none focus:border-amber-500";

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-1 text-lg font-bold">📚 単語リスト</h1>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="単語・意味・文を検索"
          className="min-w-48 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-amber-500"
        />
        <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className={selectCls}>
          <option value="all">語+文</option>
          <option value="word">単語のみ</option>
          <option value="sentence">文のみ</option>
        </select>
        <select value={synced} onChange={(e) => setSynced(e.target.value as typeof synced)} className={selectCls}>
          <option value="all">同期: すべて</option>
          <option value="no">未同期</option>
          <option value="yes">deck済</option>
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} className={selectCls} aria-label="出どころ">
          <option value="">すべての出どころ</option>
          {sources.map((s) => <option key={s} value={s}>{s === "youtube" ? "YouTube" : s}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={selectCls}>
          <option value="new">新しい順</option>
          <option value="old">古い順</option>
          <option value="az">A→Z</option>
          <option value="box">習熟順</option>
          <option value="weak">苦手順</option>
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900">
        {loading ? (
          <p className="animate-pulse p-4 text-sm text-neutral-400">読み込み中…</p>
        ) : !filtered.length ? (
          <p className="p-6 text-center text-sm text-neutral-500">
            {favorites.length ? "条件に合う単語がありません" : "まだ単語がありません。視聴ページで保存してね"}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-neutral-800 text-left text-xs text-neutral-400">
              <tr>
                <th className="px-3 py-2">見出し</th>
                <th className="px-3 py-2">意味</th>
                <th className="hidden px-3 py-2 md:table-cell">文脈</th>
                <th className="px-3 py-2 text-center">テスト</th>
                <th className="px-3 py-2 text-center">同期</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((f) => (
                <tr key={f.id} className="border-t border-neutral-800 align-top hover:bg-neutral-800/60">
                  <td className="max-w-56 px-3 py-2">
                    <span className="font-bold text-amber-300">
                      {f.type === "sentence" ? `“${f.word}”` : f.word}
                    </span>
                    <span
                      className={`ml-1.5 rounded px-1 text-xs ${f.type === "sentence" ? "bg-sky-500/20 text-sky-300" : "bg-neutral-700 text-neutral-400"}`}
                    >
                      {f.type === "sentence" ? "文" : "語"}
                    </span>
                    {!f.videoId && <div className="text-xs text-neutral-400">{f.source}</div>}
                  </td>
                  <td className="max-w-64 px-3 py-2 text-neutral-200">{f.jpMeaning}</td>
                  <td className="hidden max-w-80 px-3 py-2 text-xs text-neutral-500 md:table-cell">
                    {f.contextSentence}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-center text-xs text-neutral-400">
                    {f.reviewCount ? (
                      <span title={`ボックス ${f.box}`}>
                        {"▮".repeat(Math.min(f.box, 5))}
                        {"▯".repeat(Math.max(5 - f.box, 0))} {f.correctCount}/{f.reviewCount}
                      </span>
                    ) : (
                      <span className="text-neutral-600">未復習</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`rounded px-1.5 text-xs ${f.deckSyncedAt ? "bg-emerald-500/20 text-emerald-300" : "bg-neutral-700 text-neutral-400"}`}
                    >
                      {f.deckSyncedAt ? "済" : "未"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                    <Link
                      href={`/review?id=${f.id}`}
                      className="mr-2 text-sky-400 hover:underline"
                      title="単語帳で開く"
                    >
                      {f.videoId ? "▶" : "復習"}
                    </Link>
                    {f.videoId && <a
                      href={`https://youtu.be/${f.videoId}?t=${Math.floor(f.tStart)}`}
                      target="_blank"
                      className="mr-2 text-neutral-400 hover:text-neutral-100"
                      title="YouTube で開く"
                    >
                      ↗
                    </a>}
                    <button
                      onClick={() => remove(f)}
                      className="text-neutral-600 hover:text-red-400"
                      title="削除"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-500">
        <span>
          {filtered.length} / {favorites.length} 件
        </span>
        <div className="flex gap-3">
          <Link href="/test" className="text-sky-400 hover:underline">
            ✍️ テストへ
          </Link>
          <Link href="/settings" className="hover:text-neutral-300">
            deck 同期は設定から
          </Link>
        </div>
      </div>
    </div>
  );
}
