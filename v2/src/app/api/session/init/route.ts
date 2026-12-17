import { NextResponse } from "next/server";
import { z } from "zod";
import { devInitSession, isDevLocalMode } from "@/lib/dev/localStore";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const InitSessionSchema = z.object({
  staticHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
  highIntent: z.boolean().optional().default(false),
  intentTag: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = InitSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload" },
        { status: 400 }
      );
    }

    const { staticHistory, highIntent, intentTag } = parsed.data;

    if (isDevLocalMode()) {
      const local = devInitSession({ staticHistory, highIntent, intentTag });
      return NextResponse.json({
        ...local,
        localMode: true,
      });
    }

    const admin = createAdminClient();

    // Check if the visitor is already authenticated via Google OAuth
    let visitorId: string | null = null;
    let visitorEmail: string | null = null;

    try {
      const serverClient = await createServerSupabaseClient();
      const {
        data: { user },
      } = await serverClient.auth.getUser();

      if (user?.email) {
        visitorEmail = user.email;
        const { data: profile } = await admin
          .from("visitor_profiles")
          .upsert(
            {
              auth_user_id: user.id,
              email: user.email,
              full_name:
                (user.user_metadata?.full_name as string | undefined) ??
                (user.user_metadata?.name as string | undefined) ??
                null,
              avatar_url:
                (user.user_metadata?.avatar_url as string | undefined) ?? null,
            },
            { onConflict: "email" }
          )
          .select("id")
          .single();

        visitorId = profile?.id ?? null;
      }
    } catch {
      // Proceed anonymously if auth check fails
    }

    const { data: session, error: sessionError } = await admin
      .from("sessions")
      .insert({
        visitor_id: visitorId,
        visitor_email: visitorEmail,
        stage: "FRONT_DESK",
        mode: "BOT",
        intent_tag: highIntent ? (intentTag ?? "high_intent") : null,
      })
      .select("*")
      .single();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: sessionError?.message ?? "Failed to create session" },
        { status: 500 }
      );
    }

    let seededMessages = [];
    if (staticHistory.length > 0) {
      const rows = staticHistory.map((item) => ({
        session_id: session.id,
        sender_type: item.role === "user" ? "VISITOR" : "FRONT_DESK",
        content: item.content,
        channel: "WEB",
      }));

      const { data: inserted } = await admin
        .from("messages")
        .insert(rows)
        .select("*");

      seededMessages = inserted ?? [];
    }

    return NextResponse.json({
      session,
      messages: seededMessages,
    });
  } catch (err) {
    console.error("[api/session/init]", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
