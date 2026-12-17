"use client";

import { ShieldCheck } from "lucide-react";

export interface GoogleAuthCardProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
}

export function GoogleAuthCard({
  isAuthenticated,
  onSignIn,
}: GoogleAuthCardProps) {
  if (isAuthenticated) {
    return (
      <div className="mt-2 ml-5 flex max-w-[440px] items-center gap-2 rounded-2xl border border-emerald-500/25 bg-[#14171D] px-4 py-3 text-xs text-emerald-300">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#22C55E]" />
        <span>
          Google account linked — Luke&apos;s replies will also be emailed if you
          step away.
        </span>
      </div>
    );
  }

  return (
    <div className="mt-2 ml-5 max-w-[440px] rounded-2xl border border-white/10 bg-[#14171D] p-4 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      <button
        type="button"
        onClick={onSignIn}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-[#111318] transition hover:bg-gray-100 active:scale-[0.99]"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        Continue with Google
      </button>
      <p className="mt-2.5 text-center text-xs text-[#8E95A2]">
        Save this thread &amp; get Luke&apos;s reply by email if you step away.
      </p>
    </div>
  );
}
