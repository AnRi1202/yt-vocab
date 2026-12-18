import { NextResponse } from "next/server";
import { cachedSummary, summarize, summaryStatus, tldr } from "@/lib/summary";
import { getTranscript } from "@/lib/captions";

const ID = /^[\w-]{11}$/;

/**
 * ?ids=a,b,c → 一覧用の状態と「ひとこと」
 * ?videoId=x[&title=] → キャッシュ済みなら JSON、未生成ならテキストをストリーミング
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const ids = sp.get("ids");
  if (ids != null) {
    const out: Record<string, { status: string; tldr?: string }> = {};
    for (const id of ids.split(",").filter((x) => ID.test(x)).slice(0, 60)) {
      const st = summaryStatus(id);
      const s = st === "ready" ? cachedSummary(id) : null;
      out[id] = s ? { status: st, tldr: tldr(s) } : { status: st };
    }
    return NextResponse.json({ items: out });
  }

  const videoId = sp.get("videoId") || "";
  if (!ID.test(videoId)) return NextResponse.json({ error: "videoId が不正です" }, { status: 400 });
  const hit = cachedSummary(videoId);
  if (hit != null) return NextResponse.json({ summary: hit, cached: true });

  // 字幕が無い等はストリーム開始前に JSON エラーで返す
  const tr = await getTranscript(videoId);
  if (!(tr.en ?? tr.ja)?.segments.length)
    return NextResponse.json({ error: tr.error || "字幕がないため要約できません" }, { status: 422 });

  const enc = new TextEncoder();
  let closed = false; // ブラウザ側で閉じられても生成は続けてキャッシュする
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      closed = true;
    },
    async start(ctrl) {
      const push = (d: string) => {
        if (closed) return;
        try {
          ctrl.enqueue(enc.encode(d));
        } catch {
          closed = true;
        }
      };
      try {
        await summarize(videoId, { title: sp.get("title") || "", priority: "high", onDelta: push });
      } catch (e) {
        push(`\n[エラー] ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        if (!closed) {
          closed = true;
          ctrl.close();
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
