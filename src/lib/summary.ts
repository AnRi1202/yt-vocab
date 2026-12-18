import { db } from "./db";
import { getTranscript } from "./captions";
import { chatStream } from "./gateway";
import { summaryMessages } from "./prompts";
import type { Segment } from "./captions/normalize";

// 長い動画でも 1 回で投げられる上限（qwen は 262k ctx だが共有なので控えめに）
const MAX_CHARS = 120_000;

function mmss(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 字幕を ~20 秒ごとの [mm:ss] 付き行にまとめる */
export function transcriptText(segments: Segment[]): string {
  const lines: string[] = [];
  let cur: string[] = [];
  let curStart = 0;
  let lastText = "";
  for (const s of segments) {
    if (s.text === lastText) continue; // 自動字幕の重複行
    lastText = s.text;
    if (!cur.length) curStart = s.start;
    cur.push(s.text);
    if (s.start - curStart >= 20) {
      lines.push(`[${mmss(curStart)}] ${cur.join(" ")}`);
      cur = [];
    }
  }
  if (cur.length) lines.push(`[${mmss(curStart)}] ${cur.join(" ")}`);
  let out = lines.join("\n");
  if (out.length > MAX_CHARS) out = out.slice(0, MAX_CHARS) + "\n（以降は長すぎるため省略）";
  return out;
}

export function cachedSummary(videoId: string): string | null {
  const row = db().prepare("select summary from summaries where videoId=?").get(videoId) as
    | { summary: string }
    | undefined;
  return row?.summary ?? null;
}

/** 一覧表示用: 「ひとこと:」行だけ */
export function tldr(summary: string): string {
  const line = summary.split("\n").find((l) => l.trim()) ?? "";
  return line.replace(/^\s*ひとこと[:：]\s*/, "").trim();
}

interface Job {
  text: string;
  listeners: Set<(d: string) => void>;
  promise: Promise<string>;
}
const jobs = new Map<string, Job>();
const failed = new Map<string, string>(); // 先読みで失敗した動画（同じプロセス中は再試行しない）

/**
 * 要約を生成（キャッシュ済みなら即返す）。同じ動画の生成中なら相乗りする。
 * onDelta には生成済み部分 → 以降の差分の順に渡す。
 */
export function summarize(
  videoId: string,
  opts?: { title?: string; priority?: "high" | "low"; onDelta?: (d: string) => void },
): Promise<string> {
  const hit = cachedSummary(videoId);
  if (hit != null) {
    opts?.onDelta?.(hit);
    return Promise.resolve(hit);
  }
  let job = jobs.get(videoId);
  if (!job) {
    const j: Job = { text: "", listeners: new Set(), promise: Promise.resolve("") };
    j.promise = (async () => {
      const tr = await getTranscript(videoId);
      const lang = tr.en ?? tr.ja;
      if (!lang?.segments.length) throw new Error(tr.error || "字幕がないため要約できません");
      const full = await chatStream(
        summaryMessages(opts?.title ?? "", transcriptText(lang.segments)),
        (d) => {
          j.text += d;
          for (const l of j.listeners) l(d);
        },
        { priority: opts?.priority ?? "high" },
      );
      const summary = full.trim();
      if (!summary) throw new Error("要約が空でした");
      db()
        .prepare(
          "insert into summaries(videoId,title,summary,source,createdAt) values(?,?,?,?,?) on conflict(videoId) do update set title=excluded.title, summary=excluded.summary, source=excluded.source, createdAt=excluded.createdAt",
        )
        .run(videoId, opts?.title ?? "", summary, lang.source, Date.now());
      return summary;
    })().finally(() => jobs.delete(videoId));
    jobs.set(videoId, j);
    job = j;
  }
  const onDelta = opts?.onDelta;
  if (onDelta) {
    if (job.text) onDelta(job.text);
    job.listeners.add(onDelta);
    const j = job;
    return j.promise.finally(() => j.listeners.delete(onDelta));
  }
  return job.promise;
}

export function summaryStatus(videoId: string): "ready" | "running" | "queued" | "failed" | "none" {
  if (cachedSummary(videoId) != null) return "ready";
  if (jobs.has(videoId)) return "running";
  if (queue.some((q) => q.id === videoId)) return "queued";
  if (failed.has(videoId)) return "failed";
  return "none";
}

// ---- 先読み（ホームのおすすめを裏で要約しておき、開いた瞬間に出す） ----
const queue: { id: string; title: string }[] = [];
let running = false;

export function prefetchSummaries(items: { id: string; title: string }[]) {
  for (const it of items) {
    if (cachedSummary(it.id) != null || failed.has(it.id) || jobs.has(it.id)) continue;
    if (queue.some((q) => q.id === it.id)) continue;
    queue.push(it);
  }
  if (!running) void drain();
}

async function drain() {
  running = true;
  try {
    while (queue.length) {
      const it = queue.shift()!;
      try {
        await summarize(it.id, { title: it.title, priority: "low" });
      } catch (e) {
        failed.set(it.id, e instanceof Error ? e.message : String(e));
      }
    }
  } finally {
    running = false;
  }
}
