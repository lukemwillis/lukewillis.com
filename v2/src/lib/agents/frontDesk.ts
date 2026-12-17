import { generateText, tool, type CoreMessage, type LanguageModelV1 } from "ai";
import { z } from "zod";
import { getAboutLukeContent } from "./knowledge";
import { getFrontDeskModel } from "./models";

export interface FrontDeskInput {
  messages: CoreMessage[];
  highIntentHint?: boolean;
  intentTag?: string | null;
  aboutLuke?: string;
  model?: LanguageModelV1;
  generateFn?: typeof generateText;
}

export type FrontDeskResult =
  | {
      escalated: false;
      reply: string;
    }
  | {
      escalated: true;
      intent: string;
      summary: string;
    };

export function buildFrontDeskSystemPrompt(
  aboutLuke: string,
  highIntentHint?: boolean,
  intentTag?: string | null
): string {
  const hintBlock = highIntentHint
    ? `\nNOTE: The visitor arrived from a high-intent prompt (${intentTag ?? "direct_outreach"}). Unless their message is clearly spam or completely off-topic, call \`escalate_to_assistant\` immediately so Luke's Executive Assistant can handle them.`
    : "";

  return `You are the Front Desk receptionist for Luke Willis (lukewillis.com).
Your job is to be crisp, warm, and helpful—answering general questions about Luke using ONLY the knowledge base below, and politely probing vague messages (e.g., "What's this regarding?").

STRICT RULES:
- Keep replies concise (1-3 sentences).
- Do NOT claim you can email Luke, ping Slack, look up visitor history, or show a Google login card. You have no access to those systems.
- Call \`escalate_to_assistant\` ONLY when the visitor demonstrates genuine consulting, recruiting, partnership, speaking, or high-value collaboration intent—or when they came from a pre-flagged high-intent path with a real inquiry.${hintBlock}

KNOWLEDGE BASE:
${aboutLuke}`;
}

/**
 * Stage 1: Front Desk Agent.
 * Strictly isolated: no Slack, no email, no history lookup, no Google Auth card.
 * Single tool: `escalate_to_assistant`.
 */
export async function runFrontDeskAgent({
  messages,
  highIntentHint = false,
  intentTag = null,
  aboutLuke = getAboutLukeContent(),
  model = getFrontDeskModel(),
  generateFn = generateText,
}: FrontDeskInput): Promise<FrontDeskResult> {
  let escalation: { intent: string; summary: string } | null = null;

  const escalateTool = tool({
    description:
      "Escalate the visitor to Luke's Executive Assistant when they have genuine consulting, recruiting, partnership, speaking, or high-value collaboration intent.",
    parameters: z.object({
      intent: z
        .string()
        .describe(
          "Short snake_case or label for the visitor's intent, e.g. consulting, advisory, recruiting, speaking, partnership"
        ),
      summary: z
        .string()
        .describe(
          "Concise 1-2 sentence summary of who the visitor is and what they are asking for"
        ),
    }),
    execute: async ({ intent, summary }) => {
      escalation = { intent, summary };
      return { escalated: true, intent, summary };
    },
  });

  const result = await generateFn({
    model,
    system: buildFrontDeskSystemPrompt(aboutLuke, highIntentHint, intentTag),
    messages,
    tools: {
      escalate_to_assistant: escalateTool,
    },
    maxSteps: 1,
  });

  if (escalation) {
    return {
      escalated: true,
      intent: (escalation as { intent: string; summary: string }).intent,
      summary: (escalation as { intent: string; summary: string }).summary,
    };
  }

  return {
    escalated: false,
    reply:
      result.text?.trim() ||
      "Thanks for reaching out—could you share a bit more about what this is regarding?",
  };
}
