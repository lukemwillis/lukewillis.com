"use client";

import { ArrowDown } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface ChatShellProps {
  profileSlot?: ReactNode;
  bannerSlot?: ReactNode;
  messagesSlot: ReactNode;
  chipsSlot?: ReactNode;
  errorSlot?: ReactNode;
  composerSlot: ReactNode;
  footerSlot?: ReactNode;
  /** Incrementing or changing value triggers smooth scroll to bottom of chat. */
  autoScrollKey?: string | number;
}

/**
 * UI Slot Architecture shell: full-bleed #0B0D10 canvas with a centered
 * debossed logo watermark, document-level scrolling, sticky bottom chat
 * controls, a left-aligned scroll-to-bottom button, and a footer below the fold.
 */
export function ChatShell({
  profileSlot,
  bannerSlot,
  messagesSlot,
  chipsSlot,
  errorSlot,
  composerSlot,
  footerSlot,
  autoScrollKey,
}: ChatShellProps) {
  const mainRef = useRef<HTMLElement | null>(null);
  const hasMountedRef = useRef(false);
  const isAutoScrollingRef = useRef(false);
  const [isScrolledUp, setIsScrolledUp] = useState(false);

  const getChatBottomScrollTop = useCallback(() => {
    const el = mainRef.current;
    if (!el) return 0;
    return Math.max(0, el.offsetTop + el.offsetHeight - window.innerHeight - 12);
  }, []);

  const scrollToChatBottom = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      isAutoScrollingRef.current = true;
      setIsScrolledUp(false);
      const targetTop = getChatBottomScrollTop();
      window.scrollTo({ top: targetTop, behavior });
      setTimeout(() => {
        isAutoScrollingRef.current = false;
      }, 500);
    },
    [getChatBottomScrollTop]
  );

  // Track whether user is scrolled up above the bottom of the chat section
  useEffect(() => {
    const updateScrollState = () => {
      if (isAutoScrollingRef.current) return;
      const chatBottom = getChatBottomScrollTop();
      setIsScrolledUp(window.scrollY < chatBottom - 100);
    };

    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [getChatBottomScrollTop, autoScrollKey]);

  // Auto-scroll to bottom of chat (above sticky pills & composer) on new messages
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const frame = requestAnimationFrame(() => {
      scrollToChatBottom("smooth");
    });
    return () => cancelAnimationFrame(frame);
  }, [autoScrollKey, scrollToChatBottom]);

  return (
    <div className="relative min-h-dvh w-full bg-[#0B0D10] text-[#F3F4F6]">
      {/* Centered debossed monogram watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center"
      >
        <img
          src="/images/logo.svg"
          alt=""
          className="h-16 w-16 select-none opacity-[0.18] [filter:drop-shadow(0_1px_0_rgba(255,255,255,0.06))] sm:h-20 sm:w-20"
        />
      </div>

      {/* Primary chat column: occupies at least 100dvh so footer stays below the fold */}
      <main
        ref={mainRef}
        className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-5 sm:px-6"
      >
        {profileSlot}
        {bannerSlot}
        {messagesSlot}

        {/* Transparent sticky floating dock for scroll-to-bottom, pills & input */}
        <div className="sticky bottom-0 z-20 bg-transparent pt-2">
          {(isScrolledUp || chipsSlot) && (
            <div className="mb-3 flex items-end justify-between gap-3 bg-transparent">
              {isScrolledUp ? (
                <button
                  type="button"
                  onClick={() => scrollToChatBottom("smooth")}
                  aria-label="Scroll to bottom"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-[#14171D]/90 text-[#F3F4F6] shadow-[0_10px_28px_rgba(0,0,0,0.7)] backdrop-blur-xl transition hover:bg-[#1E222B] active:scale-95"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              ) : (
                <span />
              )}
              {chipsSlot}
            </div>
          )}
          {errorSlot}
          {composerSlot}
        </div>
      </main>

      {/* Footer hidden below the fold */}
      {footerSlot}
    </div>
  );
}
