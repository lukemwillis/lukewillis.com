import { NextResponse } from "next/server";
import { z } from "zod";
import { runAgentTurn } from "@/lib/agents/pipeline";
import {
  devGetSession,
  devInsertMessage,
  devRunBotTurn,
  devUpdateSession,
  isDevLocalMode,
} from "@/lib/dev/localStore";
import { postToSlackThread } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ChatMessage, ChatSession } from "@/types/chat";

const ChatRequestSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1).max(4000),
  highIntent: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid chat request" },
        { status: 400 }
      );
    }

    const { sessionId, message, highIntent } = parsed.data;

    if (isDevLocalMode()) {
      const devSession = devGetSession(sessionId);
      if (!devSession) {
        return NextResponse.json(
          { error: "Session not found" },
          { status: 404 }
        );
      }

      const visitorMsg = devInsertMessage({
        sessionId,
        senderType: "VISITOR",
        content: message,
        channel: "WEB",
      });

      devUpdateSession(sessionId, {
        last_visitor_seen_at: new Date().toISOString(),
      });

      if (devSession.mode === "HUMAN") {
        return NextResponse.json({
          mode: "HUMAN",
          stage: devSession.stage,
          slackThreadTs: devSession.slack_thread_ts,
          visitorMessage: visitorMsg,
          message: null,
          localMode: true,
        });
      }

      const devTurn = devRunBotTurn({
        session: devSession,
        message,
        highIntent,
      });

      return NextResponse.json({
        mode: "BOT",
        stage: devTurn.stage,
        escalatedNow: devTurn.escalatedNow,
        slackThreadTs: devTurn.slackThreadTs,
        visitorMessage: visitorMsg,
        message: devTurn.savedMessage,
        localMode: true,
      });
    }

    const admin = createAdminClient();

    const { data: sessionData, error: sessionErr } = await admin
      .from("sessions")
      .select("*")
      .eq("id", sessionId)
      .single();

    if (sessionErr || !sessionData) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const session = sessionData as ChatSession;

    // Insert visitor message and update last_visitor_seen_at
    const { data: visitorMsg, error: insertErr } = await admin
      .from("messages")
      .insert({
        session_id: sessionId,
        sender_type: "VISITOR",
        content: message,
        channel: "WEB",
      })
      .select("*")
      .single();

    if (insertErr || !visitorMsg) {
      return NextResponse.json(
        { error: "Failed to store message" },
        { status: 500 }
      );
    }

    await admin
      .from("sessions")
      .update({ last_visitor_seen_at: new Date().toISOString() })
      .eq("id", sessionId);

    // If Luke has taken over live (`HUMAN` mode), mirror to Slack and do not run AI
    if (session.mode === "HUMAN") {
      if (session.slack_thread_ts) {
        await postToSlackThread(
          session.slack_thread_ts,
          `*Visitor:* ${message}`
        );
      }

      return NextResponse.json({
        mode: "HUMAN",
        stage: session.stage,
        visitorMessage: visitorMsg,
        message: null,
      });
    }

    // Fetch conversation history for LLM context
    const { data: historyRows } = await admin
      .from("messages")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true })
      .limit(30);

    const history = (historyRows ?? []) as ChatMessage[];

    const turnResult = await runAgentTurn({
      session,
      history,
      latestVisitorContent: message,
      highIntentHint: highIntent,
    });

    return NextResponse.json({
      mode: "BOT",
      stage: turnResult.sessionStage,
      escalatedNow: turnResult.escalatedNow,
      slackThreadTs: turnResult.slackThreadTs,
      visitorMessage: visitorMsg,
      message: turnResult.savedMessage,
    });
  } catch (err) {
    console.error("[api/chat]", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
