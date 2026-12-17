export type SessionStage = "FRONT_DESK" | "EXEC_ASSISTANT";
export type SessionMode = "BOT" | "HUMAN";
export type SenderType =
  | "VISITOR"
  | "FRONT_DESK"
  | "ASSISTANT"
  | "LUKE"
  | "SYSTEM";
export type MessageChannel = "WEB" | "EMAIL" | "SLACK";

export type UIPayload = {
  ui_card?: "google_auth";
  type?: "google_auth";
  reason?: string;
} | null;

export interface VisitorProfile {
  id: string;
  auth_user_id: string | null;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatSession {
  id: string;
  visitor_id: string | null;
  visitor_email: string | null;
  stage: SessionStage;
  mode: SessionMode;
  intent_tag: string | null;
  summary: string | null;
  slack_thread_ts: string | null;
  last_visitor_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_type: SenderType;
  content: string;
  ui_payload: UIPayload;
  channel: MessageChannel;
  created_at: string;
}

export interface StaticHistoryItem {
  role: "user" | "assistant";
  content: string;
}
