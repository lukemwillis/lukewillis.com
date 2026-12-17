"use client";

import type { StaticChip } from "@/data/staticTree";

export interface QuickReplyChipsProps {
  chips: StaticChip[];
  disabled?: boolean;
  onSelect: (chip: StaticChip) => void;
}

export function QuickReplyChips({
  chips,
  disabled = false,
  onSelect,
}: QuickReplyChipsProps) {
  if (chips.length === 0) return null;

  return (
    <div className="ml-auto flex max-w-[88%] flex-wrap justify-end gap-2 bg-transparent">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(chip)}
          className="rounded-full bg-[#0A84FF] px-4 py-2 text-[13.5px] font-medium text-white shadow-[0_10px_26px_rgba(0,0,0,0.65),0_2px_10px_rgba(10,132,255,0.3)] transition hover:bg-[#0077ED] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
