"use client";
import type { KeywordItem } from "@/lib/keywords";

/** 再生中に重要語をプレーヤー画面中央へ。4秒でフェードイン→アウト。クリックは透過（プレーヤーを邪魔しない） */
export default function WordFlash({ item }: { item: KeywordItem }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
      <div className="ytv-flash max-w-[80vw] rounded-2xl px-10 py-6 text-center">
        <div className="text-4xl font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] sm:text-5xl">
          {item.w}
        </div>
        <div className="mt-3 text-xl text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] sm:text-2xl">
          {item.jp}
        </div>
      </div>
    </div>
  );
}
