import "server-only";
import { and, asc, desc, eq, exists, gt, inArray, isNull, like, lte, or, sql } from "drizzle-orm";
import { type AdminDoctorProfileInput, doctorSlugBase, uniqueSlug } from "@/lib/admin/doctor-profile";
import type { AdminSession } from "@/lib/auth/session";
import { cancelBooking } from "@/lib/booking/manage";
import { canTransition } from "@/lib/booking/status";
import type { Db } from "@/lib/db/client";
import { pgErrorCode } from "@/lib/db/errors";
import {
  consultationBookings as bookings,
  type BookingStatus,
  consultationCalls as calls,
  departments,
  doctors,
  type PaymentReviewReason,
  payments,
  type PaymentStatus,
  users,
} from "@/lib/db/schema";
import { outerColumn } from "@/lib/payments/refunds";

/**
 * The hospital admin area. Every function takes the result of `requireAdmin`, so it can only be
 * called on behalf of a signed-in admin. Admins manage the catalogue and bookings; booking queries
 * select explicit columns (schedule, status, fee, patient contact) and nothing else, and no
 * function here reads doctor or patient account areas.
 */

const LIST_LIMIT = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Doctors ------------------------------------------------------------------------------------

export type AdminDoctor = {
  id: number;
  slug: string;
  name: string;
  specialty: string;
  department: string;
  isActive: boolean;
  consultationFeeCents: number;
  currency: string;
  consultationMinutes: number;
  /** The linked sign-in account, if any. */
  account: { id: string; email: string; banned: boolean } | null;
  /** Bookings not finished yet that removing the doctor would cancel (unpaid holds and confirmed). */
  upcomingBookings: number;
  /** A consultation with the doctor is in progress right now (they can't be removed until it ends). */
  inProgress: boolean;
};

/** Bookings that removing a doctor cancels: not finished yet, and still cancellable. */
const REMOVABLE_STATUSES: BookingStatus[] = ["pending_payment", "confirmed"];

export async function listAdminDoctors(db: Db, _admin: AdminSession, now = new Date()): Promise<AdminDoctor[]> {
  const doctorId = outerColumn(doctors.id);
  const rows = await db
    .select({
      id: doctors.id,
      slug: doctors.slug,
      name: doctors.name,
      specialty: doctors.specialty,
      department: departments.name,
      isActive: doctors.isActive,
      consultationFeeCents: doctors.consultationFeeCents,
      currency: doctors.currency,
      consultationMinutes: doctors.consultationMinutes,
      accountId: users.id,
      accountEmail: users.email,
      accountBanned: users.banned,
      upcomingBookings: sql<number>`(
        select count(*)::int from ${bookings}
        where ${bookings.doctorId} = ${doctorId} and ${bookings.status} in ('pending_payment', 'confirmed') and ${bookings.endsAt} > ${now})`,
      inProgress: sql<boolean>`exists (select 1 from ${bookings} where ${bookings.doctorId} = ${doctorId} and ${bookings.status} = 'in_progress')`,
    })
    .from(doctors)
    .innerJoin(departments, eq(doctors.departmentId, departments.id))
    .leftJoin(users, eq(doctors.userId, users.id))
    .orderBy(asc(doctors.sortOrder), asc(doctors.name));

  return rows.map(({ accountId, accountEmail, accountBanned, ...doctor }) => ({
    ...doctor,
    account: accountId && accountEmail ? { id: accountId, email: accountEmail, banned: accountBanned ?? false } : null,
  }));
}

/** The doctor profile with this id, if it has no account linked yet. */
export async function findUnlinkedDoctor(db: Db, _admin: AdminSession, doctorId: number) {
  const [row] = await db
    .select({ id: doctors.id, name: doctors.name })
    .from(doctors)
    .where(and(eq(doctors.id, doctorId), isNull(doctors.userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Link a doctor account to a profile. Only links an unlinked profile, and only to an account
 * whose role is `doctor` (checked in the same statement). Returns false if nothing was linked.
 */
export async function linkDoctorAccount(db: Db, _admin: AdminSession, doctorId: number, userId: string): Promise<boolean> {
  if (!UUID.test(userId)) return false;
  const linked = await db
    .update(doctors)
    .set({ userId })
    .where(
      and(
        eq(doctors.id, doctorId),
        isNull(doctors.userId),
        exists(db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, "doctor")))),
      ),
    )
    .returning({ id: doctors.id });
  return linked.length === 1;
}

/** The doctor account linked to a profile, for block, unblock, remove, restore and invites. */
export async function findLinkedAccount(db: Db, _admin: AdminSession, doctorId: number) {
  const [row] = await db
    .select({ userId: users.id, name: users.name, email: users.email, banned: users.banned, banReason: users.banReason })
    .from(doctors)
    .innerJoin(users, eq(doctors.userId, users.id))
    .where(eq(doctors.id, doctorId))
    .limit(1);
  return row ? { userId: row.userId, name: row.name, email: row.email, banned: row.banned ?? false, banReason: row.banReason } : null;
}

// Doctor profiles ----------------------------------------------------------------------------

export type DepartmentOption = { id: number; name: string; isActive: boolean };

/** Departments a doctor can belong to, for the profile form (unlisted ones are marked). */
export function listDepartmentOptions(db: Db, _admin: AdminSession): Promise<DepartmentOption[]> {
  return db
    .select({ id: departments.id, name: departments.name, isActive: departments.isActive })
    .from(departments)
    .orderBy(asc(departments.sortOrder), asc(departments.name));
}

export type AdminDoctorProfile = {
  id: number;
  slug: string;
  isActive: boolean;
  name: string;
  specialty: string;
  departmentId: number;
  yearsExperience: number;
  consultationFeeCents: number;
  currency: string;
  languages: string[];
  qualifications: string[];
  interests: string[];
  bio: string[];
};

/** One doctor profile with everything the admin form edits, or null. */
export async function getAdminDoctorProfile(db: Db, _admin: AdminSession, doctorId: number): Promise<AdminDoctorProfile | null> {
  const [row] = await db
    .select({
      id: doctors.id,
      slug: doctors.slug,
      isActive: doctors.isActive,
      name: doctors.name,
      specialty: doctors.specialty,
      departmentId: doctors.departmentId,
      yearsExperience: doctors.yearsExperience,
      consultationFeeCents: doctors.consultationFeeCents,
      currency: doctors.currency,
      languages: doctors.languages,
      qualifications: doctors.qualifications,
      interests: doctors.interests,
      bio: doctors.bio,
    })
    .from(doctors)
    .where(eq(doctors.id, doctorId))
    .limit(1);
  return row ?? null;
}

function profileColumns(values: AdminDoctorProfileInput) {
  return {
    name: values.name,
    specialty: values.specialty,
    departmentId: values.departmentId,
    yearsExperience: values.yearsExperience,
    consultationFeeCents: values.fee,
    languages: values.languages,
    qualifications: values.qualifications,
    interests: values.interests,
    bio: values.bio,
  };
}

async function departmentExists(db: Db, departmentId: number) {
  const [row] = await db.select({ id: departments.id }).from(departments).where(eq(departments.id, departmentId)).limit(1);
  return Boolean(row);
}

export type SaveDoctorProfileResult = { ok: true; id: number; slug: string } | { ok: false; reason: "no_department" | "not_found" };

/**
 * Add a doctor profile. Its web address comes from the name (lib/admin/doctor-profile.ts) and
 * never changes afterwards. It's listed straight away, last in the directory; patients can book
 * once the doctor has an account and weekly hours. If another profile takes the same address at
 * the same moment, the unique constraint refuses one and it tries the next number.
 */
export async function createDoctorProfile(db: Db, _admin: AdminSession, values: AdminDoctorProfileInput): Promise<SaveDoctorProfileResult> {
  if (!(await departmentExists(db, values.departmentId))) return { ok: false, reason: "no_department" };
  const base = doctorSlugBase(values.name);
  for (let attempt = 0; ; attempt++) {
    const taken = await db
      .select({ slug: doctors.slug })
      .from(doctors)
      .where(or(eq(doctors.slug, base), like(doctors.slug, `${base}-%`)));
    const slug = uniqueSlug(base, new Set(taken.map((row) => row.slug)));
    try {
      const [row] = await db
        .insert(doctors)
        .values({ ...profileColumns(values), slug, sortOrder: sql`(select coalesce(max(${doctors.sortOrder}), 0) + 1 from ${doctors})` })
        .returning({ id: doctors.id, slug: doctors.slug });
      return { ok: true, id: row.id, slug: row.slug };
    } catch (error) {
      if (pgErrorCode(error) !== "23505" || attempt >= 3) throw error;
    }
  }
}

/** Change a profile's details. The web address stays the same, so links and bookings keep working. */
export async function updateDoctorProfileAsAdmin(
  db: Db,
  _admin: AdminSession,
  doctorId: number,
  values: AdminDoctorProfileInput,
): Promise<SaveDoctorProfileResult> {
  if (!(await departmentExists(db, values.departmentId))) return { ok: false, reason: "no_department" };
  const [row] = await db
    .update(doctors)
    .set(profileColumns(values))
    .where(eq(doctors.id, doctorId))
    .returning({ id: doctors.id, slug: doctors.slug });
  return row ? { ok: true, id: row.id, slug: row.slug } : { ok: false, reason: "not_found" };
}

export type RemoveDoctorResult =
  /** `cancelled`: the upcoming bookings cancelled on the hospital's behalf, with whether each was paid. */
  | { ok: true; doctorName: string; cancelled: (AdminBooking & { refundDue: boolean })[] }
  | { ok: false; reason: "not_found" | "already_removed" | "in_progress" };

/**
 * Take a doctor off the site: their profile and booking pages disappear, nobody can book them
 * (findBookableDoctor re-checks is_active), and their account only reaches /doctor/not-linked.
 * Then cancel their upcoming bookings on the hospital's behalf, each with cancelBooking (which
 * flags a paid booking's payment for refund in the same transaction). Nothing is deleted, so
 * history stays and restoreDoctor can undo it. Refused while one of their calls is in progress.
 */
export async function removeDoctor(db: Db, _admin: AdminSession, doctorId: number, now = new Date()): Promise<RemoveDoctorResult> {
  const [doctor] = await db.select({ name: doctors.name, isActive: doctors.isActive }).from(doctors).where(eq(doctors.id, doctorId)).limit(1);
  if (!doctor) return { ok: false, reason: "not_found" };
  if (!doctor.isActive) return { ok: false, reason: "already_removed" };
  const [live] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.doctorId, doctorId), eq(bookings.status, "in_progress")))
    .limit(1);
  if (live) return { ok: false, reason: "in_progress" };

  // Conditional, so a double click or two admins at once remove (and cancel) only once.
  const deactivated = await db
    .update(doctors)
    .set({ isActive: false })
    .where(and(eq(doctors.id, doctorId), eq(doctors.isActive, true)))
    .returning({ id: doctors.id });
  if (deactivated.length === 0) return { ok: false, reason: "already_removed" };

  const upcoming = await db
    .select(adminBookingFields)
    .from(bookings)
    .innerJoin(doctors, eq(bookings.doctorId, doctors.id))
    .leftJoin(calls, eq(calls.bookingId, bookings.id))
    .where(and(eq(bookings.doctorId, doctorId), inArray(bookings.status, REMOVABLE_STATUSES), gt(bookings.endsAt, now)))
    .orderBy(asc(bookings.startsAt));

  const cancelled: (AdminBooking & { refundDue: boolean })[] = [];
  for (const booking of upcoming.map(toAdminBooking)) {
    const result = await cancelBooking(db, booking.id, booking.status, { cancelledAt: now, cancelledBy: "hospital" });
    if (result) cancelled.push({ ...booking, status: "cancelled", cancelledBy: "hospital", refundDue: result.refundDue });
  }
  return { ok: true, doctorName: doctor.name, cancelled };
}

/** Put a removed doctor back on the site. Bookings cancelled when they were removed stay cancelled. */
export async function restoreDoctor(db: Db, _admin: AdminSession, doctorId: number): Promise<{ ok: true; doctorName: string } | { ok: false }> {
  const [restored] = await db
    .update(doctors)
    .set({ isActive: true })
    .where(and(eq(doctors.id, doctorId), eq(doctors.isActive, false)))
    .returning({ name: doctors.name });
  return restored ? { ok: true, doctorName: restored.name } : { ok: false };
}

// Pricing ------------------------------------------------------------------------------------

/** Change a doctor's online consultation fee (cents). New bookings use it; existing ones keep theirs. */
export async function updateDoctorPricing(
  db: Db,
  _admin: AdminSession,
  doctorId: number,
  values: { consultationFeeCents: number },
): Promise<boolean> {
  const updated = await db.update(doctors).set(values).where(eq(doctors.id, doctorId)).returning({ id: doctors.id });
  return updated.length === 1;
}

// Departments --------------------------------------------------------------------------------

export type AdminDepartment = {
  id: number;
  slug: string;
  name: string;
  summary: string;
  intro: string;
  location: string;
  sortOrder: number;
  isActive: boolean;
};

export function listAdminDepartments(db: Db, _admin: AdminSession): Promise<AdminDepartment[]> {
  return db
    .select({
      id: departments.id,
      slug: departments.slug,
      name: departments.name,
      summary: departments.summary,
      intro: departments.intro,
      location: departments.location,
      sortOrder: departments.sortOrder,
      isActive: departments.isActive,
    })
    .from(departments)
    .orderBy(asc(departments.sortOrder), asc(departments.name));
}

export async function updateDepartment(
  db: Db,
  _admin: AdminSession,
  id: number,
  values: Omit<AdminDepartment, "id" | "slug">,
): Promise<boolean> {
  const updated = await db.update(departments).set(values).where(eq(departments.id, id)).returning({ id: departments.id });
  return updated.length === 1;
}

// Bookings -----------------------------------------------------------------------------------

export type AdminBooking = {
  id: string;
  reference: string;
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  feeCents: number;
  currency: string;
  cancelledBy: "patient" | "hospital" | "system" | null;
  patientName: string | null;
  patientEmail: string | null;
  patientPhone: string | null;
  doctor: { name: string; specialty: string; timeZone: string };
  /**
   * The payment that matters most for this booking, or null if none was started (bookings made
   * before payments existed). Refunds due come first, then the successful payment, then refunded,
   * then the latest unpaid attempt.
   */
  payment: { status: PaymentStatus; reviewReason: PaymentReviewReason | null; reference: string } | null;
  /** The video call's attendance, or null if nobody asked for a token yet. */
  call: AdminCall | null;
};

export type AdminCall = {
  doctorJoinedAt: Date | null;
  patientJoinedAt: Date | null;
  doctorLeftAt: Date | null;
  patientLeftAt: Date | null;
  startedAt: Date | null;
  endedAt: Date | null;
  endedBy: "doctor" | "system" | null;
  durationSeconds: number | null;
};

/** Order of importance when a booking has several payment attempts. */
const paymentRank = sql`case ${payments.status} when 'needs_review' then 0 when 'succeeded' then 1 when 'refunded' then 2 else 3 end`;

/** Explicit columns only: schedule, status, fee, patient contact and payment state. */
const adminBookingFields = {
  id: bookings.id,
  reference: bookings.reference,
  status: bookings.status,
  startsAt: bookings.startsAt,
  endsAt: bookings.endsAt,
  feeCents: bookings.feeCents,
  currency: bookings.currency,
  cancelledBy: bookings.cancelledBy,
  patientName: bookings.patientName,
  patientEmail: bookings.patientEmail,
  patientPhone: bookings.patientPhone,
  doctor: { name: doctors.name, specialty: doctors.specialty, timeZone: doctors.timeZone },
  payment: sql<AdminBooking["payment"]>`(
    select json_build_object('status', ${payments.status}, 'reviewReason', ${payments.reviewReason}, 'reference', ${payments.reference})
    from ${payments} where ${payments.bookingId} = ${outerColumn(bookings.id)}
    order by ${paymentRank}, ${payments.createdAt} desc limit 1)`,
  // Attendance only (no channel name): from consultation_calls, left-joined.
  callId: calls.bookingId,
  call: {
    doctorJoinedAt: calls.doctorJoinedAt,
    patientJoinedAt: calls.patientJoinedAt,
    doctorLeftAt: calls.doctorLeftAt,
    patientLeftAt: calls.patientLeftAt,
    startedAt: calls.startedAt,
    endedAt: calls.endedAt,
    endedBy: calls.endedBy,
    durationSeconds: calls.durationSeconds,
  },
};

/** A selected row as an AdminBooking: `call` is null when there is no call row. */
function toAdminBooking({ callId, call, ...row }: { callId: string | null; call: AdminCall | null } & Omit<AdminBooking, "call">): AdminBooking {
  return { ...row, call: callId && call ? call : null };
}

export type BookingView = "upcoming" | "past";

/** Upcoming bookings (not ended yet, soonest first) or past ones (most recent first), all statuses. */
export async function listAdminBookings(db: Db, _admin: AdminSession, view: BookingView, now = new Date()): Promise<AdminBooking[]> {
  const query = db
    .select(adminBookingFields)
    .from(bookings)
    .innerJoin(doctors, eq(bookings.doctorId, doctors.id))
    .leftJoin(calls, eq(calls.bookingId, bookings.id));
  const rows =
    view === "upcoming"
      ? await query.where(gt(bookings.endsAt, now)).orderBy(asc(bookings.startsAt)).limit(LIST_LIMIT)
      : await query.where(lte(bookings.endsAt, now)).orderBy(desc(bookings.startsAt)).limit(LIST_LIMIT);
  return rows.map(toAdminBooking);
}

async function findAdminBooking(db: Db, id: string): Promise<AdminBooking | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select(adminBookingFields)
    .from(bookings)
    .innerJoin(doctors, eq(bookings.doctorId, doctors.id))
    .leftJoin(calls, eq(calls.bookingId, bookings.id))
    .where(eq(bookings.id, id))
    .limit(1);
  return row ? toAdminBooking(row) : null;
}

/** The actions an admin can take on a booking right now. */
export function adminActionsFor(booking: Pick<AdminBooking, "status" | "startsAt">, now = new Date()) {
  return {
    cancel: canTransition(booking.status, "cancelled"),
    // Only once the appointment has started: nobody can miss one that hasn't begun.
    noShow: canTransition(booking.status, "no_show") && booking.startsAt.getTime() <= now.getTime(),
  };
}

export type AdminBookingResult =
  /** `refundDue`: a cancelled booking had been paid; its payment is now flagged for a refund. */
  | { ok: true; booking: AdminBooking; refundDue: boolean }
  | { ok: false; reason: "not_found" | "not_allowed" };

/**
 * Cancel on the hospital's behalf (any time while unpaid or confirmed). Frees the slot
 * immediately; a paid booking's payment is flagged for a refund in the same transaction.
 */
export async function cancelBookingAsHospital(db: Db, _admin: AdminSession, id: string, now = new Date()): Promise<AdminBookingResult> {
  const booking = await findAdminBooking(db, id);
  if (!booking) return { ok: false, reason: "not_found" };
  if (!adminActionsFor(booking, now).cancel) return { ok: false, reason: "not_allowed" };

  const cancelled = await cancelBooking(db, booking.id, booking.status, { cancelledAt: now, cancelledBy: "hospital" });
  if (!cancelled) return { ok: false, reason: "not_allowed" };
  return { ok: true, booking: { ...booking, status: "cancelled", cancelledBy: "hospital" }, refundDue: cancelled.refundDue };
}

/** Record that the patient didn't attend (from the start time on). */
export async function markBookingNoShow(db: Db, _admin: AdminSession, id: string, now = new Date()): Promise<AdminBookingResult> {
  const booking = await findAdminBooking(db, id);
  if (!booking) return { ok: false, reason: "not_found" };
  if (!adminActionsFor(booking, now).noShow) return { ok: false, reason: "not_allowed" };

  // Only if the status hasn't changed since it was read, so a concurrent change isn't overwritten.
  const updated = await db
    .update(bookings)
    .set({ status: "no_show" })
    .where(and(eq(bookings.id, booking.id), eq(bookings.status, booking.status)))
    .returning({ id: bookings.id });
  if (updated.length === 0) return { ok: false, reason: "not_allowed" };
  return { ok: true, booking: { ...booking, status: "no_show" }, refundDue: false };
}

/**
 * Record that staff refunded a booking's payment in the Paystack dashboard: every payment of
 * the booking that is flagged for review becomes `refunded`. Returns the booking reference.
 */
export async function markPaymentRefunded(db: Db, _admin: AdminSession, bookingId: string): Promise<{ ok: true; reference: string } | { ok: false }> {
  const booking = await findAdminBooking(db, bookingId);
  if (!booking) return { ok: false };
  const updated = await db
    .update(payments)
    .set({ status: "refunded" })
    .where(and(eq(payments.bookingId, booking.id), eq(payments.status, "needs_review")))
    .returning({ id: payments.id });
  return updated.length > 0 ? { ok: true, reference: booking.reference } : { ok: false };
}
