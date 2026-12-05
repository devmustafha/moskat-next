import { z } from "zod";
import type { BookingStatus } from "@/lib/db/schema";
import { siteConfig } from "@/lib/site";

/**
 * Consultation summaries (`consultation_notes`): the doctor writes what was discussed and the
 * plan, and the patient reads it in their account. Pure: the rules for what a doctor may write and
 * when. The text is clinical: never log it, email it or put it in a URL.
 */

/** Longest summary or plan, in characters (also a check constraint on the table). */
export const NOTE_MAX_LENGTH = 4000;

/** Line endings normalised to \n, so the length counted here matches the database's. */
const normalise = (value: string) => value.replace(/\r\n?/g, "\n").trim();

function field(empty: string, label: string) {
  return z
    .string()
    .transform(normalise)
    .pipe(z.string().min(1, empty).max(NOTE_MAX_LENGTH, `${label} can be at most ${NOTE_MAX_LENGTH.toLocaleString("en")} characters.`));
}

export const consultationNoteSchema = z.object({
  summary: field("Please write what you discussed.", "What you discussed"),
  plan: field("Please write the plan and next steps.", "The plan"),
});

export type ConsultationNoteInput = z.output<typeof consultationNoteSchema>;

/**
 * Whether the doctor can write or edit the booking's summary now:
 * - `open`: the consultation is under way (`in_progress`), or `completed` and it ended less than
 *   `noteEditDays` ago;
 * - `not_started`: it hasn't taken place yet (`confirmed`, or an unpaid hold);
 * - `closed`: the edit window has passed (the summary is locked), or there was no consultation
 *   (`cancelled`, `no_show`).
 */
export type NoteWindow = "open" | "not_started" | "closed";

const DAY = 24 * 60 * 60_000;

/** The last moment the doctor can save the summary. */
export function noteEditDeadline(booking: { endsAt: Date }, editDays: number = siteConfig.consultation.noteEditDays) {
  return new Date(booking.endsAt.getTime() + editDays * DAY);
}

export function noteWindow(
  booking: { status: BookingStatus; endsAt: Date },
  now: Date,
  editDays: number = siteConfig.consultation.noteEditDays,
): NoteWindow {
  switch (booking.status) {
    case "in_progress":
      return "open";
    case "completed":
      return now < noteEditDeadline(booking, editDays) ? "open" : "closed";
    case "confirmed":
    case "pending_payment":
      return "not_started";
    case "cancelled":
    case "no_show":
      return "closed";
  }
}

/** Statuses whose consultation took place, so a summary may exist. */
export const noteStatuses = ["in_progress", "completed"] as const satisfies readonly BookingStatus[];
