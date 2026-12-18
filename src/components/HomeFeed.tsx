"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface HomeVideo {
  id: string;
  title: string;
  channel: string;
  meta: string;
  duration: string | null;
}
interface SumInfo {
  status: string;
  tldr?: string;
}

/** 起動画面: ログイン中アカウントの YouTube ホーム（おすすめ）。要約は裏で先読み */
export default function HomeFeed({
  onOpen,
  resume,
}: {
  onOpen: (url: string, title: string) => void;
  resume: { url: string; title?: string } | null;
}) {
  const [videos, setVideos] = useState<HomeVideo[] | null>(null);
  const [loggedIn, setLoggedIn] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sums, setSums] = useState<Record<string, SumInfo>>({});
  const [cookieMsg, setCookieMsg] = useState("");

  const load = useCallback(async (refresh?: boolean) => {
    setLoading(true);
    setError("");
    try {
      const r = await apiFetch(`/api/home${refresh ? "?refresh=1" : ""}`);
      const j = await r.json();
      setVideos(j.videos || []);
      setLoggedIn(!!j.loggedIn);
      if (j.error) setError(j.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setVideos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 先読み中の要約を数秒おきに確認（全部そろうか 5 分で止める）
  useEffect(() => {
    if (!videos?.length) return;
    const ids = videos.map((v) => v.id).join(",");
    let stop = false;
    const started = Date.now();
    async function poll() {
      try {
        const j = await (await apiFetch(`/api/summary?ids=${ids}`)).json();
        if (stop) return;
        setSums(j.items || {});
        const pending = Object.values<SumInfo>(j.items || {}).some(
          (s) => s.status === "queued" || s.status === "running",
        );
        if (pending && Date.now() - started < 5 * 60_000) setTimeout(poll, 4000);
      } catch {
        // ignore
      }
    }
    poll();
    return () => {
      stop = true;
    };
  }, [videos]);

  async function importCookies() {
    setCookieMsg("Chrome から読み込み中…");
    try {
      const j = await (await apiFetch("/api/cookies", { method: "POST" })).json();
      if (j.ok) {
        setCookieMsg("");
        load(true);
      } else setCookieMsg("✗ " + (j.error || "失敗"));
    } catch (e) {
      setCookieMsg("✗ " + (e instanceof Error ? e.message : String(e)));
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mb-2 flex items-center gap-3 text-sm">
        <span className="font-semibold text-neutral-200">ホーム</span>
        {!loggedIn && videos && <span className="text-xs text-amber-400">YouTube 未ログイン</span>}
        <span className="flex-1" />
        <button
          onClick={() => load(true)}
          disabled={loading}
          className="rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40"
        >
          {loading ? "読み込み中…" : "🔄 更新"}
        </button>
      </div>
      {resume && (
        <button
          onClick={() => onOpen(resume.url, resume.title || "")}
          className="mb-3 w-full truncate rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-left text-sm text-neutral-300 hover:border-amber-500"
        >
          ▶ 続きから: <span className="text-neutral-100">{resume.title || resume.url}</span>
        </button>
      )}
      {error && <p className="mb-2 text-sm text-red-400">ホーム取得失敗: {error}</p>}
      {videos && !loggedIn && (
        <div className="mb-3 rounded-lg border border-amber-500/40 bg-neutral-900 p-3 text-sm text-neutral-300">
          <p>
            おすすめを出すには YouTube のログイン cookie が必要です。設定で「cookie を読むブラウザ」を指定後、手動で読み込めます。以後はログアウト時に自動で再取得します。
          </p>
          <div className="mt-2 flex items-center gap-3">
            <button
              onClick={importCookies}
              className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-black hover:bg-amber-400"
            >
              設定したブラウザからログイン情報を読み込む
            </button>
            <Link href="/settings" className="text-xs text-sky-400 underline">
              設定
            </Link>
            <span className="text-xs text-neutral-400">{cookieMsg}</span>
          </div>
        </div>
      )}
      {videos && loggedIn && !videos.length && !loading && (
        <p className="p-4 text-sm text-neutral-500">おすすめを取得できませんでした（🔄 更新で再試行）</p>
      )}
      {!videos && <p className="animate-pulse p-4 text-sm text-neutral-500">おすすめを取得中…</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(videos || []).map((v) => {
          const s = sums[v.id];
          return (
            <button
              key={v.id}
              onClick={() => onOpen(`https://www.youtube.com/watch?v=${v.id}`, v.title)}
              className="group overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950 text-left hover:border-amber-500"
            >
              <div className="relative aspect-video bg-neutral-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                {v.duration && (
                  <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-xs text-white">
                    {v.duration}
                  </span>
                )}
              </div>
              <div className="p-2">
                <p className="line-clamp-2 text-sm font-medium text-neutral-100 group-hover:text-amber-300">
                  {v.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-neutral-500">
                  {v.channel}
                  {v.meta && ` • ${v.meta}`}
                </p>
                {s?.tldr && <p className="mt-1 line-clamp-3 text-xs text-sky-300/90">📝 {s.tldr}</p>}
                {(s?.status === "queued" || s?.status === "running") && (
                  <p className="mt-1 animate-pulse text-xs text-neutral-600">📝 要約を準備中…</p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
