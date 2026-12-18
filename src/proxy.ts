import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

/**
 * localhost 限定アプリの入口検査。matcher なし＝静的ファイルを含む全リクエストが対象。
 * 1. Host は 127.0.0.1 / localhost + 許可ポートのみ（DNS rebinding 対策）
 * 2. /api は Origin が付いていれば自分自身のみ（他サイトからのリクエスト対策）
 * 3. /api は起動ごとのセッショントークン X-Session-Token 必須（同じマシンの他プロセス・他ユーザー対策）
 * 許可ポートとトークンは scripts/serve.sh が環境変数で渡す。無ければ全拒否。
 */
const deny = (error: string) => NextResponse.json({ error }, { status: 403, headers: { "Cache-Control": "no-store" } });

function sameToken(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function proxy(req: NextRequest) {
  const ports = (process.env.YT_VOCAB_PORTS || "").split(/[\s,]+/).filter(Boolean);
  const token = process.env.YT_VOCAB_TOKEN || "";
  if (!ports.length || !token) return deny("scripts/serve.sh 経由で起動してください");
  const hosts = ports.flatMap((p) => [`127.0.0.1:${p}`, `localhost:${p}`]);
  if (!hosts.includes(req.headers.get("host") || "")) return deny("Host rejected");
  if (req.nextUrl.pathname.startsWith("/api/")) {
    const origin = req.headers.get("origin");
    if (origin && !hosts.some((h) => origin === `http://${h}`)) return deny("Origin rejected");
    // <img> はヘッダーを付けられないので channelpic だけトークン免除（GET・channelId 検証済み・YouTube アイコンの読み取り専用プロキシ）
    const imgGet = req.nextUrl.pathname === "/api/channelpic" && req.method === "GET";
    if (!imgGet && !sameToken(req.headers.get("x-session-token") || "", token))
      return deny("Access denied");
  }
  return NextResponse.next();
}
