import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import type { LanguageModelV1 } from "ai";

/**
 * Returns the fast, low-cost Stage 1 Front Desk model.
 * Prefers `gemini-2.5-flash-lite`, falling back to `claude-haiku-4-5` if only Anthropic is configured.
 */
export function getFrontDeskModel(): LanguageModelV1 {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return google("gemini-2.5-flash-lite");
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return anthropic("claude-haiku-4-5");
  }
  return google("gemini-2.5-flash-lite");
}

/**
 * Returns the high-reasoning Stage 2 Executive Assistant model.
 * Prefers `claude-sonnet-4-5`, falling back to `gemini-2.5-pro` if only Google is configured.
 */
export function getExecAssistantModel(): LanguageModelV1 {
  if (process.env.ANTHROPIC_API_KEY) {
    return anthropic("claude-sonnet-4-5");
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return google("gemini-2.5-pro");
  }
  return anthropic("claude-sonnet-4-5");
}
