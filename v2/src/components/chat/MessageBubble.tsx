"use client";

import type { ReactNode } from "react";
import type { ChatMessage } from "@/types/chat";
import { GoogleAuthCard } from "./GoogleAuthCard";

export interface MessageBubbleProps {
  message: ChatMessage;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
  isAuthenticated: boolean;
  onSignIn: () => void;
}

interface IncomingMeta {
  label: string;
  avatarSrc: string;
  showOnlineDot: boolean;
}

function getIncomingMeta(
  senderType: ChatMessage["sender_type"]
): IncomingMeta {
  switch (senderType) {
    case "LUKE":
      return {
        label: "Luke",
        avatarSrc: "/images/luke.png",
        showOnlineDot: true,
      };
    case "ASSISTANT":
      return {
        label: "Assistant",
        avatarSrc: "/images/assistant.png",
        showOnlineDot: false,
      };
    case "FRONT_DESK":
    default:
      return {
        label: "Reception",
        avatarSrc: "/images/reception.png",
        showOnlineDot: false,
      };
  }
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-black/10 px-1 py-0.5 font-mono text-[13px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-black/30 underline-offset-2 hover:decoration-black/70"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

function renderFormattedMarkdown(content: string): ReactNode {
  const lines = content.split("\n");
  return lines.map((line, i) => {
    const bulletMatch = line.match(/^\s*(?:[-*]|\u2022)\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div key={i} className="flex gap-2 pl-1">
          <span className="select-none opacity-60">&bull;</span>
          <span>{renderInlineMarkdown(bulletMatch[1])}</span>
        </div>
      );
    }
    return (
      <span key={i} className="block min-h-[1em]">
        {renderInlineMarkdown(line)}
      </span>
    );
  });
}

export function MessageBubble({
  message,
  isFirstInGroup = true,
  isLastInGroup = true,
  isAuthenticated,
  onSignIn,
}: MessageBubbleProps) {
  if (message.sender_type === "SYSTEM") {
    return (
      <div className="mt-4 flex justify-center py-1">
        <span className="rounded-full border border-white/10 bg-[#14171D]/90 px-3 py-1 text-xs text-[#8E95A2] shadow-[0_8px_20px_rgba(0,0,0,0.45)] backdrop-blur-md">
          {message.content}
        </span>
      </div>
    );
  }

  if (message.sender_type === "VISITOR") {
    const spacing = isFirstInGroup ? "mt-5 first:mt-0" : "mt-1.5";
    const corners =
      isFirstInGroup && isLastInGroup
        ? "rounded-[22px] rounded-br-[6px]"
        : isFirstInGroup
          ? "rounded-[22px] rounded-br-[8px]"
          : isLastInGroup
            ? "rounded-[22px] rounded-tr-[8px] rounded-br-[6px]"
            : "rounded-[22px] rounded-tr-[8px] rounded-br-[8px]";

    return (
      <div className={`${spacing} flex justify-end`}>
        <div
          className={`ml-auto max-w-[82%] ${corners} bg-[#0A84FF]/85 px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-white shadow-[0_10px_28px_rgba(0,0,0,0.48)] backdrop-blur-md`}
        >
          {message.content}
        </div>
      </div>
    );
  }

  const meta = getIncomingMeta(message.sender_type);
  const showAuthCard =
    message.sender_type === "ASSISTANT" &&
    (message.ui_payload?.ui_card === "google_auth" ||
      message.ui_payload?.type === "google_auth");

  const spacing = isFirstInGroup ? "mt-8 first:mt-0" : "mt-1.5";
  const corners =
    isFirstInGroup && isLastInGroup
      ? "rounded-[22px] rounded-tl-[6px]"
      : isFirstInGroup
        ? "rounded-[22px] rounded-tl-[6px] rounded-bl-[8px]"
        : isLastInGroup
          ? "rounded-[22px] rounded-tl-[8px]"
          : "rounded-[22px] rounded-tl-[8px] rounded-bl-[8px]";

  return (
    <div className={`${spacing} flex flex-col items-start`}>
      <div
        className={`relative max-w-[88%] ${corners} bg-[#F1F3F5]/85 px-4 py-3.5 text-[15px] leading-relaxed text-[#111318] shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-md`}
      >
        {isFirstInGroup && (
          <>
            <div className="pointer-events-none absolute -top-5 -left-5 h-10 w-10 select-none overflow-visible">
              <img
                src={meta.avatarSrc}
                alt={meta.label}
                className="h-10 w-10 object-contain"
              />
              {meta.showOnlineDot && (
                <span
                  aria-label="Luke is live"
                  className="absolute -top-0.5 -left-0.5 h-2.5 w-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#0B0D10]"
                />
              )}
            </div>
            <span className="absolute -top-5 left-[26px] text-[12px] font-medium whitespace-nowrap text-[#8E95A2]">
              {meta.label}
            </span>
          </>
        )}

        <div className="space-y-1">
          {renderFormattedMarkdown(message.content)}
        </div>
      </div>

      {showAuthCard && (
        <GoogleAuthCard
          isAuthenticated={isAuthenticated}
          onSignIn={onSignIn}
        />
      )}
    </div>
  );
}
