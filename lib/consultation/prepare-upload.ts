import type { CallErrorCode } from "./call-ui";
import { FILE_MAX_BYTES, type FileInfo, FILES_PER_CONSULTATION, fitWithin, formatFileSize, PHOTO_MAX_SIDE, THUMB_MAX_BYTES, THUMB_MAX_SIDE } from "./files";

/**
 * Browser side of consultation file uploads (used by client components only). Photos are redrawn
 * on a canvas before upload: smaller (longest side PHOTO_MAX_SIDE, JPEG), and without the camera's
 * metadata, such as GPS location. PDFs are sent as they are. The server checks everything again.
 */

/** What the file picker offers. iPhones convert HEIC photos to JPEG for a picker like this. */
export const FILE_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const MAX = formatFileSize(FILE_MAX_BYTES);
export const WRONG_TYPE = "Only photos (JPEG, PNG or WebP) and PDFs can be added.";

/** `thumbnail`: a small JPEG preview, for images. */
export type Prepared = { ok: true; file: File; thumbnail?: File } | { ok: false; message: string };

function toJpeg(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  // White behind transparent PNGs, which JPEG can't keep.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function jpegName(name: string) {
  return `${name.replace(/\.[A-Za-z0-9]{1,5}$/, "") || "image"}.jpg`;
}

/** Make a picked file ready to upload, or say in plain words why it can't be. */
export async function prepareUpload(file: File): Promise<Prepared> {
  if (file.type === "application/pdf") {
    return file.size <= FILE_MAX_BYTES ? { ok: true, file } : { ok: false, message: `This PDF is over ${MAX}. Please choose a smaller file.` };
  }
  if (!file.type.startsWith("image/")) return { ok: false, message: WRONG_TYPE };

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, message: "This image can’t be opened here. Please choose a JPEG, PNG or WebP photo." };
  }
  try {
    const preview = await toJpeg(bitmap, THUMB_MAX_SIDE, 0.75);
    const thumbnail = preview && preview.size <= THUMB_MAX_BYTES ? new File([preview], "preview.jpg", { type: "image/jpeg" }) : undefined;
    for (const [side, quality] of [
      [PHOTO_MAX_SIDE, 0.85],
      [PHOTO_MAX_SIDE, 0.7],
      [1600, 0.7],
    ] as const) {
      const blob = await toJpeg(bitmap, side, quality);
      if (blob && blob.size <= FILE_MAX_BYTES) return { ok: true, file: new File([blob], jpegName(file.name), { type: "image/jpeg" }), thumbnail };
    }
    return { ok: false, message: `This image is too large to send, even reduced. Please choose a smaller one.` };
  } finally {
    bitmap.close();
  }
}

/** The person-facing message for an upload or delete the server refused. */
export function fileErrorMessage(code: CallErrorCode | "network" | undefined): string {
  switch (code) {
    case "too_large":
      return `This file is over ${MAX}. Please choose a smaller file.`;
    case "bad_request":
      return WRONG_TYPE;
    case "closed":
    case "ended":
    case "not_active":
      return "Files can no longer be added to or removed from this consultation.";
    case "rate_limited":
      return `This consultation can hold up to ${FILES_PER_CONSULTATION} files, or you’ve done that a lot in the last minute. Please wait and try again.`;
    case "not_yours":
      return "You can only remove files you added.";
    case "signed_out":
      return "You’ve been signed out. Please sign in again.";
    case "network":
      return "The upload didn’t get through. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

const url = (bookingId: string) => `/api/consultations/${encodeURIComponent(bookingId)}/files`;

/** Upload a prepared file, reporting progress (0–1). Uses XHR, as fetch can't report upload progress. */
export function uploadFile(
  bookingId: string,
  { file, thumbnail }: { file: File; thumbnail?: File },
  clientId: string,
  onProgress?: (fraction: number) => void,
): Promise<{ ok: true; file: FileInfo } | { ok: false; message: string }> {
  return new Promise((resolve) => {
    const form = new FormData();
    form.append("clientId", clientId);
    form.append("file", file);
    if (thumbnail) form.append("thumbnail", thumbnail);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url(bookingId));
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = (xhr.response ?? {}) as { file?: FileInfo; error?: CallErrorCode };
      if (xhr.status === 200 && body.file) resolve({ ok: true, file: body.file });
      else resolve({ ok: false, message: fileErrorMessage(xhr.status === 413 ? "too_large" : body.error) });
    };
    xhr.onerror = () => resolve({ ok: false, message: fileErrorMessage("network") });
    xhr.send(form);
  });
}

/** Remove one of your own files. */
export async function removeFile(bookingId: string, fileId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await fetch(`${url(bookingId)}/${encodeURIComponent(fileId)}`, { method: "DELETE", credentials: "same-origin" });
    if (response.status === 204) return { ok: true };
    const body = (await response.json().catch(() => ({}))) as { error?: CallErrorCode };
    return { ok: false, message: fileErrorMessage(body.error) };
  } catch {
    return { ok: false, message: fileErrorMessage("network") };
  }
}

/** Where a file is shown or downloaded from. */
export const fileUrl = (bookingId: string, fileId: string) => `${url(bookingId)}/${encodeURIComponent(fileId)}`;

/** An image's small preview (or the image itself if it has none), for lists and the chat. */
export const previewUrl = (bookingId: string, fileId: string) => `${fileUrl(bookingId, fileId)}?size=preview`;
