"use client";

import { apiFetch } from "@/lib/api";
import { useId, useRef, useState, type FormEvent } from "react";

const initial = { expr: "", jp: "", example: "" };
const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-base outline-none focus:border-amber-400";

export default function QuickCapture({ onSaved }: { onSaved?: () => void }) {
  const [entry, setEntry] = useState(initial);
  const [source, setSource] = useState("日常");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const expression = useRef<HTMLInputElement>(null);
  const detailsId = useId();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!entry.expr.trim() || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await apiFetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", source, items: [entry] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "保存できませんでした");
      if (!result.added) {
        setMessage(`「${entry.expr.trim()}」は登録済みです`);
        return;
      }
      setMessage(`「${entry.expr.trim()}」を保存しました`);
      setEntry(initial);
      expression.current?.focus();
      onSaved?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存できませんでした");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-200">
        英単語・表現
        <input
          ref={expression}
          lang="en"
          autoComplete="off"
          autoCapitalize="off"
          maxLength={100}
          required
          readOnly={saving}
          value={entry.expr}
          onChange={(event) => setEntry({ ...entry, expr: event.target.value })}
          placeholder="例  I can live with that"
          className={inputClass}
        />
      </label>
      <details className="text-sm text-neutral-400">
        <summary className="cursor-pointer py-1 hover:text-neutral-200">意味・見つけた場面をメモ</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            意味
            <input className={inputClass} maxLength={200} readOnly={saving} value={entry.jp}
              onChange={(event) => setEntry({ ...entry, jp: event.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            出どころ
            <input className={inputClass} list={detailsId} maxLength={60} readOnly={saving} value={source}
              onChange={(event) => setSource(event.target.value)} />
            <datalist id={detailsId}>
              {["日常", "会話", "読書", "仕事", "ポッドキャスト", "LINE"].map((item) => <option key={item} value={item} />)}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            見かけた文・例文
            <textarea className={inputClass} rows={2} maxLength={400} readOnly={saving}
              value={entry.example} onChange={(event) => setEntry({ ...entry, example: event.target.value })} />
          </label>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="submit" disabled={saving || !entry.expr.trim()}
          className="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-neutral-950 hover:bg-amber-300 disabled:opacity-50">
          {saving ? "保存中…" : "単語帳に保存"}
        </button>
        <p role="status" className="text-sm text-neutral-300">{message}</p>
      </div>
    </form>
  );
}
