import "server-only";
import { and, asc, count, eq, gt } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { consultationBookings as bookings, consultationMessages as messages } from "@/lib/db/schema";
import { decideAccess } from "./access";
import type { CallErrorCode } from "./call-ui";
import { CHAT_MAX_MESSAGES, CHAT_POLL_OVERLAP_MS, type ChatMessage, type ChatMessageInput, chatRefusal } from "./chat";
import type { Consultation } from "./queries";

/**
 * In-call chat storage. Callers pass a booking already scoped to its own participant (the
 * consultation endpoints' `findConsultation`, the doctor's or the patient's own queries); admin
 * code never imports this. Message text is never logged.
 */

export const messageFields = { clientId: messages.clientId, sender: messages.sender, body: messages.body, createdAt: messages.createdAt };

export function toJson(row: { clientId: string; sender: ChatMessage["sender"]; body: string; createdAt: Date }): ChatMessage {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/**
 * The booking's messages, oldest first. With `after`, only those saved since a little before it
 * (CHAT_POLL_OVERLAP_MS, so one saved a moment late isn't missed; the screen drops repeats by id).
 */
export async function listMessages(db: Db, bookingId: string, after?: Date): Promise<ChatMessage[]> {
  const since = after ? gt(messages.createdAt, new Date(after.getTime() - CHAT_POLL_OVERLAP_MS)) : undefined;
  const rows = await db
    .select(messageFields)
    .from(messages)
    .where(and(eq(messages.bookingId, bookingId), since))
    .orderBy(asc(messages.createdAt), asc(messages.clientId))
    .limit(CHAT_MAX_MESSAGES);
  return rows.map(toJson);
}

/** Whether the participant may send now: the same rule as being in the call. */
export function chatDecision(consultation: Consultation, now: Date) {
  return decideAccess({ role: consultation.role, booking: consultation, call: consultation.call, now });
}

export type AddMessageResult = { ok: true; message: ChatMessage } | { ok: false; error: CallErrorCode };

/**
 * Save a message from the participant (`consultation.role`, never the request). A retry with the
 * same `clientId` returns the message saved the first time. The booking row is locked so the
 * per-consultation cap holds under concurrent sends.
 */
export async function addMessage(db: Db, consultation: Consultation, input: ChatMessageInput, now: Date): Promise<AddMessageResult> {
  const decision = chatDecision(consultation, now);
  if (!decision.ok) return { ok: false, error: chatRefusal(decision) };

  return db.transaction(async (tx) => {
    await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.id, consultation.bookingId)).for("update");
    const sameClient = and(eq(messages.bookingId, consultation.bookingId), eq(messages.clientId, input.clientId));
    const [existing] = await tx.select(messageFields).from(messages).where(sameClient).limit(1);
    if (existing) return { ok: true, message: toJson(existing) };

    const [{ total }] = await tx.select({ total: count() }).from(messages).where(eq(messages.bookingId, consultation.bookingId));
    if (total >= CHAT_MAX_MESSAGES) return { ok: false, error: "rate_limited" };

    const [row] = await tx
      .insert(messages)
      .values({ bookingId: consultation.bookingId, sender: consultation.role, clientId: input.clientId, body: input.body, createdAt: now })
      .returning(messageFields);
    return { ok: true, message: toJson(row) };
  });
}
