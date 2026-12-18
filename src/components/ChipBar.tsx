"use client";

interface Props {
  chips: string[];
  selected?: Set<string>;
  onWordClick: (word: string) => void;
}

export default function ChipBar({ chips, selected, onWordClick }: Props) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 rounded-lg border border-neutral-800 bg-neutral-900 p-2">
      <span className="self-center text-xs text-neutral-500">候補:</span>
      {chips.map((w) => (
        <button
          key={w}
          onClick={() => onWordClick(w)}
          className={`rounded-full px-2.5 py-0.5 text-sm hover:bg-amber-500/40 ${
            selected?.has(w)
              ? "bg-amber-500 font-semibold text-black"
              : "bg-amber-500/20 text-amber-300"
          }`}
        >
          {w}
        </button>
      ))}
    </div>
  );
}
