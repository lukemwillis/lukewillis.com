"use client";

import { X } from "lucide-react";

export interface WelcomeBannerProps {
  message: string;
  onDismiss: () => void;
  onStartNew: () => void;
}

export function WelcomeBanner({
  message,
  onDismiss,
  onStartNew,
}: WelcomeBannerProps) {
  return (
    <div className="sticky top-4 z-20 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/12 bg-[#14171D]/90 px-4 py-2.5 text-xs text-[#F3F4F6] shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl">
      <p className="leading-relaxed text-[#8E95A2]">{message}</p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onStartNew}
          className="rounded-full bg-[#0A84FF] px-3 py-1 font-medium text-white shadow-sm transition hover:bg-[#0077ED]"
        >
          Start something new
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss welcome banner"
          className="rounded-full p-1 text-[#8E95A2] transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
