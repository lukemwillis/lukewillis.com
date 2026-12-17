import { describe, expect, it } from "vitest";
import {
  devGetMessages,
  devGetSession,
  devGetSessionBySlackThread,
  devInitSession,
  devInsertMessage,
  devRunBotTurn,
  devUpdateSession,
} from "@/lib/dev/localStore";

describe("Dev Local Mode Store", () => {
  it("initializes session, handles Front Desk -> Exec Assistant escalation, and supports Slack takeover", () => {
    const { session, messages } = devInitSession({
      staticHistory: [
        { role: "assistant", content: "Hey there" },
        { role: "user", content: "What is Luke working on?" },
      ],
      highIntent: false,
    });

    expect(messages).toHaveLength(2);
    expect(session.stage).toBe("FRONT_DESK");
    expect(session.mode).toBe("BOT");

    // General message stays at FRONT_DESK
    devInsertMessage({
      sessionId: session.id,
      senderType: "VISITOR",
      content: "Just saying hello!",
    });
    const turn1 = devRunBotTurn({
      session: devGetSession(session.id)!,
      message: "Just saying hello!",
    });
    expect(turn1.stage).toBe("FRONT_DESK");
    expect(turn1.escalatedNow).toBe(false);

    // High-intent message escalates to EXEC_ASSISTANT with google_auth card
    devInsertMessage({
      sessionId: session.id,
      senderType: "VISITOR",
      content: "We want to hire Luke for AI architecture consulting.",
    });
    const turn2 = devRunBotTurn({
      session: devGetSession(session.id)!,
      message: "We want to hire Luke for AI architecture consulting.",
    });
    expect(turn2.stage).toBe("EXEC_ASSISTANT");
    expect(turn2.escalatedNow).toBe(true);
    expect(turn2.slackThreadTs).toBeTruthy();
    expect(turn2.savedMessage.ui_payload?.ui_card).toBe("google_auth");

    // Slack thread lookup & Luke takeover
    const matched = devGetSessionBySlackThread(turn2.slackThreadTs!);
    expect(matched?.id).toBe(session.id);

    devUpdateSession(session.id, { mode: "HUMAN" });
    devInsertMessage({
      sessionId: session.id,
      senderType: "LUKE",
      content: "Hey! Luke here.",
      channel: "SLACK",
    });

    const allMsgs = devGetMessages(session.id);
    expect(allMsgs[allMsgs.length - 1].sender_type).toBe("LUKE");
  });
});
