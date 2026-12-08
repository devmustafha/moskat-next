import "server-only";
import { and, asc, count, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/client";
import { consultationBookings as bookings, consultationFiles as files } from "@/lib/db/schema";
import { outerColumn } from "@/lib/payments/refunds";
import type { CallErrorCode } from "./call-ui";
import {
  cleanFileName,
  FILE_MAX_BYTES,
  type FileInfo,
  type FileType,
  FILES_PER_CONSULTATION,
  fileWindow,
  isImage,
  sniffType,
  THUMB_MAX_BYTES,
} from "./files";
import type { Consultation } from "./queries";

/**
 * Consultation files (results and images). Callers pass a booking already scoped to its own
 * participant (the consultation endpoints' `findConsultation`, or the doctor's or patient's own
 * queries); admin code never imports this. File names and contents are never logged.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything but the bytes: list queries never read `data`. */
export const fileInfoFields = {
  id: files.id,
  clientId: files.clientId,
  name: files.fileName,
  type: files.contentType,
  size: files.sizeBytes,
  uploadedBy: files.uploadedBy,
  createdAt: files.createdAt,
};

type FileInfoRow = { id: string; clientId: string; name: string; type: string; size: number; uploadedBy: FileInfo["uploadedBy"]; createdAt: Date };

export function toFileInfo(row: FileInfoRow): FileInfo {
  return { ...row, type: row.type as FileType, createdAt: row.createdAt.toISOString() };
}

/** SQL: how many files the booking (`bookingId` column of the outer query) has. */
export function bookingFileCount(bookingId: AnyPgColumn) {
  return sql<number>`(select count(*)::int from ${files} where ${files.bookingId} = ${outerColumn(bookingId)})`;
}

/** The booking's files, oldest first, without their contents. */
export async function listFiles(db: Db, bookingId: string): Promise<FileInfo[]> {
  const rows = await db.select(fileInfoFields).from(files).where(eq(files.bookingId, bookingId)).orderBy(asc(files.createdAt), asc(files.id));
  return rows.map(toFileInfo);
}

/**
 * One of the booking's files, with its contents, or null. `preview`: an image's small preview
 * (JPEG) if it has one, otherwise the file itself; only one of the two is read.
 */
export async function readFile(db: Db, bookingId: string, fileId: string, { preview = false } = {}) {
  if (!UUID.test(fileId)) return null;
  const [row] = await db
    .select({ ...fileInfoFields, data: preview ? sql<Buffer>`coalesce(${files.thumbnail}, ${files.data})` : files.data, isPreview: preview ? sql<boolean>`${files.thumbnail} is not null` : sql<boolean>`false` })
    .from(files)
    .where(and(eq(files.id, fileId), eq(files.bookingId, bookingId)))
    .limit(1);
  if (!row) return null;
  const info = toFileInfo(row);
  return { info, data: row.data, type: (row.isPreview ? "image/jpeg" : info.type) as FileType };
}

/** Whether the participant can add or remove files now (lib/consultation/files.ts fileWindow). */
export function filesOpen(consultation: Pick<Consultation, "status" | "paid" | "endsAt">, now: Date) {
  return fileWindow(consultation, now) === "open";
}

export type AddFileResult = { ok: true; file: FileInfo } | { ok: false; error: CallErrorCode };

/**
 * Store a file from the participant (`consultation.role`, never the request). Checks the window,
 * the size and the real type (from the bytes), then, with the booking row locked so the cap holds
 * under concurrent uploads, the per-consultation cap. A retry with the same `clientId` returns the
 * file saved the first time.
 */
export async function addFile(
  db: Db,
  consultation: Consultation,
  upload: { clientId: string; name: string; bytes: Buffer; thumbnail?: Buffer },
  now: Date,
): Promise<AddFileResult> {
  if (!filesOpen(consultation, now)) return { ok: false, error: "closed" };
  if (!UUID.test(upload.clientId) || upload.bytes.length === 0) return { ok: false, error: "bad_request" };
  if (upload.bytes.length > FILE_MAX_BYTES) return { ok: false, error: "too_large" };
  const type = sniffType(upload.bytes.subarray(0, 16));
  if (!type) return { ok: false, error: "bad_request" };
  // A preview is optional, only for images, and must be a small JPEG.
  const { thumbnail } = upload;
  if (thumbnail && (!isImage(type) || thumbnail.length > THUMB_MAX_BYTES || sniffType(thumbnail.subarray(0, 16)) !== "image/jpeg")) {
    return { ok: false, error: "bad_request" };
  }

  return db.transaction(async (tx) => {
    await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.id, consultation.bookingId)).for("update");
    const sameClient = and(eq(files.bookingId, consultation.bookingId), eq(files.clientId, upload.clientId));
    const [existing] = await tx.select(fileInfoFields).from(files).where(sameClient).limit(1);
    if (existing) return { ok: true, file: toFileInfo(existing) };

    const [{ total }] = await tx.select({ total: count() }).from(files).where(eq(files.bookingId, consultation.bookingId));
    if (total >= FILES_PER_CONSULTATION) return { ok: false, error: "rate_limited" };

    const [row] = await tx
      .insert(files)
      .values({
        bookingId: consultation.bookingId,
        uploadedBy: consultation.role,
        clientId: upload.clientId,
        fileName: cleanFileName(upload.name, type),
        contentType: type,
        sizeBytes: upload.bytes.length,
        data: upload.bytes,
        thumbnail: thumbnail && thumbnail.length > 0 ? thumbnail : null,
        createdAt: now,
      })
      .returning(fileInfoFields);
    return { ok: true, file: toFileInfo(row) };
  });
}

/** Delete a file the participant uploaded themselves, while files can still be changed. */
export async function deleteFile(db: Db, consultation: Consultation, fileId: string, now: Date): Promise<{ ok: true } | { ok: false; error: CallErrorCode }> {
  if (!UUID.test(fileId)) return { ok: false, error: "not_found" };
  const [row] = await db
    .select({ uploadedBy: files.uploadedBy })
    .from(files)
    .where(and(eq(files.id, fileId), eq(files.bookingId, consultation.bookingId)))
    .limit(1);
  if (!row) return { ok: false, error: "not_found" };
  if (row.uploadedBy !== consultation.role) return { ok: false, error: "not_yours" };
  if (!filesOpen(consultation, now)) return { ok: false, error: "closed" };
  await db
    .delete(files)
    .where(and(eq(files.id, fileId), eq(files.bookingId, consultation.bookingId), eq(files.uploadedBy, consultation.role)));
  return { ok: true };
}
