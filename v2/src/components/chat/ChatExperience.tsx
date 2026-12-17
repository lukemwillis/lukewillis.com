"use client";

import { ChatComposer } from "./ChatComposer";
import { ChatShell } from "./ChatShell";
import { MessageList } from "./MessageList";
import { ProfileCard } from "./ProfileCard";
import { QuickReplyChips } from "./QuickReplyChips";
import { useChatController } from "./useChatController";
import { WelcomeBanner } from "./WelcomeBanner";

export function ChatExperience() {
  const chat = useChatController();

  return (
    <ChatShell
      profileSlot={<ProfileCard />}
      autoScrollKey={`${chat.messages.length}-${chat.isTyping ? 1 : 0}-${chat.chips.length}`}
      bannerSlot={
        chat.welcomeBanner ? (
          <WelcomeBanner
            message={chat.welcomeBanner}
            onDismiss={chat.dismissWelcomeBanner}
            onStartNew={chat.startNewConversation}
          />
        ) : null
      }
      messagesSlot={
        <MessageList
          messages={chat.messages}
          stage={chat.stage}
          isTyping={chat.isTyping}
          isAuthenticated={Boolean(chat.profile)}
          onSignIn={chat.signInWithGoogle}
        />
      }
      chipsSlot={
        chat.chips.length > 0 ? (
          <QuickReplyChips
            chips={chat.chips}
            disabled={chat.isTyping}
            onSelect={chat.selectStaticChip}
          />
        ) : null
      }
      errorSlot={
        chat.error ? (
          <div className="mb-2 rounded-xl border border-red-500/30 bg-red-950/70 px-3.5 py-2 text-xs text-red-200 shadow-[0_10px_28px_rgba(0,0,0,0.65)] backdrop-blur-md">
            {chat.error}
          </div>
        ) : null
      }
      composerSlot={
        <ChatComposer
          placeholder="Type a message..."
          disabled={chat.isTyping}
          onSend={chat.sendMessage}
        />
      }
      footerSlot={
        <footer className="relative z-10 mx-auto w-full max-w-[600px] border-t border-white/[0.06] px-5 py-10 text-xs text-[#6E7684] sm:px-6">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-[#8E95A2]">
              &copy; {new Date().getFullYear()} Luke Willis
            </p>
            <div className="flex items-center gap-4">
              <span>Seattle, WA</span>
              <a
                href="mailto:luke@lukewillis.com"
                className="transition hover:text-[#F3F4F6]"
              >
                luke@lukewillis.com
              </a>
            </div>
          </div>
        </footer>
      }
    />
  );
}
