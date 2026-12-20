import { z } from "zod";

export type VoiceContext = {
  text: string;
  canIdentifyTender: boolean;
};

export const scribeToken = z.object({
  token: z.string().trim().min(1).max(4096),
});

const credentials = ["token", "conversation_signature"];

const conversationUrl = z.url().refine((value) => {
  const url = new URL(value);

  return (
    url.protocol === "wss:" &&
    url.host === "api.elevenlabs.io" &&
    url.pathname === "/v1/convai/conversation" &&
    credentials.some((name) => (url.searchParams.get(name) ?? "").trim() !== "")
  );
});

export const realtimeGrant = z.strictObject({ signedUrl: conversationUrl });

export const spokenReply = z.strictObject({ messageId: z.uuid() });

export const voiceSummary = z.strictObject({
  summary: z.string().min(1).max(280),
});
