import "server-only";
import { inArray, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/client";
import { consultationNotes as notes } from "@/lib/db/schema";
import { outerColumn } from "@/lib/payments/refunds";

/**
 * Shared pieces for reading consultation summaries. Callers scope every read to the booking's own
 * doctor (lib/doctor/queries.ts) or its own patient (lib/account/queries.ts); admin code never
 * imports this.
 */

export type ConsultationNote = {
  summary: string;
  plan: string;
  /** When it was first added. */
  createdAt: Date;
  /** The last edit (the same as `createdAt` until it's edited). */
  updatedAt: Date;
};

/** The note's columns, for selecting next to a booking (left join: null when there's none). */
export const noteFields = {
  summary: notes.summary,
  plan: notes.plan,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
};

/** SQL: whether the booking (`bookingId` column of the outer query) has a summary. */
export function bookingHasNote(bookingId: AnyPgColumn) {
  return sql<boolean>`exists (select 1 from ${notes} where ${notes.bookingId} = ${outerColumn(bookingId)})`;
}

/**
 * Which of these bookings have a summary. The ids must come from a query already scoped to the
 * caller (their own bookings); this only reports presence, never the text.
 */
export async function bookingIdsWithNotes(db: Db, bookingIds: string[]): Promise<Set<string>> {
  if (bookingIds.length === 0) return new Set();
  const rows = await db.select({ bookingId: notes.bookingId }).from(notes).where(inArray(notes.bookingId, bookingIds));
  return new Set(rows.map((row) => row.bookingId));
}
