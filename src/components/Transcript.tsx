"use client";
import { useEffect, useRef } from "react";
import type { Segment } from "@/lib/captions/normalize";

interface Props {
  segments: Segment[];
  jaLines: (string | null)[];
  activeIndex: number;
  knownMap: Record<string, boolean>;
  clozeWord?: string;
  selectedWords?: Set<string>;
  onSeek: (t: number) => void;
  onWordClick?: (word: string, seg: Segment) => void;
  onSaveSentence?: (seg: Segment) => void;
}

function clozeMatch(token: string, cloze: string): boolean {
  const t = token.toLowerCase().replace(/[^a-z']/g, "");
  const c = cloze.toLowerCase().replace(/[^a-z']/g, "");
  return !!t && !!c && (t === c || t === c + "s" || t === c + "es" || t === c + "d" || t === c + "ed" || t === c + "ing" || c === t + "s");
}

export default function Transcript({
  segments,
  jaLines,
  activeIndex,
  knownMap,
  clozeWord,
  selectedWords,
  onSeek,
  onWordClick,
  onSaveSentence,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeIndex]);

  return (
    <div ref={containerRef} className="h-full overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-sm leading-relaxed">
      {segments.map((seg, i) => {
        const active = i === activeIndex;
        const nodes: React.ReactNode[] = [];
        let pos = 0;
        seg.tokens.forEach((tok, ti) => {
          if (tok.s > pos) nodes.push(seg.text.slice(pos, tok.s));
          const lower = tok.w.toLowerCase();
          const unknown = !knownMap[lower] && lower.replace(/[^a-z']/g, "").length > 2;
          const hidden = clozeWord && clozeMatch(tok.w, clozeWord);
          const isSel = selectedWords?.has(lower);
          nodes.push(
            <span
              key={ti}
              onClick={(e) => {
                e.stopPropagation();
                if (!hidden) onWordClick?.(tok.w, seg);
              }}
              className={
                hidden
                  ? "select-none rounded bg-neutral-700 text-transparent"
                  : isSel
                    ? "cursor-pointer rounded bg-amber-500 px-0.5 font-semibold text-black"
                    : unknown && onWordClick
                      ? "cursor-pointer rounded px-0.5 underline decoration-amber-500/70 decoration-2 underline-offset-2 hover:bg-amber-500/20"
                      : "cursor-pointer rounded px-0.5 hover:bg-neutral-700"
              }
            >
              {tok.w}
            </span>,
          );
          pos = tok.e;
        });
        if (pos < seg.text.length) nodes.push(seg.text.slice(pos));
        return (
          <div
            key={i}
            ref={active ? activeRef : undefined}
            onClick={() => onSeek(seg.start)}
            className={`group flex cursor-pointer items-start gap-2 rounded px-2 py-1 ${active ? "bg-neutral-700/80" : "hover:bg-neutral-800"}`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-neutral-100">{nodes}</div>
              {jaLines[i] && <div className="text-neutral-400">{jaLines[i]}</div>}
            </div>
            {onSaveSentence && (
              <button
                title="この文を保存"
                onClick={(e) => {
                  e.stopPropagation();
                  onSaveSentence(seg);
                }}
                className={`shrink-0 rounded px-1 text-xs text-neutral-500 hover:bg-neutral-700 hover:text-amber-300 ${active ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
              >
                ★
              </button>
            )}
          </div>
        );
      })}
      {!segments.length && <div className="p-4 text-neutral-500">字幕なし</div>}
    </div>
  );
}
