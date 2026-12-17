"use client";

import { ArrowUp } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";

export interface ChatComposerProps {
  placeholder?: string;
  disabled?: boolean;
  onSend: (text: string) => Promise<void> | void;
}

export function ChatComposer({
  placeholder = "Type a message...",
  disabled = false,
  onSend,
}: ChatComposerProps) {
  const [value, setValue] = useState("");
  const hasText = value.trim().length > 0;

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    setValue("");
    await onSend(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-transparent pt-1 pb-5">
      <div className="flex items-center gap-3 rounded-full border border-white/[0.12] bg-[#14171D]/90 px-4 py-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.75)] backdrop-blur-xl focus-within:border-white/25">
        <input
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-[#F3F4F6] placeholder-[#6E7684] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={disabled || !hasText}
          aria-label="Send message"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
            hasText && !disabled
              ? "bg-[#0A84FF] text-white shadow-sm hover:bg-[#0077ED]"
              : "cursor-not-allowed bg-transparent text-[#4B5260]"
          }`}
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
