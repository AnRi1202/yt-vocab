"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useRef, useState } from "react";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

/** 英語先生のチャット。現在の動画字幕・単語帳・テキストファイルを文脈にできる（OFF にすれば一般的な質問のみ） */
export default function ChatPanel({
  videoId,
  open,
  onToggle,
}: {
  videoId: string;
  open: boolean;
  onToggle: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [useVideo, setUseVideo] = useState(true);
  const [useDeck, setUseDeck] = useState(true);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [msgs]);

  // 動画を変えたら会話は初期化（文脈が変わるので）
  useEffect(() => {
    setMsgs([]);
  }, [videoId]);

  if (!open)
    return (
      <button
        onClick={onToggle}
        title="英語の先生を開く"
        className="flex min-h-0 flex-1 flex-col items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900 py-2 text-xs text-neutral-400 hover:border-emerald-500 hover:text-emerald-300"
      >
        <span className="text-base">🤖</span>
        <span style={{ writingMode: "vertical-rl" }}>英語の先生</span>
      </button>
    );

  async function pickFile(f: File | undefined) {
    if (!f) {
      setFile(null);
      return;
    }
    const text = (await f.text()).slice(0, 200_000);
    setFile({ name: f.name, text });
  }

  async function send() {
    const q = input.trim();
    if (!q || busy) return;
    setInput("");
    const history: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    setBusy(true);
    try {
      const r = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history,
          videoId: useVideo ? videoId : undefined,
          useDeck,
          fileText: file?.text,
        }),
      });
      if (!r.body) throw new Error(`API ${r.status}`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setMsgs([...history, { role: "assistant", content: acc }]);
      }
    } catch (e) {
      setMsgs([...history, { role: "assistant", content: `送信に失敗: ${e instanceof Error ? e.message : String(e)}` }]);
    } finally {
      setBusy(false);
    }
  }

  const chk = "accent-amber-500";
  const chkLabel = "flex items-center gap-1 text-xs text-neutral-400 cursor-pointer select-none";

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-neutral-800 bg-neutral-900 text-sm">
      <button
        onClick={onToggle}
        title="閉じると細い帯になります"
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-neutral-400 hover:text-neutral-200"
      >
        <span className="font-semibold text-emerald-300">🤖 英語の先生</span>
        {busy && <span className="animate-pulse">考え中…</span>}
        <span className="flex-1" />
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 pb-2">
          <div ref={scrollRef} className="min-h-16 flex-1 overflow-y-auto pr-1">
            {!msgs.length && (
              <p className="py-2 text-xs text-neutral-500">
                何でも聞いてください。例: 「この動画で一番大事な表現は?」「make と make up の違いは?」
              </p>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`mb-1.5 ${m.role === "user" ? "text-right" : ""}`}>
                <span
                  className={`inline-block max-w-[92%] whitespace-pre-wrap rounded-lg px-2.5 py-1.5 text-left ${
                    m.role === "user"
                      ? "bg-amber-500/20 text-amber-100"
                      : "bg-neutral-800 text-neutral-200"
                  }`}
                >
                  {m.content || (busy && i === msgs.length - 1 ? "…" : "")}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={chkLabel} title="現在の動画の字幕を先生に見せる">
              <input type="checkbox" className={chk} checked={useVideo} onChange={(e) => setUseVideo(e.target.checked)} />
              📹 この動画
            </label>
            <label className={chkLabel} title="保存済み単語帳を先生に見せる">
              <input type="checkbox" className={chk} checked={useDeck} onChange={(e) => setUseDeck(e.target.checked)} />
              📚 単語帳
            </label>
            <label className={chkLabel} title="テキストファイルを添付して内容について聞く">
              📎 {file ? (
                <span className="text-emerald-300">
                  {file.name}{" "}
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      setFile(null);
                    }}
                    className="text-neutral-500 hover:text-red-400"
                  >
                    ✕
                  </button>
                </span>
              ) : (
                <span className="text-neutral-500 underline decoration-dotted">ファイルを添付</span>
              )}
              <input
                type="file"
                accept=".txt,.md,.srt,.vtt,.log,.csv"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
            </label>
            <span className="flex-1" />
            {!!msgs.length && (
              <button onClick={() => setMsgs([])} className="text-xs text-neutral-500 hover:text-neutral-200">
                🗑 会話クリア
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  send();
                }
              }}
              placeholder="質問を入力して Enter（例: この動画の要点は?）"
              className="flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm outline-none focus:border-emerald-500"
            />
            <button
              onClick={send}
              disabled={busy || !input.trim()}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-40"
            >
              送信
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
