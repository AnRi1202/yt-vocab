import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// ライトナー間隔（ボックス → 次の復習までのミリ秒）
const INTERVALS = [
  10 * 60 * 1000, // box0 → 10分（セッション内で再出題）
  24 * 3600 * 1000, // box1 → 1日
  3 * 24 * 3600 * 1000, // box2 → 3日
  7 * 24 * 3600 * 1000, // box3 → 1週間
  21 * 24 * 3600 * 1000, // box4 → 3週間
  60 * 24 * 3600 * 1000, // box5 → 2ヶ月
];
const MAX_BOX = INTERVALS.length - 1;

/** 復習時刻が来ている（未復習含む）お気に入りを最大 limit 件返す */
export async function GET(req: Request) {
  const limit = Math.max(1, Math.min(Math.trunc(Number(new URL(req.url).searchParams.get("limit"))) || 20, 100));
  const now = Date.now();
  const d = db();
  const due = d
    .prepare(
      `select * from favorites
       where nextReviewAt is null or nextReviewAt <= @now
       order by (nextReviewAt is null), nextReviewAt asc, (jpMeaning = ''), createdAt desc
       limit @limit`,
    )
    .all({ now, limit });
  const dueCount = (
    d
      .prepare(
        "select count(*) as n from favorites where nextReviewAt is null or nextReviewAt <= ?",
      )
      .get(now) as { n: number }
  ).n;
  const total = (d.prepare("select count(*) as n from favorites").get() as { n: number }).n;
  return NextResponse.json({ due, dueCount, total });
}

/** 採点と、未設定の意味の補記をまとめて保存する */
export async function POST(req: Request) {
  let body: { id?: unknown; ok?: unknown; meaning?: unknown };
  try {
    body = await req.json();
    if (!body || typeof body !== "object") throw new Error("bad json");
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const { id, ok } = body;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || typeof ok !== "boolean") {
    return NextResponse.json({ error: "id または採点が不正です" }, { status: 400 });
  }
  const meaning = typeof body.meaning === "string" ? body.meaning.trim().slice(0, 200) : "";
  const d = db();
  const result = d.transaction(() => {
    const row = d.prepare("select box, nextReviewAt from favorites where id=?").get(id) as
      | { box: number; nextReviewAt: number | null }
      | undefined;
    if (!row) return { error: "見つかりません", status: 404 } as const;
    const now = Date.now();
    if (row.nextReviewAt !== null && row.nextReviewAt > now) {
      return { error: "すでに復習済みです", status: 409 } as const;
    }

    const box = ok ? Math.min(row.box + 1, MAX_BOX) : 0;
    d.prepare(
      `update favorites set box=@box, nextReviewAt=@next,
       jpMeaning=case when trim(jpMeaning) = '' then @meaning else jpMeaning end,
       reviewCount=reviewCount+1, correctCount=correctCount+@okInc where id=@id`,
    ).run({ id, box, next: now + INTERVALS[box], meaning, okInc: ok ? 1 : 0 });
    return { favorite: d.prepare("select * from favorites where id=?").get(id) };
  }).immediate();
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ favorite: result.favorite });
}
