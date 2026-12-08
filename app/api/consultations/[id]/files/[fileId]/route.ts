import { deleteFile, readFile } from "@/lib/consultation/file-queries";
import { isImage } from "@/lib/consultation/files";
import { callError, forParticipant, NO_STORE } from "@/lib/consultation/http";

/**
 * One consultation file, for the booking's own patient or doctor only (anyone else 404).
 *
 * - GET: the bytes (`?size=preview`: an image's small preview, if it has one), as the type sniffed
 *   when it was stored, never sniffed again by the browser
 *   (nosniff), never cached, sandboxed, images shown inline and PDFs downloaded (so a PDF never
 *   opens inside the site's origin).
 * - DELETE: the uploader's own file, while files can still be changed (403 `not_yours` or
 *   `closed` otherwise).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; fileId: string }> };

/** RFC 6266 filename*, plus an ASCII fallback. */
function disposition(kind: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export async function GET(request: Request, { params }: Context) {
  const { id, fileId } = await params;
  return forParticipant(
    request,
    id,
    "file download",
    async (db, consultation) => {
      const preview = new URL(request.url).searchParams.get("size") === "preview";
      const file = await readFile(db, consultation.bookingId, fileId, { preview });
      if (!file) return callError("not_found");
      return new Response(new Uint8Array(file.data), {
        headers: {
          ...NO_STORE,
          "content-type": file.type,
          "content-length": String(file.data.length),
          "content-disposition": disposition(isImage(file.info.type) ? "inline" : "attachment", file.info.name),
          "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox; default-src 'none'; img-src 'self'",
          "cross-origin-resource-policy": "same-origin",
        },
      });
    },
    { checkOrigin: false, limit: "files" },
  );
}

export async function DELETE(request: Request, { params }: Context) {
  const { id, fileId } = await params;
  return forParticipant(
    request,
    id,
    "file delete",
    async (db, consultation, now) => {
      const result = await deleteFile(db, consultation, fileId, now);
      if (!result.ok) return callError(result.error);
      return new Response(null, { status: 204, headers: NO_STORE });
    },
    { limit: "files" },
  );
}
