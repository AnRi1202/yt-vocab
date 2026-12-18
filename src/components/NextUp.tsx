"use client";
import { apiFetch } from "@/lib/api";
import { useEffect, useState } from "react";

interface Rel {
  id: string;
  title: string;
  channel: string;
  views: string | null;
  published: string | null;
}

/** 視聴中の動画の「次に見る候補」サムネstrip。クリックでその動画をこのアプリで開く */
export default function NextUp({
  videoId,
  onOpen,
}: {
  videoId: string;
  onOpen: (id: string, title: string) => void;
}) {
  const [items, setItems] = useState<Rel[] | null>(null);
  const [open, setOpen] = useState(() => {
    try {
      return typeof window === "undefined" ? true : localStorage.getItem("ytv-nextup-open") !== "0";
    } catch {
      return true;
    }
  });
  const [h, setH] = useState(() => {
    const v = Number(typeof window === "undefined" ? "" : localStorage.getItem("ytv-nh"));
    return v >= 120 && v <= 800 ? v : 240;
  });

  // 下縁ドラッグで高さを変える（列幅ドラッグと同じ型）
  function startHeightDrag(e: React.PointerEvent) {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = h;
    const move = (ev: PointerEvent) => {
      const v = Math.max(120, Math.min(800, h0 + ev.clientY - y0));
      setH(v);
      try {
        localStorage.setItem("ytv-nh", String(v));
      } catch {
        // ignore
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  useEffect(() => {
    let dead = false;
    setItems(null);
    apiFetch(`/api/related?videoId=${videoId}`)
      .then((r) => r.json())
      .then((j) => !dead && setItems(j.items || []))
      .catch(() => !dead && setItems([]));
    return () => {
      dead = true;
    };
  }, [videoId]);

  if (items === null)
    return <p className="animate-pulse text-xs text-neutral-500">▶ 次の候補を取得中…</p>;
  if (!items.length) return null;
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-2">
      <button
        onClick={() => {
          setOpen((o) => {
            try {
              localStorage.setItem("ytv-nextup-open", o ? "0" : "1");
            } catch {
              // ignore
            }
            return !o;
          });
        }}
        title="開閉（閉じた状態は保存されます）"
        className="mb-1.5 flex w-full items-center text-left text-xs text-neutral-400 hover:text-neutral-200"
      >
        ▶ 次に見る候補
        <span className="flex-1" />
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="grid grid-cols-3 gap-2 overflow-y-auto pr-1" style={{ height: h }}>
        {items.map((r) => (
          <button
            key={r.id}
            onClick={() => onOpen(r.id, r.title)}
            className="group text-left"
            title={`${r.title} (${r.channel})`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://i.ytimg.com/vi/${r.id}/mqdefault.jpg`}
              alt=""
              loading="lazy"
              className="aspect-video w-full rounded object-cover group-hover:opacity-80"
            />
            <p className="mt-1 line-clamp-2 text-xs text-neutral-300 group-hover:text-amber-300">
              {r.title}
            </p>
            <p className="truncate text-[10px] text-neutral-500">
              {r.channel}
              {r.views && ` ・ ${r.views}`}
              {r.published && ` ・ ${r.published}`}
            </p>
          </button>
        ))}
        </div>
      )}
      {open && (
        <div
          onPointerDown={startHeightDrag}
          title="ここを上下にドラッグで高さを変更"
          className="-mx-2 -mb-2 mt-1.5 flex h-4 cursor-row-resize touch-none items-center justify-center rounded-b-lg bg-neutral-700 text-[10px] leading-none text-neutral-400 hover:bg-amber-500/40 hover:text-black"
        >
          ⣿ 高さ
        </div>
      )}
    </div>
  );
}
