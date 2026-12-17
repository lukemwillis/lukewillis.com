import { NextResponse } from "next/server";
import { isDevLocalMode } from "@/lib/dev/localStore";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  if (isDevLocalMode()) {
    return NextResponse.json({ authenticated: false, localMode: true });
  }

  try {
    const serverClient = await createServerSupabaseClient();
    const {
      data: { user },
    } = await serverClient.auth.getUser();

    if (!user?.email) {
      return NextResponse.json({ authenticated: false });
    }

    const admin = createAdminClient();
    const fullName =
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      null;
    const avatarUrl =
      (user.user_metadata?.avatar_url as string | undefined) ?? null;

    const { data: profile } = await admin
      .from("visitor_profiles")
      .upsert(
        {
          auth_user_id: user.id,
          email: user.email,
          full_name: fullName,
          avatar_url: avatarUrl,
        },
        { onConflict: "email" }
      )
      .select("*")
      .single();

    // Find most recent prior session for this email
    const { data: priorSessions } = await admin
      .from("sessions")
      .select("*")
      .ilike("visitor_email", user.email)
      .order("updated_at", { ascending: false })
      .limit(1);

    const latestSession = priorSessions?.[0] ?? null;

    if (!latestSession) {
      return NextResponse.json({
        authenticated: true,
        profile,
        session: null,
        messages: [],
        welcomeBanner: null,
      });
    }

    const { data: messages } = await admin
      .from("messages")
      .select("*")
      .eq("session_id", latestSession.id)
      .order("created_at", { ascending: true });

    const firstName =
      fullName?.trim().split(/\s+/)[0] || user.email.split("@")[0];

    return NextResponse.json({
      authenticated: true,
      profile,
      session: latestSession,
      messages: messages ?? [],
      welcomeBanner: `Welcome back, ${firstName}. Picking up where we left off, or reaching out about something new?`,
    });
  } catch (err) {
    console.error("[api/session/bootstrap]", err);
    return NextResponse.json({ authenticated: false });
  }
}
