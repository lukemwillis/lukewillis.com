import type { CoreMessage } from "ai";
import { postToSlackThread, spawnVisitorThread } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ChatMessage, ChatSession, UIPayload } from "@/types/chat";
import { runExecAssistantAgent } from "./execAssistant";
import { runFrontDeskAgent } from "./frontDesk";

export function toCoreMessages(history: ChatMessage[]): CoreMessage[] {
  return history
    .filter((m) => m.sender_type !== "SYSTEM")
    .map((m) => ({
      role: m.sender_type === "VISITOR" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));
}

export interface PipelineDeps {
  runFrontDesk?: typeof runFrontDeskAgent;
  runExecAssistant?: typeof runExecAssistantAgent;
  spawnThread?: typeof spawnVisitorThread;
  postToThread?: typeof postToSlackThread;
  persistEscalation?: (
    sessionId: string,
    intent: string,
    summary: string
  ) => Promise<void>;
  persistSlackThread?: (sessionId: string, threadTs: string) => Promise<void>;
  insertMessage?: (params: {
    sessionId: string;
    senderType: "FRONT_DESK" | "ASSISTANT";
    content: string;
    uiPayload: UIPayload;
  }) => Promise<ChatMessage>;
}

export interface RunAgentTurnInput {
  session: ChatSession;
  history: ChatMessage[];
  latestVisitorContent: string;
  highIntentHint?: boolean;
  deps?: PipelineDeps;
}

export interface RunAgentTurnOutput {
  sessionStage: "FRONT_DESK" | "EXEC_ASSISTANT";
  escalatedNow: boolean;
  slackThreadTs: string | null;
  savedMessage: ChatMessage;
}

/**
 * Executes the 2-tier AI agent pipeline for a `BOT`-mode session:
 * - Stage 1 (`FRONT_DESK`) handles general queries or calls `escalate_to_assistant`.
 * - On escalation, updates `sessions.stage = 'EXEC_ASSISTANT'` and immediately
 *   invokes Stage 2 (`EXEC_ASSISTANT`) in the same server request.
 * - On first entry to `EXEC_ASSISTANT`, spawns the `#site-visitors` Slack thread
 *   and attaches the A2UI `google_auth` card if the visitor is not yet signed in.
 */
export async function runAgentTurn({
  session,
  history,
  latestVisitorContent,
  highIntentHint = false,
  deps = {},
}: RunAgentTurnInput): Promise<RunAgentTurnOutput> {
  const frontDeskFn = deps.runFrontDesk ?? runFrontDeskAgent;
  const execAssistantFn = deps.runExecAssistant ?? runExecAssistantAgent;
  const spawnThreadFn = deps.spawnThread ?? spawnVisitorThread;
  const postToThreadFn = deps.postToThread ?? postToSlackThread;

  const persistEscalation =
    deps.persistEscalation ??
    (async (sessionId: string, intent: string, summary: string) => {
      const supabase = createAdminClient();
      await supabase
        .from("sessions")
        .update({
          stage: "EXEC_ASSISTANT",
          intent_tag: intent,
          summary,
        })
        .eq("id", sessionId);
    });

  const persistSlackThread =
    deps.persistSlackThread ??
    (async (sessionId: string, threadTs: string) => {
      const supabase = createAdminClient();
      await supabase
        .from("sessions")
        .update({ slack_thread_ts: threadTs })
        .eq("id", sessionId);
    });

  const insertMessage =
    deps.insertMessage ??
    (async ({ sessionId, senderType, content, uiPayload }) => {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from("messages")
        .insert({
          session_id: sessionId,
          sender_type: senderType,
          content,
          ui_payload: uiPayload,
          channel: "WEB",
        })
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(
          `Failed to save ${senderType} message: ${error?.message ?? "unknown"}`
        );
      }
      return data as ChatMessage;
    });

  const coreMessages = toCoreMessages(history);
  let activeStage = session.stage;
  let intentTag = session.intent_tag;
  let summary = session.summary;
  let slackThreadTs = session.slack_thread_ts;
  let escalatedNow = false;

  // Stage 1: Front Desk
  if (activeStage === "FRONT_DESK") {
    const frontDeskResult = await frontDeskFn({
      messages: coreMessages,
      highIntentHint: highIntentHint || Boolean(session.intent_tag),
      intentTag: session.intent_tag,
    });

    if (!frontDeskResult.escalated) {
      const savedMessage = await insertMessage({
        sessionId: session.id,
        senderType: "FRONT_DESK",
        content: frontDeskResult.reply,
        uiPayload: null,
      });

      return {
        sessionStage: "FRONT_DESK",
        escalatedNow: false,
        slackThreadTs: null,
        savedMessage,
      };
    }

    // Escalated -> update session immediately and fall through to Stage 2 in same request
    escalatedNow = true;
    activeStage = "EXEC_ASSISTANT";
    intentTag = frontDeskResult.intent;
    summary = frontDeskResult.summary;
    await persistEscalation(session.id, intentTag, summary);
  }

  // Stage 2: Executive Assistant
  let isFirstExecResponse = false;

  if (!slackThreadTs) {
    isFirstExecResponse = true;
    slackThreadTs = await spawnThreadFn({
      sessionId: session.id,
      intent: intentTag ?? "high_intent",
      summary: summary ?? latestVisitorContent,
      visitorEmail: session.visitor_email,
      transcript: history.map((m) => ({
        sender: m.sender_type,
        content: m.content,
      })),
    });

    if (slackThreadTs) {
      await persistSlackThread(session.id, slackThreadTs);
    }
  } else {
    // Existing thread: mirror the latest visitor message to Slack
    await postToThreadFn(
      slackThreadTs,
      `*Visitor:* ${latestVisitorContent}`
    );
  }

  const execResult = await execAssistantFn({
    sessionId: session.id,
    messages: coreMessages,
    visitorEmail: session.visitor_email,
    intentTag,
    summary,
    slackThreadTs,
  });

  // Attach A2UI Google Auth Card on initial Executive Assistant handoff if visitor is unauthenticated
  const shouldAttachAuthCard =
    (isFirstExecResponse || escalatedNow) && !session.visitor_email;

  const uiPayload: UIPayload = shouldAttachAuthCard
    ? {
        ui_card: "google_auth",
        reason:
          "Sign in with Google to save this thread and get email replies if you close this tab.",
      }
    : null;

  const savedMessage = await insertMessage({
    sessionId: session.id,
    senderType: "ASSISTANT",
    content: execResult.reply,
    uiPayload,
  });

  if (slackThreadTs) {
    await postToThreadFn(slackThreadTs, `*Assistant:* ${execResult.reply}`);
  }

  return {
    sessionStage: "EXEC_ASSISTANT",
    escalatedNow,
    slackThreadTs,
    savedMessage,
  };
}
