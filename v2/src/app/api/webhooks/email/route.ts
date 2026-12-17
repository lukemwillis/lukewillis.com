import { NextResponse } from "next/server";
import { runAgentTurn } from "@/lib/agents/pipeline";
import {
  devGetSession,
  devInsertMessage,
  devRunBotTurn,
  isDevLocalMode,
} from "@/lib/dev/localStore";
import { parseInboundEmailPayload } from "@/lib/email/inboundParser";
import { sendOfflineReplyEmail } from "@/lib/email/resend";
import { isVisitorOnline } from "@/lib/presence/checkOnline";
import { postToSlackThread } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ChatMessage, ChatSession } from "@/types/chat";

function isAuthorizedWebhook(request: Request): boolean {
  const expected = process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
  if (!expected) {
    return false;
  }

  const headerSecret = request.headers.get("x-webhook-secret");
  const authHeader = request.headers.get("authorization");
  const bearer = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  return headerSecret === expected || bearer === expected;
}

export async function POST(request: Request) {
  const devMode = isDevLocalMode();
  const skipAuthInDev =
    devMode && !process.env.INBOUND_EMAIL_WEBHOOK_SECRET;

  if (!skipAuthInDev && !isAuthorizedWebhook(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsedEmail = parseInboundEmailPayload(rawBody);
  if (!parsedEmail) {
    return NextResponse.json(
      { error: "Unable to parse inbound email or extract session_id" },
      { status: 400 }
    );
  }

  if (devMode) {
    const devSession = devGetSession(parsedEmail.sessionId);
    if (!devSession) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    devInsertMessage({
      sessionId: devSession.id,
      senderType: "VISITOR",
      content: parsedEmail.cleanBody,
      channel: "EMAIL",
    });

    if (devSession.mode === "BOT") {
      devRunBotTurn({
        session: devSession,
        message: parsedEmail.cleanBody,
      });
    }

    return NextResponse.json({
      ok: true,
      sessionId: devSession.id,
      localMode: true,
    });
  }

  const admin = createAdminClient();
  const { data: sessionData, error: sessionErr } = await admin
    .from("sessions")
    .select("*")
    .eq("id", parsedEmail.sessionId)
    .single();

  if (sessionErr || !sessionData) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const session = sessionData as ChatSession;

  // Insert visitor's email reply
  await admin.from("messages").insert({
    session_id: session.id,
    sender_type: "VISITOR",
    content: parsedEmail.cleanBody,
    channel: "EMAIL",
  });

  // Mirror to Slack thread if present
  if (session.slack_thread_ts) {
    await postToSlackThread(
      session.slack_thread_ts,
      `*Visitor (via Email):* ${parsedEmail.cleanBody}`
    );
  }

  // If BOT mode, trigger active agent and email reply back if visitor is offline
  if (session.mode === "BOT") {
    const { data: historyRows } = await admin
      .from("messages")
      .select("*")
      .eq("session_id", session.id)
      .order("created_at", { ascending: true })
      .limit(30);

    const history = (historyRows ?? []) as ChatMessage[];

    const turnResult = await runAgentTurn({
      session,
      history,
      latestVisitorContent: parsedEmail.cleanBody,
    });

    if (session.visitor_email) {
      const online = await isVisitorOnline(session.id);
      if (!online) {
        await sendOfflineReplyEmail({
          to: session.visitor_email,
          sessionId: session.id,
          senderType: "ASSISTANT",
          content: turnResult.savedMessage.content,
          subject: parsedEmail.subject
            ? `Re: ${parsedEmail.subject.replace(/^Re:\s*/i, "")}`
            : undefined,
        });
      }
    }
  }

  return NextResponse.json({ ok: true, sessionId: session.id });
}
