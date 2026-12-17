import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  extractSessionIdFromAddress,
  parseInboundEmailPayload,
  stripQuotedReply,
} from "@/lib/email/inboundParser";
import { verifySlackSignature } from "@/lib/slack/client";

describe("Slack Signature Verification", () => {
  const secret = "test_slack_signing_secret_123";
  const body = JSON.stringify({ type: "event_callback", event: { text: "hi" } });

  function sign(timestamp: string, rawBody: string): string {
    const base = `v0:${timestamp}:${rawBody}`;
    const hmac = crypto
      .createHmac("sha256", secret)
      .update(base, "utf8")
      .digest("hex");
    return `v0=${hmac}`;
  }

  it("accepts a valid Slack signature within 5 minutes", () => {
    const now = 1700000000;
    const ts = String(now - 30);
    const sig = sign(ts, body);

    expect(
      verifySlackSignature({
        rawBody: body,
        timestamp: ts,
        signature: sig,
        signingSecret: secret,
        nowSeconds: now,
      })
    ).toBe(true);
  });

  it("rejects stale timestamps older than 5 minutes", () => {
    const now = 1700000000;
    const ts = String(now - 600);
    const sig = sign(ts, body);

    expect(
      verifySlackSignature({
        rawBody: body,
        timestamp: ts,
        signature: sig,
        signingSecret: secret,
        nowSeconds: now,
      })
    ).toBe(false);
  });

  it("rejects tampered payloads or invalid signatures", () => {
    const now = 1700000000;
    const ts = String(now);
    const sig = sign(ts, body);

    expect(
      verifySlackSignature({
        rawBody: body + "tampered",
        timestamp: ts,
        signature: sig,
        signingSecret: secret,
        nowSeconds: now,
      })
    ).toBe(false);
  });
});

describe("Inbound Email Parsers", () => {
  it("extracts session_id from chat+<id>@lukewillis.com formats", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    expect(extractSessionIdFromAddress(`chat+${id}@lukewillis.com`)).toBe(id);
    expect(
      extractSessionIdFromAddress(`"Luke Willis" <CHAT+${id}@lukewillis.com>`)
    ).toBe(id);
    expect(
      extractSessionIdFromAddress([
        "other@example.com",
        `chat+${id}@lukewillis.com`,
      ])
    ).toBe(id);
    expect(extractSessionIdFromAddress("luke@lukewillis.com")).toBeNull();
  });

  it("strips Gmail/Apple Mail/Outlook quoted reply chains", () => {
    const raw = `Sounds great, Tuesday at 2pm PT works for me!

On Thu, Dec 10, 2026 at 3:00 PM Luke Willis <luke@lukewillis.com> wrote:
> Hey, happy to chat next week.
> What time works best?`;

    expect(stripQuotedReply(raw)).toBe(
      "Sounds great, Tuesday at 2pm PT works for me!"
    );
  });

  it("strips -----Original Message----- and --- footer dividers", () => {
    const raw = `Yes, let's proceed.
---
You can reply directly to this email.`;

    expect(stripQuotedReply(raw)).toBe("Yes, let's proceed.");

    const outlook = `Count me in.

-----Original Message-----
From: Luke Willis <luke@lukewillis.com>
Subject: Re: Advisory`;

    expect(stripQuotedReply(outlook)).toBe("Count me in.");
  });

  it("parses valid inbound email JSON payloads and handles HTML fallback", () => {
    const id = "99999999-8888-4777-8666-555555555555";
    const parsed = parseInboundEmailPayload({
      to: `chat+${id}@lukewillis.com`,
      from: "visitor@company.com",
      subject: "Re: Your note to Luke Willis",
      html: "<p>Here is our deck link.</p><p>---</p><p>Footer</p>",
    });

    expect(parsed).toEqual({
      sessionId: id,
      from: "visitor@company.com",
      subject: "Re: Your note to Luke Willis",
      cleanBody: "Here is our deck link.",
    });
  });

  it("returns null for payloads missing a valid chat+<id> recipient", () => {
    const parsed = parseInboundEmailPayload({
      to: "hello@lukewillis.com",
      from: "visitor@company.com",
      text: "Hello",
    });

    expect(parsed).toBeNull();
  });
});
