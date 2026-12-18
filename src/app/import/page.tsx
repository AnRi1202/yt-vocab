"use client";

import QuickCapture from "@/components/QuickCapture";
import { apiFetch } from "@/lib/api";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface Cand {
  expr: string;
  jp: string;
  example: string;
  exists: boolean;
  checked: boolean;
}
interface SourceRow {
  source: string;
  messages: number;
  words: number;
  last: number | null;
}

const CHUNK = 40;

/** `[LINE]Language group.txt` / `[LINE] ○○とのトーク.txt` → `LINE: Language group` */
function sourceFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").trim();
  const m = base.match(/^\[LINE\]\s*(.*?)(?:とのトーク|のトーク)?(?:履歴)?$/);
  return m ? `LINE: ${m[1] || "トーク"}` : base;
}

const inputCls =
  "rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm outline-none focus:border-amber-500";
const btnCls =
  "rounded-lg bg-amber-500 px-4 py-1.5 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-40";

export default function ImportPage() {
  // チャット取り込み
  const [text, setText] = useState("");
  const [source, setSource] = useState("LINE");
  const [stat, setStat] = useState<{ total: number; already: number; noise: number } | null>(null);
  const [hashes, setHashes] = useState<string[]>([]);
  const [cands, setCands] = useState<Cand[]>([]);
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [sources, setSources] = useState<SourceRow[]>([]);
  const cancelRef = useRef(false);

  const loadSources = () =>
    apiFetch("/api/import")
      .then((r) => r.json())
      .then((j) => setSources(j.sources || []))
      .catch(() => {});
  useEffect(() => {
    loadSources();
  }, []);

  async function post(body: unknown) {
    const r = await apiFetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `API ${r.status}`);
    return j;
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    reset();
    try {
      setText(await f.text());
      setSource(sourceFromFilename(f.name));
    } catch {
      setError("ファイルを読み込めませんでした");
    }
  }

  function reset() {
    setStat(null);
    setHashes([]);
    setCands([]);
    setProgress(null);
    setAnalysisComplete(false);
    setMsg("");
    setError("");
  }

  async function analyze() {
    reset();
    setBusy(true);
    cancelRef.current = false;
    try {
      const p = await post({ action: "parse", text });
      setStat({ total: p.total, already: p.already, noise: p.noise });
      const msgs: { hash: string; line: string }[] = p.messages || [];
      setHashes(msgs.map((m) => m.hash));
      if (!msgs.length) return;
      const chunks: string[][] = [];
      for (let i = 0; i < msgs.length; i += CHUNK) chunks.push(msgs.slice(i, i + CHUNK).map((m) => m.line));
      setProgress({ done: 0, all: chunks.length });
      const seen = new Set<string>();
      const failed: number[] = [];
      for (let i = 0; i < chunks.length; i++) {
        if (cancelRef.current) break;
        try {
          const j = await post({ action: "extract", lines: chunks[i] });
          const fresh: Cand[] = [];
          for (const it of j.items || []) {
            const k = String(it.expr).toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            fresh.push({ ...it, checked: !it.exists });
          }
          setCands((c) => [...c, ...fresh]);
        } catch {
          failed.push(i + 1);
        }
        setProgress({ done: i + 1, all: chunks.length });
      }
      setAnalysisComplete(!failed.length && !cancelRef.current);
      if (failed.length) setError(`抽出に失敗したまとまり: ${failed.join(", ")}（gateway を確認して、もう一度「解析」すれば未取り込み分だけやり直せます）`);
      if (cancelRef.current) setMsg("途中で止めました。ここまでの候補だけ保存できます（発言は取り込み済みにしません）");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const items = cands.filter((c) => c.checked && c.expr.trim());
    // 途中で止めた・失敗したときは発言を取り込み済みにしない（次回また候補に出す）
    const complete = analysisComplete;
    if (complete) setError("");
    setBusy(true);
    try {
      const j = await post({ action: "save", source, items, hashes: complete ? hashes : [] });
      setMsg(
        `${j.added} 語を保存しました（登録済みでスキップ ${j.skipped}）。` +
          (complete ? `発言 ${j.marked} 件を取り込み済みにしました。次回は新しい発言だけ解析します。` : ""),
      );
      setCands([]);
      setHashes([]);
      loadSources();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const upd = (i: number, patch: Partial<Cand>) =>
    setCands((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const nChecked = cands.filter((c) => c.checked).length;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col gap-4 overflow-y-auto p-4">
      <h1 className="text-lg font-bold">📥 単語の取り込み</h1>

      <section className="flex flex-col gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-3">
        <QuickCapture onSaved={loadSources} />
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-3">
        <h2 className="text-sm font-semibold text-neutral-300">チャット履歴から取り込む（LINE の「トーク履歴を送信」）</h2>
        <p className="text-xs text-neutral-500">
          「新しい発言を解析」を押すと、対象の発言を設定画面で指定した AI ゲートウェイに送ります。取り込み済みの発言は対象から外れます。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" disabled={busy} accept=".txt,text/plain" onChange={(e) => onFile(e.target.files?.[0])} className="text-xs text-neutral-400" />
          <label className="flex items-center gap-1 text-xs text-neutral-400">
            出どころ
            <input value={source} onChange={(e) => setSource(e.target.value)} className={`${inputCls} w-56`} />
          </label>
        </div>
        <textarea
          disabled={busy}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (stat) reset();
          }}
          placeholder="またはトーク履歴を貼り付け"
          rows={5}
          className={`${inputCls} font-mono text-xs`}
        />
        <div className="flex items-center gap-2">
          <button onClick={analyze} disabled={busy || !text.trim()} className={btnCls}>
            新しい発言を解析
          </button>
          {busy && progress && progress.done < progress.all && (
            <button onClick={() => (cancelRef.current = true)} className="text-xs text-neutral-400 hover:text-red-400">
              止める
            </button>
          )}
          {stat && (
            <span className="text-xs text-neutral-400">
              英語を含む発言 {stat.total} 件（取り込み済み {stat.already}・新規 {stat.total - stat.already}）
              {progress && ` / 抽出 ${progress.done}/${progress.all}`}
            </span>
          )}
        </div>
        {stat && stat.total === stat.already && !busy && <p className="text-sm text-neutral-400">新しい発言はありません。</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}
        {msg && <p className="text-sm text-emerald-400">{msg}</p>}

        {!!cands.length && (
          <>
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>
                候補 {cands.length}（選択 {nChecked}）。訳と例文は直してから保存できます。
              </span>
              <span className="flex gap-3">
                <button onClick={() => setCands((cs) => cs.map((c) => ({ ...c, checked: !c.exists })))} className="hover:text-neutral-200">
                  未登録を全選択
                </button>
                <button onClick={() => setCands((cs) => cs.map((c) => ({ ...c, checked: false })))} className="hover:text-neutral-200">
                  全解除
                </button>
              </span>
            </div>
            <div className="max-h-[50vh] overflow-y-auto rounded border border-neutral-800">
              <table className="w-full text-sm">
                <tbody>
                  {cands.map((c, i) => (
                    <tr key={i} className={`border-t border-neutral-800 align-top ${c.exists ? "opacity-50" : ""}`}>
                      <td className="px-2 py-1.5">
                        <input type="checkbox" checked={c.checked} onChange={(e) => upd(i, { checked: e.target.checked })} />
                      </td>
                      <td className="w-52 px-1 py-1">
                        <input value={c.expr} onChange={(e) => upd(i, { expr: e.target.value })} className="w-full bg-transparent font-bold text-amber-300 outline-none" />
                        {c.exists && <span className="text-xs text-neutral-500">登録済み</span>}
                      </td>
                      <td className="w-48 px-1 py-1">
                        <input value={c.jp} onChange={(e) => upd(i, { jp: e.target.value })} className="w-full bg-transparent text-neutral-200 outline-none" />
                      </td>
                      <td className="px-1 py-1">
                        <input value={c.example} onChange={(e) => upd(i, { example: e.target.value })} className="w-full bg-transparent text-xs text-neutral-500 outline-none" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {stat && !busy && (cands.length > 0 || (hashes.length > 0 && analysisComplete)) && (
          <button onClick={save} disabled={busy} className={`${btnCls} self-start`}>
            {nChecked ? `選んだ ${nChecked} 語を保存` : "語句を追加せず取り込みを完了"}
          </button>
        )}
      </section>

      {!!sources.length && (
        <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-sm">
          <h2 className="mb-1 text-sm font-semibold text-neutral-300">これまでの取り込み</h2>
          <ul className="text-xs text-neutral-400">
            {sources.map((s) => (
              <li key={s.source}>
                {s.source}: {s.words} 語{s.messages ? `・発言 ${s.messages} 件` : ""}
                {s.last ? `（最終 ${new Date(s.last).toLocaleDateString("ja-JP")}）` : ""}
              </li>
            ))}
          </ul>
          <Link href="/words" className="mt-1 inline-block text-xs text-sky-400 hover:underline">
            単語リストで見る →
          </Link>
        </section>
      )}
    </div>
  );
}
