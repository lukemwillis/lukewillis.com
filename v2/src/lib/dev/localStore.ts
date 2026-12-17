import crypto from "node:crypto";
import type { ChatMessage, ChatSession, StaticHistoryItem } from "@/types/chat";

interface LocalStoreState {
  sessions: Map<string, ChatSession>;
  messages: Map<string, ChatMessage[]>;
}

const globalForDevStore = globalThis as unknown as {
  __lwDevLocalStore?: LocalStoreState;
};

function getStore(): LocalStoreState {
  if (!globalForDevStore.__lwDevLocalStore) {
    globalForDevStore.__lwDevLocalStore = {
      sessions: new Map(),
      messages: new Map(),
    };
  }
  return globalForDevStore.__lwDevLocalStore;
}

/**
 * Returns true when running in non-production without Supabase configured,
 * or when DEV_LOCAL_MODE=true in non-production.
 */
export function isDevLocalMode(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  if (process.env.DEV_LOCAL_MODE === "true") {
    return true;
  }
  return (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function devInitSession(params: {
  staticHistory?: StaticHistoryItem[];
  highIntent?: boolean;
  intentTag?: string | null;
}): { session: ChatSession; messages: ChatMessage[] } {
  const store = getStore();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  const session: ChatSession = {
    id,
    visitor_id: null,
    visitor_email: null,
    stage: "FRONT_DESK",
    mode: "BOT",
    intent_tag: params.highIntent ? (params.intentTag ?? "high_intent") : null,
    summary: null,
    slack_thread_ts: null,
    last_visitor_seen_at: now,
    created_at: now,
    updated_at: now,
  };

  const seeded: ChatMessage[] = (params.staticHistory ?? []).map((item) => ({
    id: crypto.randomUUID(),
    session_id: id,
    sender_type: item.role === "user" ? "VISITOR" : "FRONT_DESK",
    content: item.content,
    ui_payload: null,
    channel: "WEB",
    created_at: now,
  }));

  store.sessions.set(id, session);
  store.messages.set(id, seeded);

  return { session, messages: seeded };
}

export function devGetSession(sessionId: string): ChatSession | null {
  return getStore().sessions.get(sessionId) ?? null;
}

export function devGetSessionBySlackThread(
  threadTs: string
): ChatSession | null {
  for (const session of getStore().sessions.values()) {
    if (session.slack_thread_ts === threadTs) {
      return session;
    }
  }
  return null;
}

export function devGetMessages(sessionId: string): ChatMessage[] {
  return getStore().messages.get(sessionId) ?? [];
}

export function devUpdateSession(
  sessionId: string,
  patch: Partial<ChatSession>
): ChatSession | null {
  const store = getStore();
  const existing = store.sessions.get(sessionId);
  if (!existing) return null;

  const updated: ChatSession = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  store.sessions.set(sessionId, updated);
  return updated;
}

export function devInsertMessage(params: {
  sessionId: string;
  senderType: ChatMessage["sender_type"];
  content: string;
  uiPayload?: ChatMessage["ui_payload"];
  channel?: ChatMessage["channel"];
}): ChatMessage {
  const store = getStore();
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    session_id: params.sessionId,
    sender_type: params.senderType,
    content: params.content,
    ui_payload: params.uiPayload ?? null,
    channel: params.channel ?? "WEB",
    created_at: new Date().toISOString(),
  };

  const existing = store.messages.get(params.sessionId) ?? [];
  store.messages.set(params.sessionId, [...existing, msg]);
  return msg;
}

const HIGH_INTENT_PATTERN =
  /\b(consult|advis|hire|recruit|speak|keynote|partner|project|budget|timeline|work with|build|help with|luke)\b/i;

export function devRunBotTurn(params: {
  session: ChatSession;
  message: string;
  highIntent?: boolean;
}): {
  stage: ChatSession["stage"];
  escalatedNow: boolean;
  slackThreadTs: string | null;
  savedMessage: ChatMessage;
} {
  let session = params.session;
  let escalatedNow = false;

  if (session.stage === "FRONT_DESK") {
    const shouldEscalate =
      Boolean(params.highIntent) ||
      Boolean(session.intent_tag) ||
      HIGH_INTENT_PATTERN.test(params.message);

    if (!shouldEscalate) {
      const savedMessage = devInsertMessage({
        sessionId: session.id,
        senderType: "FRONT_DESK",
        content:
          "Luke is a builder and technical advisor in San Francisco focused on applied AI systems. What's your note regarding?",
      });
      return {
        stage: "FRONT_DESK",
        escalatedNow: false,
        slackThreadTs: null,
        savedMessage,
      };
    }

    escalatedNow = true;
    const threadTs = `dev-thread-${session.id.slice(0, 8)}`;
    session =
      devUpdateSession(session.id, {
        stage: "EXEC_ASSISTANT",
        intent_tag: session.intent_tag ?? "high_intent",
        summary: params.message.slice(0, 140),
        slack_thread_ts: threadTs,
      }) ?? session;

    const savedMessage = devInsertMessage({
      sessionId: session.id,
      senderType: "ASSISTANT",
      content:
        "Got it — I've opened a thread for Luke with your note. Share your timeline or any key context, and Luke can jump in directly if he's around.",
      uiPayload: !session.visitor_email
        ? {
            ui_card: "google_auth",
            type: "google_auth",
            reason:
              "Save this thread & get Luke's reply by email if you step away.",
          }
        : null,
    });

    return {
      stage: "EXEC_ASSISTANT",
      escalatedNow: true,
      slackThreadTs: threadTs,
      savedMessage,
    };
  }

  // Already in EXEC_ASSISTANT
  const savedMessage = devInsertMessage({
    sessionId: session.id,
    senderType: "ASSISTANT",
    content:
      "Noted — I've added that to Luke's thread. Anything else you want to include on scope or timing?",
  });

  return {
    stage: "EXEC_ASSISTANT",
    escalatedNow: false,
    slackThreadTs: session.slack_thread_ts,
    savedMessage,
  };
}
