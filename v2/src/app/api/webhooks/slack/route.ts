import { after, NextResponse } from "next/server";
import {
  devGetSessionBySlackThread,
  devInsertMessage,
  devUpdateSession,
  isDevLocalMode,
} from "@/lib/dev/localStore";
import { sendOfflineReplyEmail } from "@/lib/email/resend";
import { isVisitorOnline } from "@/lib/presence/checkOnline";
import { postToSlackThread, verifySlackSignature } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ChatSession } from "@/types/chat";

interface SlackEventPayload {
  type?: string;
  challenge?: string;
  event?: {
    type?: string;
    user?: string;
    text?: string;
    thread_ts?: string;
    ts?: string;
    bot_id?: string;
    subtype?: string;
  };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-slack-request-timestamp");
  const signature = request.headers.get("x-slack-signature");

  const devMode = isDevLocalMode();
  const skipSigInDev = devMode && !process.env.SLACK_SIGNING_SECRET;

  if (
    !skipSigInDev &&
    !verifySlackSignature({
      rawBody,
      timestamp,
      signature,
    })
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: SlackEventPayload;
  try {
    payload = JSON.parse(rawBody) as SlackEventPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Slack URL verification challenge
  if (payload.type === "url_verification" && payload.challenge) {
    return NextResponse.json({ challenge: payload.challenge });
  }

  const event = payload.event;

  // Ignore non-message events, bot messages, or messages outside a thread
  if (
    !event ||
    event.type !== "message" ||
    event.bot_id ||
    event.subtype === "bot_message" ||
    !event.thread_ts ||
    !event.text
  ) {
    return NextResponse.json({ ok: true });
  }

  const threadTs = event.thread_ts;
  const text = event.text.trim();

  if (devMode) {
    const devSession = devGetSessionBySlackThread(threadTs);
    if (!devSession) {
      return NextResponse.json({ ok: true, localMode: true, matched: false });
    }

    if (text === "/handback") {
      devUpdateSession(devSession.id, { mode: "BOT" });
      devInsertMessage({
        sessionId: devSession.id,
        senderType: "SYSTEM",
        content: "Luke handed the conversation back to the Assistant.",
        channel: "SLACK",
      });
      return NextResponse.json({
        ok: true,
        localMode: true,
        mode: "BOT",
        sessionId: devSession.id,
      });
    }

    devUpdateSession(devSession.id, { mode: "HUMAN" });
    devInsertMessage({
      sessionId: devSession.id,
      senderType: "LUKE",
      content: text,
      channel: "SLACK",
    });
    return NextResponse.json({
      ok: true,
      localMode: true,
      mode: "HUMAN",
      sessionId: devSession.id,
    });
  }

  // Immediately acknowledge Slack within 3s and process DB + email delivery via `after()`
  after(async () => {
    try {
      const admin = createAdminClient();
      const { data: sessionData } = await admin
        .from("sessions")
        .select("*")
        .eq("slack_thread_ts", threadTs)
        .single();

      if (!sessionData) {
        return;
      }

      const session = sessionData as ChatSession;

      // Handle /handback command
      if (text === "/handback") {
        await admin
          .from("sessions")
          .update({ mode: "BOT" })
          .eq("id", session.id);

        await admin.from("messages").insert({
          session_id: session.id,
          sender_type: "SYSTEM",
          content: "Luke handed the conversation back to the Assistant.",
          channel: "SLACK",
        });

        await postToSlackThread(
          threadTs,
          ":robot_face: Handed back to the Executive Assistant (`mode = BOT`)."
        );
        return;
      }

      // Live human takeover by Luke
      if (session.mode !== "HUMAN") {
        await admin
          .from("sessions")
          .update({ mode: "HUMAN" })
          .eq("id", session.id);
      }

      await admin.from("messages").insert({
        session_id: session.id,
        sender_type: "LUKE",
        content: text,
        channel: "SLACK",
      });

      // Presence-aware delivery: email visitor if offline and email is linked
      if (session.visitor_email) {
        const online = await isVisitorOnline(session.id);
        if (!online) {
          await sendOfflineReplyEmail({
            to: session.visitor_email,
            sessionId: session.id,
            senderType: "LUKE",
            content: text,
          });
        }
      }
    } catch (err) {
      console.error("[api/webhooks/slack] background error:", err);
    }
  });

  return NextResponse.json({ ok: true });
}
