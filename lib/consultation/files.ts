import type { BookingStatus } from "@/lib/db/schema";
import { siteConfig } from "@/lib/site";

/**
 * Results and images shared with a consultation (`consultation_files`). Pure: the rules for what
 * can be uploaded, when, and how it's named. Files are clinical: never log their names or
 * contents, email them or put them in a URL.
 */

/** Largest file, in bytes. Under Vercel's 4.5 MB request limit, with room for the form encoding. */
export const FILE_MAX_BYTES = 4_000_000;

/** Most files one consultation can hold. */
export const FILES_PER_CONSULTATION = 20;

/** Longest side of a photo after it's shrunk in the browser before upload. */
export const PHOTO_MAX_SIDE = 2400;

/**
 * The preview the browser makes of each photo, uploaded with it: lists and the chat show this, so
 * a page of photos (or a call) doesn't download every full image. JPEG only.
 */
export const THUMB_MAX_SIDE = 480;
export const THUMB_MAX_BYTES = 150_000;

export const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type FileType = (typeof FILE_TYPES)[number];

const NAME_MAX = 120;
const EXTENSION: Record<FileType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

export const isImage = (type: FileType) => type !== "application/pdf";

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

/**
 * The file's real type, from its first bytes; null for anything else. What the browser says a
 * file is (its name or its Content-Type) is never trusted.
 */
export function sniffType(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF", 4 bytes of size, "WEBP".
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // "%PDF-"
  return null;
}

/**
 * A safe name to show and download the file as: no folders or control characters, at most 120
 * characters, ending in the extension for its real type ("scan.jpg", "Lab result.pdf").
 */
export function cleanFileName(name: string, type: FileType) {
  const extension = EXTENSION[type];
  const base = (name.split(/[\\/]/).pop() ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, NAME_MAX - extension.length - 1)
    .trim();
  return `${base || (isImage(type) ? "image" : "document")}.${extension}`;
}

/** The size to shrink a photo to: the longest side at most `max`, never enlarged. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Whether files can be added to (or removed from) the booking now: from booking, for a paid
 * consultation that's confirmed or under way, until `noteEditDays` after it ends (the summary's
 * window). Viewing is always allowed to the booking's two participants.
 */
export function fileWindow(
  booking: { status: BookingStatus; paid: boolean; endsAt: Date },
  now: Date,
  editDays: number = siteConfig.consultation.noteEditDays,
): "open" | "closed" {
  if (!booking.paid) return "closed";
  switch (booking.status) {
    case "confirmed":
    case "in_progress":
      return "open";
    case "completed":
      return now.getTime() < booking.endsAt.getTime() + editDays * DAY ? "open" : "closed";
    default:
      return "closed";
  }
}

/** A file as the API returns it (no contents; `createdAt` is an ISO string). */
export type FileInfo = {
  id: string;
  clientId: string;
  name: string;
  type: FileType;
  size: number;
  uploadedBy: "doctor" | "patient";
  createdAt: string;
};

/** "1.2 MB", "340 KB". */
export function formatFileSize(bytes: number) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}
