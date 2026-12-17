import { z } from "zod";

const AddressFieldSchema = z.union([z.string(), z.array(z.string())]);

export const InboundEmailPayloadSchema = z.object({
  to: AddressFieldSchema,
  from: z.string().min(1),
  subject: z.string().optional().default(""),
  text: z.string().optional(),
  html: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
});

export type InboundEmailPayload = z.infer<typeof InboundEmailPayloadSchema>;

/**
 * Extracts `<session_id>` from a recipient address like:
 * - `chat+123e4567-e89b-12d3-a456-426614174000@lukewillis.com`
 * - `"Luke Chat" <chat+123e4567-e89b-12d3-a456-426614174000@lukewillis.com>`
 */
export function extractSessionIdFromAddress(
  toField: string | string[]
): string | null {
  const candidates = Array.isArray(toField) ? toField : [toField];
  const regex = /chat\+([a-zA-Z0-9-]+)@lukewillis\.com/i;

  for (const candidate of candidates) {
    const match = candidate.match(regex);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Strips common quoted email reply chains (`On ... wrote:`, `-----Original Message-----`,
 * `From: ...`, and `>` quoted lines) so only the visitor's fresh message is kept.
 */
export function stripQuotedReply(rawText: string): string {
  if (!rawText) return "";

  const normalized = rawText.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Standard Gmail / Apple Mail quote header
    if (/^On .+ wrote:\s*$/i.test(trimmed)) {
      break;
    }

    // Outlook / standard divider
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(trimmed)) {
      break;
    }

    // Forwarded/reply header block
    if (/^From:\s+.+@.+$/i.test(trimmed)) {
      break;
    }

    // Our own footer separator
    if (trimmed === "---") {
      break;
    }

    // Skip inline quoted lines
    if (trimmed.startsWith(">")) {
      continue;
    }

    kept.push(line);
  }

  return kept.join("\n").trim();
}

/**
 * Fallback HTML-to-text converter when inbound email only provides `html`.
 */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export interface ParsedInboundEmail {
  sessionId: string;
  from: string;
  subject: string;
  cleanBody: string;
}

/**
 * Validates and parses an inbound email webhook JSON payload.
 */
export function parseInboundEmailPayload(
  payload: unknown
): ParsedInboundEmail | null {
  const parsed = InboundEmailPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return null;
  }

  const sessionId = extractSessionIdFromAddress(parsed.data.to);
  if (!sessionId) {
    return null;
  }

  const rawBody =
    parsed.data.text && parsed.data.text.trim().length > 0
      ? parsed.data.text
      : parsed.data.html
        ? htmlToPlainText(parsed.data.html)
        : "";

  const cleanBody = stripQuotedReply(rawBody);
  if (!cleanBody) {
    return null;
  }

  return {
    sessionId,
    from: parsed.data.from,
    subject: parsed.data.subject,
    cleanBody,
  };
}
