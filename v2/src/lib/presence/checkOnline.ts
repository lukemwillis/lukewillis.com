import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Checks whether the visitor is currently active in the Supabase Realtime
 * Presence channel `presence:<session_id>`.
 *
 * Uses a brief server-side subscription to inspect `presenceState()`, then
 * immediately cleans up the channel. Defaults to `false` on timeout so
 * important replies still reach the visitor via email if presence is uncertain.
 */
export async function isVisitorOnline(sessionId: string): Promise<boolean> {
  try {
    const supabase = createAdminClient();
    const channelName = `presence:${sessionId}`;

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const channel = supabase.channel(channelName);

      const finish = (online: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void supabase.removeChannel(channel);
        resolve(online);
      };

      const timer = setTimeout(() => {
        finish(false);
      }, 1200);

      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const hasVisitor = Object.values(state).some((entries) =>
            entries.some(
              (entry) =>
                (entry as { role?: string }).role === "visitor" ||
                Object.keys(entry).length > 0
            )
          );
          finish(hasVisitor);
        })
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            finish(false);
          }
        });
    });
  } catch {
    return false;
  }
}
