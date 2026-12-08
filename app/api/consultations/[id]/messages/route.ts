import { chatMessageSchema } from "@/lib/consultation/chat";
import { addMessage, chatDecision, listMessages } from "@/lib/consultation/chat-queries";
import { filesOpen, listFiles } from "@/lib/consultation/file-queries";
import { callError, forParticipant, NO_STORE } from "@/lib/consultation/http";

/**
 * In-call chat for the booking's own patient or doctor (anyone else 404, signed out 401), counted
 * against its own per-user allowance (siteConfig.consultation.chatRequestsPerMinute).
 *
 * - GET ?after=<ISO time>: messages (all, or those since shortly before `after`), whether the
 *   caller can send now, and the consultation's files (details only, so the call shows them as
 *   they're shared) and whether files can be added. Read-only, so no Origin check (as /status).
 * - POST {clientId, body}: send a message while the call is open (the same rule as joining it);
 *   409 `ended`/`closed`/`not_active` otherwise. The sender is the caller's role.
 *
 * Message text is clinical: it is never logged (forParticipant logs the booking id only).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const afterParam = new URL(request.url).searchParams.get("after");
  const after = afterParam ? new Date(afterParam) : undefined;
  if (after && Number.isNaN(after.getTime())) return callError("bad_request");

  return forParticipant(
    request,
    id,
    "chat list",
    async (db, consultation, now) => {
      const messages = await listMessages(db, consultation.bookingId, after);
      const files = await listFiles(db, consultation.bookingId);
      return Response.json(
        { messages, canSend: chatDecision(consultation, now).ok, files, canUpload: filesOpen(consultation, now) },
        { headers: NO_STORE },
      );
    },
    { checkOrigin: false, limit: "chat" },
  );
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  return forParticipant(
    request,
    id,
    "chat send",
    async (db, consultation, now) => {
      const parsed = chatMessageSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return callError("bad_request");
      const result = await addMessage(db, consultation, parsed.data, now);
      if (!result.ok) return callError(result.error);
      return Response.json({ message: result.message }, { headers: NO_STORE });
    },
    { limit: "chat" },
  );
}
