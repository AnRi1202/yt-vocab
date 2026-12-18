import { createHash } from "node:crypto";

/**
 * LINE の「トーク履歴を送信」で書き出したテキストを発言単位に分ける。
 * - PC/Mac 版: 日付行 `2026.11.13 金曜日`、発言行 `21:47 送信者 本文`（区切りは空白）
 * - スマホ版: 日付行 `2026/11/13(金)`、発言行 `21:47\t送信者\t本文`
 * 時刻で始まらない行は直前の発言の続き（複数行メッセージ）。最初の日付行より前（ヘッダー）は捨てる。
 * 同じトークを書き出し直しても同じ発言は同じ hash になるので、取り込み済みの判定に使う。
 */
export interface ChatMessage {
  hash: string;
  /** LLM に渡す 1 発言ぶんの文字列（日付 時刻 送信者 本文…） */
  line: string;
}

const DATE_RE = /^(\d{4})[./](\d{1,2})[./](\d{1,2})(?:\s|\(|$)/;
const MSG_RE = /^(\d{1,2}:\d{2})[\t ](.*)$/;
// 本文が無い・英語学習に関係しない LINE のシステム行やメディア
const NOISE_RE =
  /(\s\[?(スタンプ|画像|写真|動画|ファイル|ボイスメッセージ|アルバム|ノート|位置情報|連絡先)\]?$|メッセージの送信を取り消しました|グループに追加しました|グループに参加しました|グループを退会しました|プロフィール画像を変更しました|グループ名を|通話時間|通話をキャンセル|不在着信)/;

export function parseChat(text: string): { messages: ChatMessage[]; noise: number } {
  const out: { date: string; time: string; body: string[] }[] = [];
  let date = "";
  let current: (typeof out)[number] | undefined;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const d = line.match(DATE_RE);
    if (d && !MSG_RE.test(line)) {
      date = `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}`;
      current = undefined;
      continue;
    }
    if (!date) continue; // ヘッダー（[LINE] ○○のトーク履歴 / 保存日時 など）
    const m = line.match(MSG_RE);
    if (m) {
      const body = m[2].replace(/\t/g, " ");
      current = { date, time: m[1].padStart(5, "0"), body: [body] };
      out.push(current);
    } else {
      current?.body.push(line);
    }
  }
  let noise = 0;
  const messages = new Map<string, ChatMessage>();
  for (const o of out) {
    while (o.body.length > 1 && !o.body[o.body.length - 1].trim()) o.body.pop();
    const body = o.body.join("\n");
    // 英字が 2 文字以上続かない発言（日本語だけ・スタンプ）は英単語の材料にならない
    if ((o.body.length === 1 && NOISE_RE.test(body)) || !/[A-Za-z]{2,}/.test(body)) {
      noise++;
      continue;
    }
    const hash = createHash("sha1").update(`${o.date}\n${o.time}\n${body}`).digest("hex");
    messages.set(hash, { hash, line: `${o.date} ${o.time} ${body}` });
  }
  return { messages: [...messages.values()], noise };
}
