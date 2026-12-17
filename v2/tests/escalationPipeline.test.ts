import { describe, expect, it, vi } from "vitest";
import { runFrontDeskAgent } from "@/lib/agents/frontDesk";
import { runAgentTurn } from "@/lib/agents/pipeline";
import type { ChatMessage, ChatSession } from "@/types/chat";

function makeSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    visitor_id: null,
    visitor_email: null,
    stage: "FRONT_DESK",
    mode: "BOT",
    intent_tag: null,
    summary: null,
    slack_thread_ts: null,
    last_visitor_seen_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function makeMessage(
  sender_type: ChatMessage["sender_type"],
  content: string
): ChatMessage {
  return {
    id: crypto.randomUUID(),
    session_id: "11111111-1111-4111-8111-111111111111",
    sender_type,
    content,
    ui_payload: null,
    channel: "WEB",
    created_at: new Date().toISOString(),
  };
}

describe("Front Desk -> Executive Assistant Escalation", () => {
  it("keeps visitor at FRONT_DESK when no escalation tool is called", async () => {
    const session = makeSession();
    const spawnThread = vi.fn();
    const runExecAssistant = vi.fn();
    const persistEscalation = vi.fn();

    const result = await runAgentTurn({
      session,
      history: [makeMessage("VISITOR", "Hey, what is Luke working on?")],
      latestVisitorContent: "Hey, what is Luke working on?",
      deps: {
        runFrontDesk: async () => ({
          escalated: false,
          reply: "Luke is currently focused on applied AI systems and advisory.",
        }),
        runExecAssistant,
        spawnThread,
        persistEscalation,
        insertMessage: async ({ senderType, content, uiPayload }) => ({
          id: "msg-1",
          session_id: session.id,
          sender_type: senderType,
          content,
          ui_payload: uiPayload,
          channel: "WEB",
          created_at: new Date().toISOString(),
        }),
      },
    });

    expect(result.sessionStage).toBe("FRONT_DESK");
    expect(result.escalatedNow).toBe(false);
    expect(result.slackThreadTs).toBeNull();
    expect(result.savedMessage.sender_type).toBe("FRONT_DESK");
    expect(result.savedMessage.ui_payload).toBeNull();
    expect(persistEscalation).not.toHaveBeenCalled();
    expect(spawnThread).not.toHaveBeenCalled();
    expect(runExecAssistant).not.toHaveBeenCalled();
  });

  it("escalates to EXEC_ASSISTANT, invokes Stage 2 in same turn, spawns Slack thread, and attaches google_auth card", async () => {
    const session = makeSession({ visitor_email: null });
    const persistEscalation = vi.fn(async () => {});
    const persistSlackThread = vi.fn(async () => {});
    const spawnThread = vi.fn(async () => "1700000000.123456");
    const postToThread = vi.fn(async () => {});

    const result = await runAgentTurn({
      session,
      history: [
        makeMessage(
          "VISITOR",
          "We are raising a Series A and want Luke to advise on our AI agent architecture."
        ),
      ],
      latestVisitorContent:
        "We are raising a Series A and want Luke to advise on our AI agent architecture.",
      deps: {
        runFrontDesk: async () => ({
          escalated: true,
          intent: "advisory",
          summary: "Series A founder seeking AI agent architecture advisory.",
        }),
        runExecAssistant: async () => ({
          reply:
            "That sounds right up Luke's alley. What's your timeline and current stack?",
          pingedLuke: false,
        }),
        persistEscalation,
        persistSlackThread,
        spawnThread,
        postToThread,
        insertMessage: async ({ senderType, content, uiPayload }) => ({
          id: "msg-2",
          session_id: session.id,
          sender_type: senderType,
          content,
          ui_payload: uiPayload,
          channel: "WEB",
          created_at: new Date().toISOString(),
        }),
      },
    });

    expect(result.sessionStage).toBe("EXEC_ASSISTANT");
    expect(result.escalatedNow).toBe(true);
    expect(result.slackThreadTs).toBe("1700000000.123456");
    expect(persistEscalation).toHaveBeenCalledWith(
      session.id,
      "advisory",
      "Series A founder seeking AI agent architecture advisory."
    );
    expect(spawnThread).toHaveBeenCalledTimes(1);
    expect(persistSlackThread).toHaveBeenCalledWith(
      session.id,
      "1700000000.123456"
    );
    expect(result.savedMessage.sender_type).toBe("ASSISTANT");
    expect(result.savedMessage.ui_payload).toEqual({
      ui_card: "google_auth",
      reason:
        "Sign in with Google to save this thread and get email replies if you close this tab.",
    });
    expect(postToThread).toHaveBeenCalledWith(
      "1700000000.123456",
      "*Assistant:* That sounds right up Luke's alley. What's your timeline and current stack?"
    );
  });

  it("omits google_auth card on escalation if visitor already has a linked email", async () => {
    const session = makeSession({ visitor_email: "founder@example.com" });

    const result = await runAgentTurn({
      session,
      history: [makeMessage("VISITOR", "Interested in consulting with Luke.")],
      latestVisitorContent: "Interested in consulting with Luke.",
      deps: {
        runFrontDesk: async () => ({
          escalated: true,
          intent: "consulting",
          summary: "Returning authenticated visitor asking about consulting.",
        }),
        runExecAssistant: async () => ({
          reply: "Welcome back—tell me a bit about the project scope.",
          pingedLuke: false,
        }),
        persistEscalation: async () => {},
        persistSlackThread: async () => {},
        spawnThread: async () => "1700000001.000001",
        postToThread: async () => {},
        insertMessage: async ({ senderType, content, uiPayload }) => ({
          id: "msg-3",
          session_id: session.id,
          sender_type: senderType,
          content,
          ui_payload: uiPayload,
          channel: "WEB",
          created_at: new Date().toISOString(),
        }),
      },
    });

    expect(result.savedMessage.ui_payload).toBeNull();
  });

  it("runFrontDeskAgent triggers escalation when escalate_to_assistant tool executes", async () => {
    const mockGenerate = vi.fn(async (opts) => {
      const toolDef = opts.tools?.escalate_to_assistant;
      if (toolDef?.execute) {
        await toolDef.execute(
          {
            intent: "speaking",
            summary: "Conference organizer inviting Luke to keynote.",
          },
          { toolCallId: "tc-1", messages: [] }
        );
      }
      return { text: "" } as never;
    });

    const res = await runFrontDeskAgent({
      messages: [{ role: "user", content: "Can Luke keynote our AI summit?" }],
      aboutLuke: "Luke is a builder.",
      generateFn: mockGenerate as never,
    });

    expect(res).toEqual({
      escalated: true,
      intent: "speaking",
      summary: "Conference organizer inviting Luke to keynote.",
    });
  });
});
