import { Resend } from "resend";

let resendClient: Resend | null = null;

function getResendClient(): Resend {
  if (resendClient) return resendClient;
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("Missing RESEND_API_KEY");
  }
  resendClient = new Resend(apiKey);
  return resendClient;
}

export interface SendOfflineReplyEmailInput {
  to: string;
  sessionId: string;
  senderType: "ASSISTANT" | "LUKE";
  content: string;
  subject?: string;
}

/**
 * Sends an email notification via Resend when a visitor is offline and
 * either Luke or his Executive Assistant sends a reply.
 * Sets Reply-To to `chat+<session_id>@lukewillis.com` for seamless inbound threading.
 */
export async function sendOfflineReplyEmail({
  to,
  sessionId,
  senderType,
  content,
  subject,
}: SendOfflineReplyEmailInput): Promise<{ id?: string; skipped?: boolean }> {
  if (!process.env.RESEND_API_KEY) {
    console.warn("[email] RESEND_API_KEY not configured; skipping email send.");
    return { skipped: true };
  }

  const from =
    senderType === "LUKE"
      ? "Luke Willis <luke@lukewillis.com>"
      : "Luke's Assistant <assistant@lukewillis.com>";

  const replyTo = `chat+${sessionId}@lukewillis.com`;
  const emailSubject =
    subject ??
    (senderType === "LUKE"
      ? "Re: Your note to Luke Willis"
      : "Re: Following up from lukewillis.com");

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lukewillis.com";

  const textBody = `${content}\n\n---\nYou can reply directly to this email or continue the live conversation at ${siteUrl}`;

  const client = getResendClient();
  const result = await client.emails.send({
    from,
    to,
    replyTo,
    subject: emailSubject,
    text: textBody,
  });

  if (result.error) {
    throw new Error(`Resend error: ${result.error.message}`);
  }

  return { id: result.data?.id };
}
