import { z } from "zod";
import type { AccessDecision } from "./access";
import type { CallErrorCode } from "./call-ui";

/**
 * In-call text chat (`consultation_messages`). Pure: message validation, what a refused send is
 * called, and merging what the server returns into what the screen shows. Who may send, and when,
 * is the call's own rule (`decideAccess` in ./access.ts): whoever may be in the call may chat.
 * Messages are clinical: never log them, store them in the browser or put them in a URL.
 */

/** Longest message, in characters (also a check constraint on the table). */
export const CHAT_MAX_LENGTH = 1000;

/** Most messages one consultation can hold (a guard against runaway clients). */
export const CHAT_MAX_MESSAGES = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const chatMessageSchema = z.object({
  clientId: z.string().regex(UUID, "Invalid message id."),
  body: z
    .string()
    .max(CHAT_MAX_LENGTH * 2)
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().min(1, "Write a message first.").max(CHAT_MAX_LENGTH, `A message can be at most ${CHAT_MAX_LENGTH.toLocaleString("en")} characters.`)),
});

export type ChatMessageInput = z.output<typeof chatMessageSchema>;

export type ChatSender = "doctor" | "patient";

/**
 * A message as the API returns it (JSON: `createdAt` is an ISO string). `clientId` is unique within
 * the consultation, so the screen keys messages by it: a message it's still sending and the saved
 * copy a poll returns are the same message.
 */
export type ChatMessage = { clientId: string; sender: ChatSender; body: string; createdAt: string };

/** Why a send was refused, as an API error code: the call is over, or not open (yet). */
export function chatRefusal(decision: Extract<AccessDecision, { ok: false }>): CallErrorCode {
  switch (decision.reason) {
    case "ended":
      return "ended";
    case "closed":
      return "closed";
    default:
      return "not_active";
  }
}

/**
 * Messages from both lists, each once (by `clientId`, the incoming copy winning), oldest first;
 * ties by `clientId` so the order is stable.
 */
export function mergeMessages<T extends { clientId: string; createdAt: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const byKey = new Map<string, T>();
  for (const message of existing) byKey.set(message.clientId, message);
  for (const message of incoming) byKey.set(message.clientId, message);
  return [...byKey.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.clientId.localeCompare(b.clientId));
}

/** How far back a poll looks before its `after` time, so a message saved a moment late isn't missed. */
export const CHAT_POLL_OVERLAP_MS = 10_000;
