import crypto from "node:crypto";
import { WebClient } from "@slack/web-api";

let slackClient: WebClient | null = null;

function getSlackClient(): WebClient {
  if (slackClient) return slackClient;
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    throw new Error("Missing SLACK_BOT_TOKEN");
  }
  slackClient = new WebClient(token);
  return slackClient;
}

export interface VerifySlackSignatureInput {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  signingSecret?: string;
  nowSeconds?: number;
}

/**
 * Verifies Slack Events API request signatures (v0=hmac-sha256) and rejects
 * requests older than 5 minutes to prevent replay attacks.
 */
export function verifySlackSignature({
  rawBody,
  timestamp,
  signature,
  signingSecret = process.env.SLACK_SIGNING_SECRET,
  nowSeconds = Math.floor(Date.now() / 1000),
}: VerifySlackSignatureInput): boolean {
  if (!signingSecret || !timestamp || !signature) {
    return false;
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowSeconds - tsNum) > 60 * 5) {
    return false;
  }

  const baseString = `v0:${timestamp}:${rawBody}`;
  const hmac = crypto
    .createHmac("sha256", signingSecret)
    .update(baseString, "utf8")
    .digest("hex");
  const expected = `v0=${hmac}`;

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signature, "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export interface SpawnThreadInput {
  sessionId: string;
  intent: string;
  summary: string;
  visitorEmail?: string | null;
  transcript: Array<{ sender: string; content: string }>;
}

/**
 * Spawns a new Slack thread in #site-visitors when a visitor is escalated
 * to the Executive Assistant stage. Returns the Slack message `ts`.
 */
export async function spawnVisitorThread({
  sessionId,
  intent,
  summary,
  visitorEmail,
  transcript,
}: SpawnThreadInput): Promise<string | null> {
  const channel = process.env.SLACK_CHANNEL_ID;
  if (!channel || !process.env.SLACK_BOT_TOKEN) {
    console.warn("[slack] SLACK_CHANNEL_ID or SLACK_BOT_TOKEN not configured.");
    return null;
  }

  const client = getSlackClient();
  const formattedTranscript = transcript
    .slice(-10)
    .map((m) => `*${m.sender}:* ${m.content}`)
    .join("\n");

  const headerLines = [
    `:sparkles: *New Escalated Visitor*`,
    `*Intent:* ${intent}`,
    `*Summary:* ${summary}`,
    `*Visitor:* ${visitorEmail ?? "Anonymous (Auth card sent)"}`,
    `*Session:* \`${sessionId}\``,
  ];

  const parentRes = await client.chat.postMessage({
    channel,
    text: headerLines.join("\n"),
    unfurl_links: false,
  });

  const threadTs = parentRes.ts ?? null;

  if (threadTs && formattedTranscript) {
    await client.chat.postMessage({
      channel,
      thread_ts: threadTs,
      text: `*Transcript so far:*\n${formattedTranscript}\n\n_Reply in this thread to take over live. Type \`/handback\` to return control to the Assistant._`,
      unfurl_links: false,
    });
  }

  return threadTs;
}

/**
 * Posts a follow-up message into an existing Slack thread.
 */
export async function postToSlackThread(
  threadTs: string,
  text: string
): Promise<void> {
  const channel = process.env.SLACK_CHANNEL_ID;
  if (!channel || !process.env.SLACK_BOT_TOKEN || !threadTs) {
    return;
  }

  const client = getSlackClient();
  await client.chat.postMessage({
    channel,
    thread_ts: threadTs,
    text,
    unfurl_links: false,
  });
}

/**
 * Mentions Luke directly in the active Slack thread for high-priority opportunities.
 */
export async function pingLukeInThread(
  threadTs: string,
  reason: string,
  brief: string
): Promise<void> {
  const lukeId = process.env.LUKE_SLACK_USER_ID;
  const mention = lukeId ? `<@${lukeId}>` : "@Luke";
  const text = `:rotating_light: ${mention} *Urgent Escalation*\n*Reason:* ${reason}\n*Brief:* ${brief}`;
  await postToSlackThread(threadTs, text);
}
