"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useState } from "react";

function toSec(ts: string): number {
  return ts.split(":").reduce((a, x) => a * 60 + Number(x), 0);
}

/** 動画の要約（キャッシュ済みなら即表示、未生成ならストリーミング）。[mm:ss] はクリックでシーク */
export default function SummaryPanel({
  videoId,
  title,
  onSeek,
}: {
  videoId: string;
  title?: string;
  onSeek: (t: number) => void;
}) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"loading" | "streaming" | "done" | "error">("loading");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(true);
  const [nonce, setNonce] = useState(0);
  interface Desc {
    channel: string;
    channelUrl: string;
    description: string;
    views: number | null;
    uploadDate: string;
  }
  const [desc, setDesc] = useState<Desc | "loading" | null>(null);
  const [descOpen, setDescOpen] = useState(false);

  async function toggleDesc() {
    const next = !descOpen;
    setDescOpen(next);
    if (!next || desc) return;
    setDesc("loading");
    try {
      const r = await apiFetch(`/api/videoinfo?videoId=${videoId}`);
      const j = await r.json();
      setDesc(r.ok && !j.error ? j : { channel: "", channelUrl: "", description: `取得失敗: ${j.error || r.status}`, views: null, uploadDate: "" });
    } catch (e) {
      setDesc({ channel: "", channelUrl: "", description: `取得失敗: ${e instanceof Error ? e.message : String(e)}`, views: null, uploadDate: "" });
    }
  }

  useEffect(() => {
    try {
      setOpen(localStorage.getItem("ytv-summary-open") !== "0");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    setText("");
    setError("");
    setStatus("loading");
    setDesc(null);
    setDescOpen(false);
    (async () => {
      try {
        const r = await apiFetch(
          `/api/summary?videoId=${videoId}${title ? `&title=${encodeURIComponent(title)}` : ""}`,
          { signal: ac.signal },
        );
        if ((r.headers.get("content-type") || "").includes("application/json")) {
          const j = await r.json();
          if (!r.ok || j.error) {
            setError(j.error || `HTTP ${r.status}`);
            setStatus("error");
          } else {
            setText(j.summary);
            setStatus("done");
          }
          return;
        }
        setStatus("streaming");
        const reader = r.body!.getReader();
        const dec = new TextDecoder();
        let acc = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += dec.decode(value, { stream: true });
          setText(acc);
        }
        const err = acc.match(/\n\[エラー\] (.*)$/);
        if (err) {
          setText(acc.slice(0, err.index));
          setError(err[1]);
          setStatus("error");
        } else setStatus("done");
      } catch (e) {
        if (ac.signal.aborted) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      }
    })();
    return () => ac.abort();
  }, [videoId, title, nonce]);

  function toggle() {
    setOpen((o) => {
      try {
        localStorage.setItem("ytv-summary-open", o ? "0" : "1");
      } catch {
        // ignore
      }
      return !o;
    });
  }

  const lines = text.split("\n").filter((l) => l.trim());

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-900 text-sm">
      <div className="flex items-center gap-2 px-3 py-1.5 text-xs">
        <button
          onClick={toggle}
          className="flex flex-1 items-center gap-2 text-left text-neutral-400 hover:text-neutral-200"
        >
          <span className="font-semibold text-sky-300">📝 要約</span>
          {status === "loading" && <span className="animate-pulse">字幕を取得中…</span>}
          {status === "streaming" && <span className="animate-pulse">生成中…</span>}
          <span className="flex-1" />
          <span>{open ? "▲" : "▼"}</span>
        </button>
        <button
          onClick={toggleDesc}
          title="概要欄を開く/閉じる"
          className="shrink-0 text-neutral-400 hover:text-amber-300"
        >
          {descOpen ? "▲ 概要欄" : "📄 概要欄"}
        </button>
      </div>
      {descOpen && (
        <div className="border-t border-neutral-800 px-3 py-2 text-xs text-neutral-400">
          {desc === "loading" ? (
            <p className="animate-pulse">概要欄を取得中…（数秒）</p>
          ) : desc ? (
            <>
              {(desc.channel || desc.uploadDate || desc.views != null) && (
                <p className="mb-1 text-neutral-500">
                  {desc.channelUrl ? (
                    <a
                      href={desc.channelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-neutral-400 hover:text-sky-300"
                    >
                      {desc.channel} ↗
                    </a>
                  ) : (
                    desc.channel
                  )}
                  {desc.uploadDate &&
                    ` ・ ${desc.uploadDate.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")}`}
                  {desc.views != null && ` ・ ${desc.views.toLocaleString()} 回視聴`}
                </p>
              )}
              <p className="max-h-48 overflow-y-auto whitespace-pre-line">
                {desc.description || "（概要欄なし）"}
              </p>
            </>
          ) : null}
        </div>
      )}
      {open && (
        <div className="max-h-64 overflow-y-auto px-3 pb-2">
          {lines.map((l, i) => {
            const isTldr = /^\s*ひとこと[:：]/.test(l);
            if (isTldr)
              return (
                <p key={i} className="mb-1.5 font-medium text-neutral-100">
                  {l.replace(/^\s*ひとこと[:：]\s*/, "")}
                </p>
              );
            if (/^\s*要点[:：]?\s*$/.test(l)) return null;
            const m = l.match(/^\s*[-・*]\s*\[(\d{1,2}(?::\d{2}){1,2})\]\s*(.*)$/);
            if (m)
              return (
                <p key={i} className="flex gap-2 py-0.5 text-neutral-300">
                  <button
                    onClick={() => onSeek(toSec(m[1]))}
                    className="shrink-0 font-mono text-xs text-sky-400 hover:text-sky-200"
                  >
                    {m[1]}
                  </button>
                  <span>{m[2]}</span>
                </p>
              );
            return (
              <p key={i} className="py-0.5 text-neutral-300">
                {l.replace(/^\s*[-・*]\s*/, "• ")}
              </p>
            );
          })}
          {status === "error" && (
            <p className="text-xs text-red-400">
              要約できませんでした: {error}{" "}
              <button onClick={() => setNonce((n) => n + 1)} className="underline hover:text-red-200">
                再試行
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
