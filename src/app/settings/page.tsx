"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useState } from "react";

interface Override {
  word: string;
  mode: string;
}
interface LogRow {
  at: number;
  ok: number;
  detail: string;
}

const FIELDS: { key: string; label: string }[] = [
  { key: "vaultPath", label: "Vault パス" },
  { key: "freqThreshold", label: "頻出語の既知しきい値 (語数)" },
  { key: "loopPre", label: "ループ前猶予 (秒)" },
  { key: "loopPost", label: "ループ後猶予 (秒)" },
  { key: "gatewayUrl", label: "Gateway URL" },
  { key: "model", label: "Model" },
  { key: "cookiesPath", label: "YouTube cookies.txt (字幕のbot-check回避・ホームのおすすめ用)" },
  { key: "cookiesBrowser", label: "cookie を読むブラウザ (yt-dlp 形式, 例 chrome)" },
];

export default function Settings() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [newWord, setNewWord] = useState("");
  const [newMode, setNewMode] = useState<"known" | "unknown">("unknown");
  const [syncMsg, setSyncMsg] = useState("");
  const [pending, setPending] = useState(0);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [saved, setSaved] = useState(false);
  const [cookieMsg, setCookieMsg] = useState("");

  async function reload() {
    const sj = await (await apiFetch("/api/settings")).json();
    setSettings(sj.settings || {});
    const oj = await (await apiFetch("/api/known")).json();
    setOverrides(oj.overrides || []);
    const gj = await (await apiFetch("/api/sync")).json();
    setPending(gj.pending || 0);
    setLogs(gj.logs || []);
  }
  useEffect(() => {
    reload();
  }, []);

  async function save() {
    await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function importCookies() {
    await save();
    setCookieMsg("読み込み中…");
    const j = await (await apiFetch("/api/cookies", { method: "POST" })).json();
    setCookieMsg(j.ok ? `✓ ${j.count} 件の YouTube cookie を保存（以後ログアウト時は自動で読み直し）` : "✗ " + (j.error || "失敗"));
  }

  async function addOverride() {
    if (!newWord.trim()) return;
    await apiFetch("/api/known", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: newWord.trim(), mode: newMode }),
    });
    setNewWord("");
    reload();
  }

  async function removeOverride(word: string) {
    await apiFetch(`/api/known?word=${encodeURIComponent(word)}`, { method: "DELETE" });
    reload();
  }

  async function sync() {
    setSyncMsg("同期中…");
    const j = await (await apiFetch("/api/sync", { method: "POST" })).json();
    setSyncMsg(
      j.ok ? `✓ 追加 ${j.added} / 既存スキップ ${j.skipped}` : "✗ " + (j.log?.join(" | ") ?? "失敗"),
    );
    reload();
  }

  async function exportJson() {
    const r = await apiFetch("/api/export");
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `yt-vocab-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4">
      <section>
        <h2 className="mb-2 font-bold text-amber-400">設定</h2>
        <div className="flex flex-col gap-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <span className="w-56 text-neutral-400">{f.label}</span>
              <input
                value={settings[f.key] ?? ""}
                onChange={(e) => setSettings({ ...settings, [f.key]: e.target.value })}
                className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
              />
            </label>
          ))}
          <label className="text-sm">
            <input type="checkbox" checked={settings.prefetchSummaries === "1"}
              onChange={(e) => setSettings({ ...settings, prefetchSummaries: e.target.checked ? "1" : "0" })} />
            {" "}おすすめ上位12件のタイトルと字幕を設定した AI に送って要約を先読みする
          </label>
          <button
            onClick={save}
            className="self-start rounded-lg bg-amber-500 px-4 py-1.5 font-semibold text-black hover:bg-amber-400"
          >
            {saved ? "✓ 保存" : "保存"}
          </button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-bold text-amber-400">YouTube ログイン（ホームのおすすめ）</h2>
        <p className="mb-2 text-xs text-neutral-500">
          上の「cookie を読むブラウザ」のプロファイルから youtube.com の cookie だけを cookies.txt に書き出します。
          そのプロファイルで YouTube にログインしておいてください。
        </p>
        <div className="flex items-center gap-3">
          <button
            onClick={importCookies}
            className="rounded-lg bg-sky-500 px-4 py-1.5 font-semibold text-black hover:bg-sky-400"
          >
            ブラウザからログイン情報を読み込む
          </button>
          <span className="text-sm text-neutral-400">{cookieMsg}</span>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-bold text-amber-400">Vault 同期 (english/deck.md)</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={sync}
            className="rounded-lg bg-emerald-500 px-4 py-1.5 font-semibold text-black hover:bg-emerald-400"
          >
            今すぐ同期 (待機 {pending})
          </button>
          <span className="text-sm text-neutral-400">{syncMsg}</span>
        </div>
        {logs.length > 0 && (
          <ul className="mt-2 max-h-40 overflow-y-auto rounded border border-neutral-800 bg-neutral-900 p-2 text-xs text-neutral-500">
            {logs.map((l, i) => (
              <li key={i} className={l.ok ? "" : "text-red-400"}>
                {new Date(l.at).toLocaleString()} — {l.detail}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-bold text-amber-400">既知語の上書き</h2>
        <p className="mb-2 text-xs text-neutral-500">
          候補に出したくない語 → known / 候補に出したい語 → unknown
        </p>
        <div className="flex gap-2">
          <input
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            placeholder="word"
            className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
          />
          <select
            value={newMode}
            onChange={(e) => setNewMode(e.target.value as "known" | "unknown")}
            className="rounded border border-neutral-700 bg-neutral-900 px-1"
          >
            <option value="unknown">unknown (候補に出す)</option>
            <option value="known">known (出さない)</option>
          </select>
          <button onClick={addOverride} className="rounded bg-neutral-700 px-3 hover:bg-neutral-600">
            追加
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {overrides.map((o) => (
            <span
              key={o.word}
              className={`rounded-full px-2 py-0.5 text-xs ${o.mode === "known" ? "bg-neutral-700" : "bg-amber-500/20 text-amber-300"}`}
            >
              {o.word} ({o.mode})
              <button onClick={() => removeOverride(o.word)} className="ml-1 text-neutral-500 hover:text-red-400">
                ✕
              </button>
            </span>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-bold text-amber-400">バックアップ</h2>
        <button onClick={exportJson} className="text-sky-400 underline">
          favorites / overrides / settings を JSON エクスポート
        </button>
      </section>
    </div>
  );
}
