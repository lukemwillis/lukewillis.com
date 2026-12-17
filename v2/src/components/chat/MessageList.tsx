"use client";

import type { ChatMessage, SessionStage } from "@/types/chat";
import { MessageBubble } from "./MessageBubble";

export interface MessageListProps {
  messages: ChatMessage[];
  stage: SessionStage;
  isTyping: boolean;
  isAuthenticated: boolean;
  onSignIn: () => void;
}

export function MessageList({
  messages,
  stage,
  isTyping,
  isAuthenticated,
  onSignIn,
}: MessageListProps) {
  const typingSender = stage === "EXEC_ASSISTANT" ? "ASSISTANT" : "FRONT_DESK";
  const typingAvatar =
    stage === "EXEC_ASSISTANT"
      ? "/images/assistant.png"
      : "/images/reception.png";
  const typingLabel =
    stage === "EXEC_ASSISTANT" ? "Assistant" : "Reception";

  const lastMessage = messages[messages.length - 1];
  const typingContinuesGroup =
    Boolean(lastMessage) && lastMessage.sender_type === typingSender;

  return (
    <div className="flex flex-1 flex-col justify-end pt-8 pr-1 pb-6 pl-6">
      <div className="flex flex-col">
        {messages.map((msg, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const isFirstInGroup =
            !prev ||
            prev.sender_type === "SYSTEM" ||
            prev.sender_type !== msg.sender_type;
          const isLastInGroup =
            (!next ||
              next.sender_type === "SYSTEM" ||
              next.sender_type !== msg.sender_type) &&
            !(isTyping && i === messages.length - 1 && typingContinuesGroup);

          return (
            <MessageBubble
              key={msg.id}
              message={msg}
              isFirstInGroup={isFirstInGroup}
              isLastInGroup={isLastInGroup}
              isAuthenticated={isAuthenticated}
              onSignIn={onSignIn}
            />
          );
        })}

        {isTyping && (
          <div
            className={`${typingContinuesGroup ? "mt-1.5" : "mt-8"} flex items-start`}
          >
            <div
              className={`relative flex items-center gap-1.5 bg-[#F1F3F5]/85 px-4 py-3.5 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-md ${
                typingContinuesGroup
                  ? "rounded-[22px] rounded-tl-[8px]"
                  : "rounded-[22px] rounded-tl-[6px]"
              }`}
            >
              {!typingContinuesGroup && (
                <>
                  <div className="pointer-events-none absolute -top-5 -left-5 h-10 w-10 select-none overflow-visible">
                    <img
                      src={typingAvatar}
                      alt={typingLabel}
                      className="h-10 w-10 object-contain"
                    />
                  </div>
                  <span className="absolute -top-5 left-[26px] text-[12px] font-medium whitespace-nowrap text-[#8E95A2]">
                    {typingLabel}
                  </span>
                </>
              )}
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E95A2] [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E95A2] [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E95A2]" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
