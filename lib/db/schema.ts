import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ImageAsset } from "@/lib/images";
import type { Service } from "@/lib/db/types";
import { siteConfig } from "@/lib/site";
import { CHAT_MAX_LENGTH } from "@/lib/consultation/chat";
import { FILE_MAX_BYTES, FILE_TYPES, THUMB_MAX_BYTES } from "@/lib/consultation/files";
import { NOTE_MAX_LENGTH } from "@/lib/consultation/notes";
import { type SiteHours, SITE_LIMITS } from "@/lib/site-details";
import { users } from "@/lib/db/auth-schema";

export * from "@/lib/db/auth-schema";

/**
 * Database schema. Migrations are generated from this file with `npm run db:generate`.
 * Constraints drizzle-kit can't express (the no-overlap exclusion constraint and the app role)
 * live in hand-written migrations in drizzle/.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const departments = pgTable(
  "departments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    icon: text("icon").notNull(),
    summary: text("summary").notNull(),
    intro: text("intro").notNull(),
    location: text("location").notNull(),
    services: jsonb("services").$type<Service[]>().notNull().default([]),
    conditions: text("conditions").array().notNull().default(sql`'{}'::text[]`),
    offersVideoVisits: boolean("offers_video_visits").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (table) => [
    check(
      "departments_icon_check",
      sql`${table.icon} in ('heart-pulse', 'baby', 'venus', 'bone', 'brain', 'microscope')`,
    ),
  ],
);

export const doctors = pgTable(
  "doctors",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    departmentId: integer("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    specialty: text("specialty").notNull(),
    yearsExperience: smallint("years_experience").notNull(),
    qualifications: text("qualifications").array().notNull().default(sql`'{}'::text[]`),
    languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
    bio: text("bio").array().notNull().default(sql`'{}'::text[]`),
    interests: text("interests").array().notNull().default(sql`'{}'::text[]`),
    photo: jsonb("photo").$type<ImageAsset>(),
    /** Online consultation fee in minor units (cents). Never a float. */
    consultationFeeCents: integer("consultation_fee_cents").notNull(),
    currency: char("currency", { length: 3 }).notNull().default(siteConfig.currency),
    /** Always siteConfig.booking.consultationMinutes (doctors_minutes_check); not set per doctor. */
    consultationMinutes: smallint("consultation_minutes").notNull().default(siteConfig.booking.consultationMinutes),
    /** IANA time zone the weekly availability is written in; defaults to the hospital's. */
    timeZone: text("time_zone").notNull().default(siteConfig.timeZone),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** The doctor's sign-in account (role `doctor`), linked by an admin. One account per profile. */
    userId: uuid("user_id")
      .unique()
      .references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    index("doctors_department_idx").on(table.departmentId),
    check("doctors_fee_check", sql`${table.consultationFeeCents} > 0`),
    check("doctors_minutes_check", sql`${table.consultationMinutes} = ${sql.raw(String(siteConfig.booking.consultationMinutes))}`),
    check("doctors_experience_check", sql`${table.yearsExperience} >= 0`),
  ],
);

/** Weekly video consultation hours, in the doctor's local wall-clock time. */
export const doctorAvailability = pgTable(
  "doctor_availability",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    doctorId: integer("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    /** ISO weekday: 1 = Monday … 7 = Sunday. */
    weekday: smallint("weekday").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    effectiveFrom: date("effective_from").notNull().defaultNow(),
    /** Last day this rule applies (inclusive); null = open-ended. */
    effectiveUntil: date("effective_until"),
    ...timestamps,
  },
  (table) => [
    index("doctor_availability_doctor_idx").on(table.doctorId),
    check("doctor_availability_weekday_check", sql`${table.weekday} between 1 and 7`),
    check("doctor_availability_time_check", sql`${table.endTime} > ${table.startTime}`),
    check(
      "doctor_availability_dates_check",
      sql`${table.effectiveUntil} is null or ${table.effectiveUntil} >= ${table.effectiveFrom}`,
    ),
  ],
);

/** Exceptions to the weekly hours: leave, training, public holidays. */
export const doctorTimeOff = pgTable(
  "doctor_time_off",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    doctorId: integer("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    note: text("note"),
    ...timestamps,
  },
  (table) => [
    index("doctor_time_off_doctor_idx").on(table.doctorId, table.startsAt),
    check("doctor_time_off_range_check", sql`${table.endsAt} > ${table.startsAt}`),
  ],
);

// New enum values are appended: Postgres adds them with ALTER TYPE … ADD VALUE, and a value added
// that way can't be used in the same transaction, so no migration may reference one it adds.
export const bookingStatus = pgEnum("booking_status", ["confirmed", "cancelled", "completed", "no_show", "pending_payment", "in_progress"]);
/** `system`: an unpaid hold that expired. */
export const cancelledBy = pgEnum("cancelled_by", ["patient", "hospital", "system"]);

export const consultationBookings = pgTable(
  "consultation_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Short code for phone support. Never enough on its own to see booking details. */
    reference: text("reference").notNull().unique(),
    /** SHA-256 (hex) of the private manage-link token. The token itself is never stored. */
    manageTokenHash: text("manage_token_hash").notNull().unique(),
    doctorId: integer("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("confirmed"),
    /** Fee copied from the doctor when booked, so later fee changes don't alter it. */
    feeCents: integer("fee_cents").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /** Patient details: the minimum needed to run the appointment. Cleared after the retention period. */
    patientName: text("patient_name"),
    patientEmail: text("patient_email"),
    patientPhone: text("patient_phone"),
    /**
     * The patient's account, set only when a signed-in patient books. Guest bookings stay null,
     * and existing bookings are never linked by email (emails aren't verified).
     */
    patientUserId: uuid("patient_user_id").references(() => users.id, { onDelete: "set null" }),
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: cancelledBy("cancelled_by"),
    piiPurgedAt: timestamp("pii_purged_at", { withTimezone: true }),
    /**
     * While `pending_payment`: when the unpaid hold on the slot lapses. After that the slot is
     * free again (the booking is cancelled by `system`). Null for bookings made before payments.
     */
    paymentExpiresAt: timestamp("payment_expires_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("bookings_doctor_starts_idx").on(table.doctorId, table.startsAt),
    index("bookings_status_payment_expires_idx").on(table.status, table.paymentExpiresAt),
    index("bookings_status_ends_idx").on(table.status, table.endsAt),
    index("bookings_patient_starts_idx").on(table.patientUserId, table.startsAt),
    index("bookings_doctor_patient_idx").on(table.doctorId, table.patientUserId),
    check("bookings_range_check", sql`${table.endsAt} > ${table.startsAt}`),
    check("bookings_fee_check", sql`${table.feeCents} >= 0`),
    check("bookings_name_length_check", sql`char_length(${table.patientName}) <= 120`),
    check("bookings_email_length_check", sql`char_length(${table.patientEmail}) <= 254`),
    check("bookings_phone_length_check", sql`char_length(${table.patientPhone}) <= 32`),
    // Patient details are required until they are purged.
    check(
      "bookings_pii_present_check",
      sql`${table.piiPurgedAt} is not null or (${table.patientName} is not null and ${table.patientEmail} is not null)`,
    ),
    check(
      "bookings_cancelled_check",
      sql`(${table.status} = 'cancelled') = (${table.cancelledAt} is not null)`,
    ),
  ],
);

/**
 * - `initialized`: checkout started, not paid (yet).
 * - `succeeded`: Paystack confirmed it (verified server-side) and the booking was confirmed.
 * - `failed`: Paystack reported the attempt failed or was abandoned.
 * - `needs_review`: money may have been taken but the booking can't use it (see `review_reason`);
 *   staff refund it in the Paystack dashboard, then mark it `refunded`.
 */
export const paymentStatus = pgEnum("payment_status", ["initialized", "succeeded", "failed", "needs_review", "refunded"]);

export const paymentReviewReasons = ["amount_mismatch", "currency_mismatch", "booking_not_payable", "cancelled_after_payment"] as const;
export type PaymentReviewReason = (typeof paymentReviewReasons)[number];

/**
 * One row per checkout attempt (a patient may retry). Holds no patient details and no raw
 * Paystack payload: Paystack keeps those.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => consultationBookings.id, { onDelete: "restrict" }),
    provider: text("provider").notNull().default("paystack"),
    /** Our transaction reference, sent to Paystack. Random, unique; not secret. */
    reference: text("reference").notNull().unique(),
    /** Amount in minor units (kobo), copied from the booking's fee. */
    amountMinor: integer("amount_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    status: paymentStatus("status").notNull().default("initialized"),
    /** Paystack's transaction id, once verified. */
    providerTransactionId: text("provider_transaction_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    reviewReason: text("review_reason").$type<PaymentReviewReason>(),
    ...timestamps,
  },
  (table) => [
    index("payments_booking_idx").on(table.bookingId),
    // A booking is paid at most once.
    uniqueIndex("payments_one_success_per_booking").on(table.bookingId).where(sql`${table.status} = 'succeeded'`),
    check("payments_provider_check", sql`${table.provider} in ('paystack')`),
    check("payments_amount_check", sql`${table.amountMinor} > 0`),
    check(
      "payments_review_reason_check",
      sql`${table.reviewReason} is null or ${table.reviewReason} in ('amount_mismatch', 'currency_mismatch', 'booking_not_payable', 'cancelled_after_payment')`,
    ),
  ],
);

/** Who ended a video call: the doctor ("End for both"), or the system at the hard stop. */
export const consultationEndedBy = pgEnum("consultation_ended_by", ["doctor", "system"]);

/**
 * The video call for a paid booking (Agora RTC), created when the first participant asks for a
 * token. One per booking. Holds no patient details and nothing said in the call: there is no
 * recording.
 */
export const consultationCalls = pgTable(
  "consultation_calls",
  {
    bookingId: uuid("booking_id")
      .primaryKey()
      .references(() => consultationBookings.id, { onDelete: "restrict" }),
    /** Random Agora channel name (32 hex characters), never derived from the booking id. */
    channelName: text("channel_name").notNull().unique(),
    /** When each participant first joined (the call screen reports it once Agora let them in). */
    doctorJoinedAt: timestamp("doctor_joined_at", { withTimezone: true }),
    patientJoinedAt: timestamp("patient_joined_at", { withTimezone: true }),
    /** When each participant last left; cleared when they rejoin, so null after a join means present. */
    doctorLeftAt: timestamp("doctor_left_at", { withTimezone: true }),
    patientLeftAt: timestamp("patient_left_at", { withTimezone: true }),
    /** When both were first in the call together. */
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedBy: consultationEndedBy("ended_by"),
    durationSeconds: integer("duration_seconds"),
    ...timestamps,
  },
  (table) => [
    check("consultation_calls_channel_check", sql`${table.channelName} ~ '^[0-9a-f]{32}$'`),
    check("consultation_calls_ended_check", sql`(${table.endedAt} is null) = (${table.endedBy} is null)`),
    check("consultation_calls_duration_check", sql`${table.durationSeconds} is null or ${table.durationSeconds} >= 0`),
  ],
);

/**
 * The doctor's written summary of a consultation, one per booking: what was discussed and the
 * plan that followed. This is the patient's medical record, the site's only clinical data. Only
 * the booking's doctor and its patient may read it (never admins); it is never logged or emailed.
 * It holds no contact details, so the retention purge of patient details doesn't touch it.
 * The doctor is the booking's, so there is no separate column that could disagree with it.
 */
export const consultationNotes = pgTable(
  "consultation_notes",
  {
    bookingId: uuid("booking_id")
      .primaryKey()
      .references(() => consultationBookings.id, { onDelete: "restrict" }),
    /** What was discussed. */
    summary: text("summary").notNull(),
    /** The plan and next steps. */
    plan: text("plan").notNull(),
    /** `created_at`: when it was first added; `updated_at`: the last edit. */
    ...timestamps,
  },
  (table) => [
    check("consultation_notes_summary_length_check", sql`char_length(${table.summary}) between 1 and ${sql.raw(String(NOTE_MAX_LENGTH))}`),
    check("consultation_notes_plan_length_check", sql`char_length(${table.plan}) between 1 and ${sql.raw(String(NOTE_MAX_LENGTH))}`),
  ],
);

/** Who sent a chat message: the booking's doctor or its patient (from their session, never the request). */
export const consultationSender = pgEnum("consultation_sender", ["doctor", "patient"]);

/**
 * Text chat during a video call, kept with the consultation. Clinical, like the summary: only the
 * booking's doctor and its patient may read it (never admins or other doctors), and it is never
 * logged or emailed. Messages can't be edited or deleted (the website role can only add them), and
 * the retention purge of contact details doesn't touch them.
 */
export const consultationMessages = pgTable(
  "consultation_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => consultationBookings.id, { onDelete: "restrict" }),
    sender: consultationSender("sender").notNull(),
    /** Chosen by the sender's browser, so a retried send is saved once. */
    clientId: uuid("client_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("consultation_messages_client_idx").on(table.bookingId, table.clientId),
    index("consultation_messages_booking_created_idx").on(table.bookingId, table.createdAt),
    check("consultation_messages_body_length_check", sql`char_length(${table.body}) between 1 and ${sql.raw(String(CHAT_MAX_LENGTH))}`),
  ],
);

/** Raw bytes (Postgres `bytea`), as a Node Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * Results and images shared with a consultation by its doctor or patient: images and PDFs of at
 * most 4 MB, stored here so every download goes through the site's own access check. Clinical,
 * like the summary and chat: only the booking's doctor and its patient may see them (never admins
 * or other doctors); names and contents are never logged or emailed. The uploader may delete their
 * own file while uploads are open (lib/consultation/files.ts fileWindow); the retention purge of
 * contact details doesn't touch them. List queries never select `data`.
 */
export const consultationFiles = pgTable(
  "consultation_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => consultationBookings.id, { onDelete: "restrict" }),
    uploadedBy: consultationSender("uploaded_by").notNull(),
    /** Chosen by the uploader's browser, so a retried upload is saved once. */
    clientId: uuid("client_id").notNull(),
    /** Cleaned (lib/consultation/files.ts cleanFileName), with the extension of the real type. */
    fileName: text("file_name").notNull(),
    /** The type sniffed from the bytes, never the browser's claim. */
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    /** A small JPEG preview of an image, made by the uploader's browser; null for PDFs (and if none was sent). */
    thumbnail: bytea("thumbnail"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("consultation_files_client_idx").on(table.bookingId, table.clientId),
    index("consultation_files_booking_created_idx").on(table.bookingId, table.createdAt),
    check("consultation_files_name_check", sql`char_length(${table.fileName}) between 1 and 120`),
    check("consultation_files_type_check", sql.raw(`content_type in (${FILE_TYPES.map((type) => `'${type}'`).join(", ")})`)),
    check("consultation_files_size_check", sql`${table.sizeBytes} between 1 and ${sql.raw(String(FILE_MAX_BYTES))} and ${table.sizeBytes} = octet_length(${table.data})`),
    check("consultation_files_thumbnail_check", sql`${table.thumbnail} is null or octet_length(${table.thumbnail}) between 1 and ${sql.raw(String(THUMB_MAX_BYTES))}`),
  ],
);

export type DepartmentRow = typeof departments.$inferSelect;
export type DoctorRow = typeof doctors.$inferSelect;
export type AvailabilityRow = typeof doctorAvailability.$inferSelect;
export type TimeOffRow = typeof doctorTimeOff.$inferSelect;
export type BookingRow = typeof consultationBookings.$inferSelect;
export type BookingStatus = (typeof bookingStatus.enumValues)[number];
export type PaymentRow = typeof payments.$inferSelect;
export type PaymentStatus = (typeof paymentStatus.enumValues)[number];
export type ConsultationCallRow = typeof consultationCalls.$inferSelect;
export type ConsultationNoteRow = typeof consultationNotes.$inferSelect;
export type ConsultationMessageRow = typeof consultationMessages.$inferSelect;
export type ConsultationFileRow = typeof consultationFiles.$inferSelect;

/**
 * The hospital's public details (name, contact details, address, opening hours, travel
 * information), edited by admins at /admin/site. Exactly one row (id 1), inserted by its
 * migration; the website role can read and update it, never insert or delete. Shapes and limits:
 * lib/site-details.ts.
 */
export const siteSettings = pgTable(
  "site_settings",
  {
    id: smallint("id").primaryKey().default(1),
    name: text("name").notNull(),
    tagline: text("tagline").notNull(),
    description: text("description").notNull(),
    phone: text("phone").notNull(),
    emergencyPhone: text("emergency_phone").notNull(),
    publicEmergencyPhone: text("public_emergency_phone").notNull(),
    email: text("email").notNull(),
    addressLine1: text("address_line1").notNull(),
    addressLine2: text("address_line2").notNull().default(""),
    /** `{ emergency, outpatient, online }`, each a list of `{ days, hours }` (lib/site-details.ts SiteHours). */
    hours: jsonb("hours").$type<SiteHours>().notNull(),
    travelByCar: text("travel_by_car").notNull(),
    travelByBus: text("travel_by_bus").notNull(),
    accessibility: text("accessibility").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [
    check("site_settings_single_row_check", sql`${table.id} = 1`),
    check("site_settings_name_check", sql`char_length(${table.name}) between 1 and ${sql.raw(String(SITE_LIMITS.name))}`),
    check("site_settings_tagline_check", sql`char_length(${table.tagline}) between 1 and ${sql.raw(String(SITE_LIMITS.tagline))}`),
    check("site_settings_description_check", sql`char_length(${table.description}) between 1 and ${sql.raw(String(SITE_LIMITS.description))}`),
    check(
      "site_settings_phones_check",
      sql.raw(["phone", "emergency_phone", "public_emergency_phone"].map((column) => `char_length(${column}) between 3 and ${SITE_LIMITS.phone}`).join(" and ")),
    ),
    check("site_settings_email_check", sql`char_length(${table.email}) between 3 and ${sql.raw(String(SITE_LIMITS.email))}`),
    check(
      "site_settings_address_check",
      sql`char_length(${table.addressLine1}) between 1 and ${sql.raw(String(SITE_LIMITS.addressLine))} and char_length(${table.addressLine2}) <= ${sql.raw(String(SITE_LIMITS.addressLine))}`,
    ),
    check("site_settings_hours_check", sql`jsonb_typeof(${table.hours}) = 'object'`),
    check(
      "site_settings_travel_check",
      sql.raw(["travel_by_car", "travel_by_bus", "accessibility"].map((column) => `char_length(${column}) between 1 and ${SITE_LIMITS.travel}`).join(" and ")),
    ),
  ],
);
