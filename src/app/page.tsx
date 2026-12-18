"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import QuickCapture from "@/components/QuickCapture";
import { apiFetch } from "@/lib/api";

export default function StudyHome() {
  const [stats, setStats] = useState<{ dueCount: number; total: number } | "error" | null>(null);

  function refresh() {
    return apiFetch("/api/test?limit=1")
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { dueCount, total } = await response.json();
        setStats({ dueCount, total });
      })
      .catch(() => setStats("error"));
  }

  useEffect(() => { void refresh(); }, []);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-6 sm:py-12">
        <h1 className="mb-6 text-3xl font-bold tracking-tight">英語の学習</h1>
        <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr]">
          <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-5">
            <h2 className="mb-4 text-lg font-semibold">英語を残す</h2>
            <QuickCapture onSaved={refresh} />
            <Link href="/import" className="mt-4 inline-block text-sm text-neutral-400 underline-offset-4 hover:text-neutral-200 hover:underline">
              LINEの履歴を取り込む
            </Link>
          </section>

          <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-5">
            <h2 className="text-lg font-semibold">今日の復習</h2>
            <p className="mt-2 text-sm text-neutral-400" aria-live="polite">
              {stats === "error" ? "復習件数を取得できませんでした" : stats ? `復習待ち ${stats.dueCount} 件 / 保存済み ${stats.total} 件` : "復習件数を確認中…"}
            </p>
            <Link href="/test" className="mt-4 inline-block rounded-lg border border-amber-400/60 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-400/10">
              復習を始める
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
