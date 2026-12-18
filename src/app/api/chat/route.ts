import { NextResponse } from "next/server";
import { chatStream } from "@/lib/gateway";
import { getTranscript } from "@/lib/captions";
import { transcriptText } from "@/lib/summary";
import { db } from "@/lib/db";

// 英語先生のチャット。文脈（動画字幕・単語帳・添付ファイル）は server 側で組み立てる
const MAX_MSGS = 12;
const MAX_CHARS = 4000;

const SYSTEM =
  "あなたは日本人に英語を教える先生です。日本語で簡潔に答えます。語法・表現の質問には例文を1つ添えます。" +
  "参考資料が与えられている場合はそれを根拠に答え、資料にない内容は推測と分かるように書きます。";

export async function POST(req: Request) {
  let body: {
    messages?: { role?: string; content?: string }[];
    videoId?: string;
    useDeck?: boolean;
    fileText?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const msgs = (body.messages ?? [])
    .filter(
      (m) =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim(),
    )
    .slice(-MAX_MSGS)
    .map((m) => ({ role: m.role as string, content: (m.content as string).slice(0, MAX_CHARS) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user")
    return NextResponse.json({ error: "messages が不正です" }, { status: 400 });

  const parts: string[] = [];
  if (body.videoId && /^[\w-]{11}$/.test(body.videoId)) {
    try {
      const tr = await getTranscript(body.videoId);
      const lang = tr.en ?? tr.ja;
      if (lang?.segments.length)
        parts.push(`【現在の動画の字幕】\n${transcriptText(lang.segments).slice(0, 15000)}`);
    } catch {
      // 字幕が取れなければ文脈なしで続ける
    }
  }
  if (body.useDeck) {
    const rows = db()
      .prepare("select word, jpMeaning from favorites order by id desc limit 500")
      .all() as { word: string; jpMeaning: string }[];
    if (rows.length)
      parts.push(
        `【ユーザーの単語帳（最近500件）】\n${rows
          .map((r) => `- ${r.word} = ${r.jpMeaning}`)
          .join("\n")
          .slice(0, 8000)}`,
      );
  }
  if (body.fileText && typeof body.fileText === "string" && body.fileText.trim())
    parts.push(`【ユーザーが添付したファイル】\n${body.fileText.trim().slice(0, 15000)}`);

  const messages = [
    { role: "system", content: SYSTEM + (parts.length ? "\n\n" + parts.join("\n\n") : "") },
    ...msgs,
  ];

  const enc = new TextEncoder();
  let closed = false;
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
        await chatStream(messages, push, { priority: "high", maxTokens: 1000 });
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
