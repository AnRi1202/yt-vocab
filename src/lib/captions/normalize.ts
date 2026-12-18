import { tokenize, type Token } from "./tokenize";

export interface Segment {
  start: number;
  end: number;
  text: string;
  tokens: Token[];
}

function mk(start: number, end: number, text: string): Segment {
  const clean = text.replace(/\s+/g, " ").trim();
  return { start, end, text: clean, tokens: tokenize(clean) };
}

/** YouTube timedtext json3 形式 */
export function parseJson3(json: unknown): Segment[] {
  const events = (json as { events?: unknown[] })?.events ?? [];
  const out: Segment[] = [];
  for (const ev of events as Record<string, unknown>[]) {
    const segs = (ev.segs as { utf8?: string }[] | undefined) ?? [];
    const text = segs.map((s) => s.utf8 ?? "").join("").replace(/\n/g, " ");
    if (!text.trim()) continue;
    const start = ((ev.tStartMs as number) ?? 0) / 1000;
    const end = start + (((ev.dDurationMs as number) ?? 2000) / 1000);
    out.push(mk(start, end, text));
  }
  return out;
}

/** WebVTT 形式（yt-dlp のフォールバック、auto 字幕含む） */
export function parseVtt(vtt: string): Segment[] {
  const out: Segment[] = [];
  for (const block of vtt.split(/\r?\n\r?\n/)) {
    const m =
      block.match(/(\d+):(\d+):(\d+)\.(\d+) --> (\d+):(\d+):(\d+)\.(\d+)/) ??
      block.match(/(\d+):(\d+)\.(\d+) --> (\d+):(\d+)\.(\d+)/);
    if (!m) continue;
    const g = m.slice(1).map(Number);
    let start: number, end: number;
    if (g.length === 8) {
      start = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000;
      end = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000;
    } else {
      start = g[0] * 60 + g[1] + g[2] / 1000;
      end = g[3] * 60 + g[4] + g[5] / 1000;
    }
    const lines = block
      .split(/\r?\n/)
      .filter(
        (l) =>
          !l.includes("-->") && l.trim() && !/^\d+$/.test(l.trim()) && !l.includes("<"),
      );
    const text = lines.join(" ");
    if (text.trim()) out.push(mk(start, end, text));
  }
  // auto 字幕の重複キュー（同じ行がロールオーバーで再出する）を畳む
  const dedup: Segment[] = [];
  for (const s of out) {
    const prev = dedup[dedup.length - 1];
    if (prev && prev.text === s.text) {
      prev.end = s.end;
      continue;
    }
    dedup.push(s);
  }
  return dedup;
}

/** en 各行に対して、時間重複が最大の other 行のテキストを対応付ける */
export function alignByOverlap(en: Segment[], other: Segment[]): (string | null)[] {
  return en.map((e) => {
    let best: { s: Segment; ov: number } | null = null;
    for (const o of other) {
      const ov = Math.min(e.end, o.end) - Math.max(e.start, o.start);
      if (ov > 0 && (!best || ov > best.ov)) best = { s: o, ov };
    }
    return best ? best.s.text : null;
  });
}
