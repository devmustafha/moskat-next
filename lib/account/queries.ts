import "server-only";
import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import type { PatientSession } from "@/lib/auth/session";
import { cancelAsPatient, type CancelResult, type ManagedBooking, selectManagedBookings } from "@/lib/booking/manage";
import type { ChatMessage } from "@/lib/consultation/chat";
import { messageFields, toJson } from "@/lib/consultation/chat-queries";
import { fileInfoFields, toFileInfo } from "@/lib/consultation/file-queries";
import type { FileInfo } from "@/lib/consultation/files";
import { bookingIdsWithNotes, type ConsultationNote, noteFields } from "@/lib/consultation/note-queries";
import type { Db } from "@/lib/db/client";
import {
  consultationBookings as bookings,
  consultationFiles as files,
  consultationMessages as messages,
  consultationNotes as notes,
} from "@/lib/db/schema";

/**
 * A signed-in patient's own bookings. Every query filters on `patient_user_id = patient.id`,
 * where `patient` is the result of `requirePatient`, never an id taken from the request.
 * Only bookings made while signed in are linked; guest bookings are never matched by email.
 */

/** Most bookings a list shows. Patients rarely have more; older ones stay reachable by link. */
const LIST_LIMIT = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ownedBy(patient: PatientSession) {
  return eq(bookings.patientUserId, patient.id);
}

/** Appointments that haven't ended yet, soonest first, including unpaid and cancelled ones. */
export function listUpcomingBookings(db: Db, patient: PatientSession, now = new Date()): Promise<ManagedBooking[]> {
  return selectManagedBookings(db)
    .where(and(ownedBy(patient), gt(bookings.endsAt, now), inArray(bookings.status, ["pending_payment", "confirmed", "in_progress", "cancelled"])))
    .orderBy(asc(bookings.startsAt))
    .limit(LIST_LIMIT);
}

/**
 * Appointments that have taken place (or were missed), most recent first. Includes confirmed
 * bookings that have ended but haven't been marked completed by the daily job yet.
 */
export async function listPastConsultations(db: Db, patient: PatientSession, now = new Date()): Promise<(ManagedBooking & { hasNote: boolean })[]> {
  const rows = await selectManagedBookings(db)
    .where(and(ownedBy(patient), lte(bookings.endsAt, now), inArray(bookings.status, ["confirmed", "in_progress", "completed", "no_show"])))
    .orderBy(desc(bookings.startsAt))
    .limit(LIST_LIMIT);
  const withNotes = await bookingIdsWithNotes(db, rows.map((row) => row.id));
  return rows.map((row) => ({ ...row, hasNote: withNotes.has(row.id) }));
}

/** One of the patient's bookings. Anyone else's booking is null, exactly like one that doesn't exist. */
export async function findPatientBooking(db: Db, patient: PatientSession, id: string): Promise<ManagedBooking | null> {
  if (!UUID.test(id)) return null;
  const [row] = await selectManagedBookings(db)
    .where(and(eq(bookings.id, id), ownedBy(patient)))
    .limit(1);
  return row ?? null;
}

/**
 * The doctor's summary of one of the patient's own consultations, or null (none yet, or not
 * their booking). Ownership is part of the query, as for `findPatientBooking`.
 */
export async function findPatientNote(db: Db, patient: PatientSession, bookingId: string): Promise<ConsultationNote | null> {
  if (!UUID.test(bookingId)) return null;
  const [row] = await db
    .select(noteFields)
    .from(notes)
    .innerJoin(bookings, eq(bookings.id, notes.bookingId))
    .where(and(eq(notes.bookingId, bookingId), ownedBy(patient)))
    .limit(1);
  return row ?? null;
}

/** The in-call chat of one of the patient's own consultations, oldest first (empty if not theirs). */
export async function listPatientMessages(db: Db, patient: PatientSession, bookingId: string): Promise<ChatMessage[]> {
  if (!UUID.test(bookingId)) return [];
  const rows = await db
    .select(messageFields)
    .from(messages)
    .innerJoin(bookings, eq(bookings.id, messages.bookingId))
    .where(and(eq(messages.bookingId, bookingId), ownedBy(patient)))
    .orderBy(asc(messages.createdAt), asc(messages.clientId));
  return rows.map(toJson);
}

/** The results and images shared with one of the patient's own bookings, oldest first, without contents. */
export async function listPatientFiles(db: Db, patient: PatientSession, bookingId: string): Promise<FileInfo[]> {
  if (!UUID.test(bookingId)) return [];
  const rows = await db
    .select(fileInfoFields)
    .from(files)
    .innerJoin(bookings, eq(bookings.id, files.bookingId))
    .where(and(eq(files.bookingId, bookingId), ownedBy(patient)))
    .orderBy(asc(files.createdAt), asc(files.id));
  return rows.map(toFileInfo);
}

/** Cancel one of the patient's bookings. Ownership is checked again in the UPDATE itself. */
export async function cancelPatientBooking(db: Db, patient: PatientSession, id: string, now = new Date()): Promise<CancelResult> {
  return cancelAsPatient(db, await findPatientBooking(db, patient, id), now, ownedBy(patient));
}
