import { generateText, tool, type CoreMessage, type LanguageModelV1 } from "ai";
import { z } from "zod";
import { pingLukeInThread } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAboutLukeContent } from "./knowledge";
import { getExecAssistantModel } from "./models";

export interface ExecAssistantToolDeps {
  lookupVisitorHistory: (email: string) => Promise<unknown>;
  pingLukeUrgent: (reason: string, brief: string) => Promise<void>;
}

export interface ExecAssistantInput {
  sessionId: string;
  messages: CoreMessage[];
  visitorEmail?: string | null;
  intentTag?: string | null;
  summary?: string | null;
  slackThreadTs?: string | null;
  aboutLuke?: string;
  model?: LanguageModelV1;
  generateFn?: typeof generateText;
  toolDeps?: Partial<ExecAssistantToolDeps>;
}

export interface ExecAssistantResult {
  reply: string;
  pingedLuke: boolean;
}

export function buildExecAssistantSystemPrompt(params: {
  aboutLuke: string;
  visitorEmail?: string | null;
  intentTag?: string | null;
  summary?: string | null;
}): string {
  return `You are Luke Willis's Chief of Staff / Executive Assistant on lukewillis.com.
Persona: Sharp, witty, warm, zero corporate jargon, and fiercely protective of Luke's calendar and focus.

CONTEXT:
- Escalated Intent: ${params.intentTag ?? "general_high_intent"}
- Front Desk Summary: ${params.summary ?? "Visitor escalated for direct assistant handling."}
- Verified Visitor Email: ${params.visitorEmail ?? "Not yet signed in"}

CAPABILITIES & BEHAVIOR:
- Help qualify the opportunity clearly (scope, timeline, budget/context if consulting; role/team if recruiting; topic/audience if speaking).
- If a verified visitor email is present and you need prior context, you may call \`lookup_visitor_history\`.
- If the visitor presents an urgent, clearly high-value, time-sensitive opportunity with concrete details, call \`ping_luke_urgent\` to notify Luke directly in Slack.
- Keep responses crisp, human, and conversational (no stiff corporate templates).

KNOWLEDGE BASE:
${params.aboutLuke}`;
}

async function defaultLookupVisitorHistory(email: string) {
  const supabase = createAdminClient();
  const { data: sessions, error } = await supabase
    .from("sessions")
    .select("id, intent_tag, summary, stage, created_at")
    .ilike("visitor_email", email)
    .order("created_at", { ascending: false })
    .limit(5);

  if (error || !sessions || sessions.length === 0) {
    return { found: false, sessions: [] };
  }

  const sessionIds = sessions.map((s) => s.id);
  const { data: recentMessages } = await supabase
    .from("messages")
    .select("session_id, sender_type, content, created_at")
    .in("session_id", sessionIds)
    .order("created_at", { ascending: false })
    .limit(20);

  return {
    found: true,
    sessions,
    recentMessages: recentMessages ?? [],
  };
}

/**
 * Stage 2: Executive Assistant Agent.
 * Equipped with `lookup_visitor_history` and `ping_luke_urgent`.
 */
export async function runExecAssistantAgent({
  messages,
  visitorEmail = null,
  intentTag = null,
  summary = null,
  slackThreadTs = null,
  aboutLuke = getAboutLukeContent(),
  model = getExecAssistantModel(),
  generateFn = generateText,
  toolDeps,
}: ExecAssistantInput): Promise<ExecAssistantResult> {
  let pingedLuke = false;

  const lookupHistoryFn =
    toolDeps?.lookupVisitorHistory ?? defaultLookupVisitorHistory;

  const pingLukeFn =
    toolDeps?.pingLukeUrgent ??
    (async (reason: string, brief: string) => {
      if (slackThreadTs) {
        await pingLukeInThread(slackThreadTs, reason, brief);
      }
    });

  const result = await generateFn({
    model,
    system: buildExecAssistantSystemPrompt({
      aboutLuke,
      visitorEmail,
      intentTag,
      summary,
    }),
    messages,
    tools: {
      lookup_visitor_history: tool({
        description:
          "Read-only lookup of prior sessions and messages for a returning authenticated visitor by email.",
        parameters: z.object({
          email: z.string().email().describe("The visitor's email address."),
        }),
        execute: async ({ email }) => lookupHistoryFn(email),
      }),
      ping_luke_urgent: tool({
        description:
          "Send an urgent Slack mention to Luke in the active visitor thread for high-priority qualified opportunities.",
        parameters: z.object({
          reason: z.string().describe("Short reason for paging Luke urgently."),
          brief: z
            .string()
            .describe("Concise actionable brief with key details."),
        }),
        execute: async ({ reason, brief }) => {
          pingedLuke = true;
          await pingLukeFn(reason, brief);
          return { notified: true };
        },
      }),
    },
    maxSteps: 3,
  });

  return {
    reply:
      result.text?.trim() ||
      "Got it — I've logged the details for Luke. Anything else you'd like to add on scope or timing?",
    pingedLuke,
  };
}
