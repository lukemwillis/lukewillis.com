"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  INITIAL_NODE_ID,
  STATIC_TREE,
  type StaticChip,
} from "@/data/staticTree";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type {
  ChatMessage,
  ChatSession,
  SessionMode,
  SessionStage,
  StaticHistoryItem,
  VisitorProfile,
} from "@/types/chat";

const PENDING_LINK_KEY = "lw_pending_link_session_id";

function makeLocalMessage(
  senderType: ChatMessage["sender_type"],
  content: string
): ChatMessage {
  return {
    id: `local-${crypto.randomUUID()}`,
    session_id: "local-static",
    sender_type: senderType,
    content,
    ui_payload: null,
    channel: "WEB",
    created_at: new Date().toISOString(),
  };
}

export interface ChatController {
  messages: ChatMessage[];
  session: ChatSession | null;
  profile: VisitorProfile | null;
  stage: SessionStage;
  mode: SessionMode;
  isTyping: boolean;
  isBootstrapping: boolean;
  welcomeBanner: string | null;
  chips: StaticChip[];
  isHighIntentPrompt: boolean;
  error: string | null;
  selectStaticChip: (chip: StaticChip) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  dismissWelcomeBanner: () => void;
  startNewConversation: () => void;
}

export function useChatController(): ChatController {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    makeLocalMessage("FRONT_DESK", STATIC_TREE[INITIAL_NODE_ID].message),
  ]);
  const [session, setSession] = useState<ChatSession | null>(null);
  const [profile, setProfile] = useState<VisitorProfile | null>(null);
  const [currentNodeId, setCurrentNodeId] = useState<string>(INITIAL_NODE_ID);
  const [isTyping, setIsTyping] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [welcomeBanner, setWelcomeBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLocalMode, setIsLocalMode] = useState(false);

  const staticHistoryRef = useRef<StaticHistoryItem[]>([
    { role: "assistant", content: STATIC_TREE[INITIAL_NODE_ID].message },
  ]);

  const currentNode = STATIC_TREE[currentNodeId] ?? STATIC_TREE[INITIAL_NODE_ID];

  const appendUniqueMessage = useCallback((incoming: ChatMessage) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === incoming.id)) {
        return prev;
      }
      return [...prev, incoming];
    });
  }, []);

  // Bootstrap returning authenticated visitors & link pending OAuth sessions
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const pendingSessionId =
          typeof window !== "undefined"
            ? window.sessionStorage.getItem(PENDING_LINK_KEY)
            : null;

        const res = await fetch("/api/session/bootstrap", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();

        if (!cancelled && data.localMode) {
          setIsLocalMode(true);
        }

        if (cancelled || !data.authenticated) return;

        setProfile(data.profile ?? null);

        // If the user just signed in mid-conversation via GoogleAuthCard, link that session
        if (pendingSessionId) {
          window.sessionStorage.removeItem(PENDING_LINK_KEY);
          const linkRes = await fetch("/api/session/link-auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: pendingSessionId }),
          });
          if (linkRes.ok) {
            const linked = await linkRes.json();
            if (!cancelled && linked.session) {
              setSession(linked.session);
            }
          }
        }

        if (data.session && Array.isArray(data.messages) && data.messages.length > 0) {
          if (!pendingSessionId || data.session.id === pendingSessionId) {
            setSession(data.session);
            setMessages(data.messages);
            if (!pendingSessionId && data.welcomeBanner) {
              setWelcomeBanner(data.welcomeBanner);
            }
          }
        }
      } catch {
        // Non-fatal: continue in Stage 0 static mode
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Supabase Realtime subscription OR dev-local polling
  useEffect(() => {
    if (!session?.id) return;

    if (isLocalMode) {
      const sessionId = session.id;
      const interval = setInterval(async () => {
        try {
          const res = await fetch(
            `/api/session/messages?sessionId=${encodeURIComponent(sessionId)}`,
            { cache: "no-store" }
          );
          if (!res.ok) return;
          const data = await res.json();
          if (data.session) {
            setSession(data.session as ChatSession);
          }
          if (Array.isArray(data.messages)) {
            for (const msg of data.messages as ChatMessage[]) {
              appendUniqueMessage(msg);
            }
          }
        } catch {
          // Ignore transient dev polling errors
        }
      }, 2000);

      return () => clearInterval(interval);
    }

    let supabase: ReturnType<typeof createBrowserSupabaseClient>;
    try {
      supabase = createBrowserSupabaseClient();
    } catch {
      return;
    }

    const sessionId = session.id;

    const dbChannel = supabase
      .channel(`session-db:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: { new: ChatMessage }) => {
          appendUniqueMessage(payload.new);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload: { new: ChatSession }) => {
          setSession(payload.new);
        }
      )
      .subscribe();

    const presenceChannel = supabase.channel(`presence:${sessionId}`, {
      config: { presence: { key: `visitor-${sessionId}` } },
    });

    presenceChannel.subscribe(async (status: string) => {
      if (status === "SUBSCRIBED") {
        await presenceChannel.track({
          role: "visitor",
          online_at: new Date().toISOString(),
        });
      }
    });

    return () => {
      void supabase.removeChannel(dbChannel);
      void supabase.removeChannel(presenceChannel);
    };
  }, [session?.id, isLocalMode, appendUniqueMessage]);

  const selectStaticChip = useCallback(
    async (chip: StaticChip) => {
      if (session || isTyping) return;
      const nextNode = STATIC_TREE[chip.nextNodeId];
      if (!nextNode) return;

      const userMsg = makeLocalMessage("VISITOR", chip.label);
      setMessages((prev) => [...prev, userMsg]);
      staticHistoryRef.current.push({ role: "user", content: chip.label });

      if (nextNode.typingDelayMs > 0) {
        setIsTyping(true);
        await new Promise((r) => setTimeout(r, nextNode.typingDelayMs));
        setIsTyping(false);
      }

      const botMsg = makeLocalMessage("FRONT_DESK", nextNode.message);
      setMessages((prev) => [...prev, botMsg]);
      staticHistoryRef.current.push({
        role: "assistant",
        content: nextNode.message,
      });
      setCurrentNodeId(nextNode.id);
    },
    [session, isTyping]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isTyping) return;

      setError(null);
      setWelcomeBanner(null);

      let activeSession = session;
      const isHighIntent = Boolean(currentNode.isHighIntentPrompt);

      // Optimistic local bubble while initializing/sending
      const tempId = `optimistic-${crypto.randomUUID()}`;
      if (!activeSession) {
        setMessages((prev) => [
          ...prev,
          {
            id: tempId,
            session_id: "pending",
            sender_type: "VISITOR",
            content: text,
            ui_payload: null,
            channel: "WEB",
            created_at: new Date().toISOString(),
          },
        ]);
      }

      setIsTyping(true);

      try {
        // Ignition trigger: initialize backend session on first free-text submission
        if (!activeSession) {
          const initRes = await fetch("/api/session/init", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              staticHistory: staticHistoryRef.current,
              highIntent: isHighIntent,
              intentTag: currentNode.intentTag ?? null,
            }),
          });

          if (!initRes.ok) {
            throw new Error("Failed to initialize chat session.");
          }

          const initData = await initRes.json();
          if (initData.localMode) {
            setIsLocalMode(true);
            console.info(
              `[dev-local] Session initialized: ${initData.session?.id}`
            );
          }
          activeSession = initData.session as ChatSession;
          setSession(activeSession);

          const seeded = (initData.messages ?? []) as ChatMessage[];
          setMessages([
            ...seeded,
            {
              id: tempId,
              session_id: activeSession.id,
              sender_type: "VISITOR",
              content: text,
              ui_payload: null,
              channel: "WEB",
              created_at: new Date().toISOString(),
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: tempId,
              session_id: activeSession!.id,
              sender_type: "VISITOR",
              content: text,
              ui_payload: null,
              channel: "WEB",
              created_at: new Date().toISOString(),
            },
          ]);
        }

        const chatRes = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: activeSession.id,
            message: text,
            highIntent: isHighIntent,
          }),
        });

        if (!chatRes.ok) {
          throw new Error("Failed to send message.");
        }

        const chatData = await chatRes.json();
        if (chatData.localMode && chatData.slackThreadTs) {
          console.info(
            `[dev-local] Slack thread_ts: ${chatData.slackThreadTs}`
          );
        }

        // Replace optimistic visitor message with persisted DB record
        if (chatData.visitorMessage) {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? chatData.visitorMessage : m))
          );
        }

        setSession((prev) =>
          prev
            ? {
                ...prev,
                stage: chatData.stage ?? prev.stage,
                mode: chatData.mode ?? prev.mode,
                slack_thread_ts:
                  chatData.slackThreadTs ?? prev.slack_thread_ts,
              }
            : prev
        );

        if (chatData.message) {
          appendUniqueMessage(chatData.message as ChatMessage);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Something went wrong. Try again."
        );
      } finally {
        setIsTyping(false);
      }
    },
    [session, isTyping, currentNode, appendUniqueMessage]
  );

  const signInWithGoogle = useCallback(async () => {
    if (isLocalMode && session?.id) {
      try {
        const res = await fetch("/api/session/link-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: session.id }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.profile) setProfile(data.profile as VisitorProfile);
          if (data.session) setSession(data.session as ChatSession);
        }
      } catch {
        setError("Failed to link dev-local Google account.");
      }
      return;
    }

    try {
      const supabase = createBrowserSupabaseClient();
      if (session?.id && typeof window !== "undefined") {
        window.sessionStorage.setItem(PENDING_LINK_KEY, session.id);
      }
      const redirectTo = `${window.location.origin}/auth/callback`;
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to start Google sign-in right now."
      );
    }
  }, [session?.id, isLocalMode]);

  const dismissWelcomeBanner = useCallback(() => {
    setWelcomeBanner(null);
  }, []);

  const startNewConversation = useCallback(() => {
    setSession(null);
    setWelcomeBanner(null);
    setError(null);
    setCurrentNodeId(INITIAL_NODE_ID);
    const greeting = STATIC_TREE[INITIAL_NODE_ID].message;
    staticHistoryRef.current = [{ role: "assistant", content: greeting }];
    setMessages([makeLocalMessage("FRONT_DESK", greeting)]);
  }, []);

  const chips = useMemo(() => {
    if (session) return [];
    return currentNode.chips;
  }, [session, currentNode]);

  return {
    messages,
    session,
    profile,
    stage: session?.stage ?? "FRONT_DESK",
    mode: session?.mode ?? "BOT",
    isTyping,
    isBootstrapping,
    welcomeBanner,
    chips,
    isHighIntentPrompt: Boolean(currentNode.isHighIntentPrompt && !session),
    error,
    selectStaticChip,
    sendMessage,
    signInWithGoogle,
    dismissWelcomeBanner,
    startNewConversation,
  };
}
