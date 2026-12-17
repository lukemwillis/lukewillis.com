import { NextResponse } from "next/server";
import { z } from "zod";
import { devUpdateSession, isDevLocalMode } from "@/lib/dev/localStore";
import { postToSlackThread } from "@/lib/slack/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const LinkAuthSchema = z.object({
  sessionId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = LinkAuthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid sessionId" },
        { status: 400 }
      );
    }

    if (isDevLocalMode()) {
      const email = "dev-visitor@example.com";
      const updated = devUpdateSession(parsed.data.sessionId, {
        visitor_email: email,
      });
      if (!updated) {
        return NextResponse.json(
          { error: "Session not found" },
          { status: 404 }
        );
      }
      return NextResponse.json({
        session: updated,
        profile: {
          id: "dev-profile",
          auth_user_id: null,
          email,
          full_name: "Dev Visitor",
          avatar_url: null,
          notes: null,
          created_at: updated.created_at,
          updated_at: updated.updated_at,
        },
        localMode: true,
      });
    }

    const serverClient = await createServerSupabaseClient();
    const {
      data: { user },
    } = await serverClient.auth.getUser();

    if (!user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile, error: profileError } = await admin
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
      .select("*")
      .single();

    if (profileError || !profile) {
      return NextResponse.json(
        { error: "Failed to upsert visitor profile" },
        { status: 500 }
      );
    }

    const { data: session, error: sessionError } = await admin
      .from("sessions")
      .update({
        visitor_id: profile.id,
        visitor_email: user.email,
      })
      .eq("id", parsed.data.sessionId)
      .select("*")
      .single();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    if (session.slack_thread_ts) {
      await postToSlackThread(
        session.slack_thread_ts,
        `:white_check_mark: Visitor verified Google identity: *${profile.full_name ?? user.email}* (${user.email})`
      );
    }

    return NextResponse.json({ session, profile });
  } catch (err) {
    console.error("[api/session/link-auth]", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
