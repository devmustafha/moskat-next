import { addFile, listFiles } from "@/lib/consultation/file-queries";
import { FILE_MAX_BYTES } from "@/lib/consultation/files";
import { callError, forParticipant, NO_STORE } from "@/lib/consultation/http";

/**
 * Results and images for the booking's own patient or doctor (anyone else 404, signed out 401),
 * on their own per-user allowance (siteConfig.consultation.fileRequestsPerMinute).
 *
 * - GET: the files' details (never their contents).
 * - POST multipart {file, clientId, thumbnail?}: add one while files are open (lib/consultation/files.ts
 *   fileWindow; 403 `closed` otherwise). At most 4 MB (413 `too_large`), a JPEG, PNG, WebP or PDF
 *   by its bytes (400 otherwise). `thumbnail`: an image's small JPEG preview, made by the browser
 *   (THUMB_MAX_BYTES at most). The uploader is the caller's role.
 *
 * File names and contents are never logged (forParticipant logs the booking id only).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Room for the multipart encoding around the file. */
const FORM_OVERHEAD = 64 * 1024;

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  return forParticipant(
    request,
    id,
    "files list",
    async (db, consultation) => Response.json({ files: await listFiles(db, consultation.bookingId) }, { headers: NO_STORE }),
    { checkOrigin: false, limit: "files" },
  );
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > FILE_MAX_BYTES + FORM_OVERHEAD) return callError("too_large");

  return forParticipant(
    request,
    id,
    "file upload",
    async (db, consultation, now) => {
      const form = await request.formData().catch(() => null);
      const file = form?.get("file");
      const clientId = form?.get("clientId");
      const thumbnail = form?.get("thumbnail");
      if (!(file instanceof File) || typeof clientId !== "string") return callError("bad_request");
      if (file.size > FILE_MAX_BYTES) return callError("too_large");
      const bytes = Buffer.from(await file.arrayBuffer());
      const preview = thumbnail instanceof File ? Buffer.from(await thumbnail.arrayBuffer()) : undefined;
      const result = await addFile(db, consultation, { clientId, name: file.name, bytes, thumbnail: preview }, now);
      if (!result.ok) return callError(result.error);
      return Response.json({ file: result.file }, { headers: NO_STORE });
    },
    { limit: "files" },
  );
}
