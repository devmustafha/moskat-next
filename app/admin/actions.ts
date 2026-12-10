"use server";

import { randomBytes } from "node:crypto";
import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/admin/action-form";
import { adminDoctorProfileSchema, profileFormValues } from "@/lib/admin/doctor-profile";
import {
  cancelBookingAsHospital,
  createDoctorProfile,
  findLinkedAccount,
  findUnlinkedDoctor,
  linkDoctorAccount,
  markBookingNoShow,
  markPaymentRefunded,
  removeDoctor,
  restoreDoctor,
  updateDepartment,
  updateDoctorPricing,
  updateDoctorProfileAsAdmin,
} from "@/lib/admin/queries";
import { sendDoctorInvite } from "@/lib/auth/invite";
import { type AdminSession, authFor, getSessionOn, isAdmin } from "@/lib/auth/session";
import { sendCancellationEmail } from "@/lib/booking/email";
import { readSiteDetails, updateSiteDetails } from "@/lib/site-details-queries";
import { createMailer } from "@/lib/email/resend";
import type { Db } from "@/lib/db/client";
import { safeErrorSummary } from "@/lib/db/errors";
import { runWithDb } from "@/lib/db/server";
import { parseAmountToCents } from "@/lib/money";
import { siteDetailsFormValues, siteDetailsSchema } from "@/lib/site-details";

/**
 * Admin server actions. Each is its own endpoint, so each checks the admin session itself (on
 * the action's connection) before touching anything; the page's guard doesn't cover it.
 */

const NOT_ADMIN: ActionState = { status: "error", message: "Please sign in again as a hospital administrator." };
const FAILED: ActionState = { status: "error", message: "Something went wrong. Please try again." };

const error = (message: string): ActionState => ({ status: "error", message });
const success = (message: string): ActionState => ({ status: "success", message });

/** An action's result, or a page to go to when the form that submitted it won't be shown any more. */
type Outcome = ActionState | { redirectTo: string };

/**
 * Runs `fn` for a signed-in admin, on one connection; logs failures without their details.
 * Redirects happen here, outside the try, so they aren't caught as errors.
 */
async function asAdmin(name: string, fn: (db: Db, admin: AdminSession) => Promise<Outcome>): Promise<ActionState> {
  let outcome: Outcome;
  try {
    outcome = await runWithDb(async (db) => {
      const user = await getSessionOn(db);
      if (!isAdmin(user)) return NOT_ADMIN;
      return fn(db, user);
    });
  } catch (cause) {
    console.error(`${name} failed: ${safeErrorSummary(cause)}`);
    return FAILED;
  }
  if ("redirectTo" in outcome) redirect(outcome.redirectTo);
  return outcome;
}

/** Better Auth's own error messages (e.g. "User already exists") are safe to show. */
function authErrorMessage(cause: unknown) {
  return cause instanceof APIError ? cause.message : null;
}

const id = z.coerce.number().int().positive();
const text = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required.`).max(max, `${label} can be at most ${max} characters.`);

/** The first validation message. Each form is small, so the message alone says which field. */
function firstIssue(result: { error: z.ZodError }) {
  return result.error.issues[0]?.message ?? "Please check the form.";
}

// Doctors ------------------------------------------------------------------------------------

const NO_DEPARTMENT = "That department no longer exists. Please choose another.";

/** Pages that show doctor profiles, refreshed after a change. */
function refreshDoctorPages(slug: string) {
  for (const path of ["/admin/doctors", "/doctors", `/doctors/${slug}`]) revalidatePath(path);
}

/** Add a doctor profile, then open it (where its account can be created and invited). */
export async function createDoctorProfileAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = adminDoctorProfileSchema.safeParse(profileFormValues(formData));
  if (!parsed.success) return error(firstIssue(parsed));

  return asAdmin("createDoctorProfile", async (db, admin) => {
    const result = await createDoctorProfile(db, admin, parsed.data);
    if (!result.ok) return error(NO_DEPARTMENT);
    refreshDoctorPages(result.slug);
    return { redirectTo: `/admin/doctors/${result.id}?notice=created` };
  });
}

/** Change a doctor profile's details. Its web address stays the same. */
export async function updateDoctorProfileAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const doctorId = id.safeParse(formData.get("doctorId"));
  if (!doctorId.success) return error("Please reload the page and try again.");
  const parsed = adminDoctorProfileSchema.safeParse(profileFormValues(formData));
  if (!parsed.success) return error(firstIssue(parsed));

  return asAdmin("updateDoctorProfile", async (db, admin) => {
    const result = await updateDoctorProfileAsAdmin(db, admin, doctorId.data, parsed.data);
    if (!result.ok) return result.reason === "no_department" ? error(NO_DEPARTMENT) : error("This doctor profile no longer exists.");
    refreshDoctorPages(result.slug);
    return success("Saved. The public profile shows the changes now.");
  });
}

const doctorAccountSchema = z.object({
  doctorId: id,
  email: z.email("Enter a valid email address.").max(254).transform((value) => value.trim().toLowerCase()),
});

/** Best effort: the account stands either way; a failed invite can be sent again. Logs the user id only. */
async function inviteDoctor(db: Db, user: { id: string; name: string; email: string }) {
  try {
    await sendDoctorInvite(db, user);
    return true;
  } catch (cause) {
    console.error(`doctor invite email failed for user ${user.id}: ${safeErrorSummary(cause)}`);
    return false;
  }
}

/**
 * Create a doctor account for an unlinked profile, link it, and email the doctor an invite to set
 * their password. The account gets a random password nobody sees, so it can't be used until the
 * doctor sets their own. If linking fails after the account was created, the account is banned so
 * no unlinked doctor account is left able to sign in.
 */
export async function createDoctorAccountAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = doctorAccountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error(firstIssue(parsed));
  const input = parsed.data;

  return asAdmin("createDoctorAccount", async (db, admin) => {
    const doctor = await findUnlinkedDoctor(db, admin, input.doctorId);
    if (!doctor) return error("This doctor already has an account.");

    // With the admin's own headers, so Better Auth checks the admin's permissions too.
    const auth = authFor(db);
    const requestHeaders = await headers();
    let userId: string;
    try {
      const { user } = await auth.api.createUser({
        body: { name: doctor.name, email: input.email, password: randomBytes(32).toString("base64url"), role: "doctor" },
        headers: requestHeaders,
      });
      userId = user.id;
    } catch (cause) {
      const message = authErrorMessage(cause);
      if (message) return error(message);
      throw cause;
    }

    if (!(await linkDoctorAccount(db, admin, input.doctorId, userId))) {
      await auth.api.banUser({ body: { userId, banReason: "Not linked to a doctor profile" }, headers: requestHeaders });
      return error("The account was created but couldn’t be linked, so it has been blocked. Please try again.");
    }

    const sent = await inviteDoctor(db, { id: userId, name: doctor.name, email: input.email });
    // The form is replaced by the account details, so the confirmation is shown by the page.
    return { redirectTo: `/admin/doctors?notice=${sent ? "invited" : "invite-failed"}&doctor=${input.doctorId}` };
  });
}

/** Email the doctor a new invite link. Earlier links (and any pending password reset) stop working. */
export async function resendDoctorInviteAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const doctorId = id.safeParse(formData.get("doctorId"));
  if (!doctorId.success) return error("Please reload the page and try again.");

  return asAdmin("resendDoctorInvite", async (db, admin) => {
    const account = await findLinkedAccount(db, admin, doctorId.data);
    if (!account) return error("This doctor has no account yet.");
    if (account.banned) return error("Unblock the account first, then send the invite.");
    if (!(await inviteDoctor(db, { id: account.userId, name: account.name, email: account.email }))) {
      return error("The invite couldn’t be sent. Please try again in a few minutes.");
    }
    return success(`Invite sent to ${account.email}. Earlier links no longer work.`);
  });
}

const banSchema = z.object({ doctorId: id, ban: z.enum(["true", "false"]) });

/** Block or unblock a doctor's account. Blocking signs them out everywhere straight away. */
export async function setDoctorAccountBlockedAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = banSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error(firstIssue(parsed));
  const { doctorId, ban } = parsed.data;

  return asAdmin("setDoctorAccountBlocked", async (db, admin) => {
    const account = await findLinkedAccount(db, admin, doctorId);
    if (!account) return error("This doctor has no account.");
    const { userId } = account;
    const auth = authFor(db);
    try {
      if (ban === "true") {
        await auth.api.banUser({ body: { userId, banReason: "Blocked by a hospital administrator" }, headers: await headers() });
      } else {
        await auth.api.unbanUser({ body: { userId }, headers: await headers() });
      }
    } catch (cause) {
      const message = authErrorMessage(cause);
      if (message) return error(message);
      throw cause;
    }
    revalidatePath("/admin/doctors");
    return success(ban === "true" ? "Account blocked and signed out." : "Account unblocked.");
  });
}

/** Set on the account when its doctor is removed, so restoring only lifts a block removal put there. */
const REMOVAL_BAN_REASON = "Doctor removed from the hospital";

const doctorIdSchema = z.object({ doctorId: id });

/**
 * Remove a doctor from the hospital: off the site, upcoming bookings cancelled (each patient
 * emailed, paid ones flagged for refund), sign-in account blocked. Undone by restoreDoctorAction,
 * except for the cancellations.
 */
export async function removeDoctorAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = doctorIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error("Doctor not found.");
  const { doctorId } = parsed.data;

  return asAdmin("removeDoctor", async (db, admin) => {
    const result = await removeDoctor(db, admin, doctorId);
    if (!result.ok) {
      if (result.reason === "in_progress") return error("A consultation with this doctor is in progress. Try again once it has ended.");
      return error(result.reason === "already_removed" ? "This doctor has already been removed." : "Doctor not found.");
    }

    // Best-effort, like cancelling a single booking: the cancellations stand either way.
    let unemailed = 0;
    const site = await readSiteDetails(db);
    for (const booking of result.cancelled) {
      if (!booking.patientName || !booking.patientEmail) continue;
      try {
        await sendCancellationEmail(
          createMailer(),
          site,
          { ...booking, patientName: booking.patientName, patientEmail: booking.patientEmail },
          { refundDue: booking.refundDue },
        );
      } catch (cause) {
        unemailed++;
        console.error(`Cancellation email failed for booking ${booking.id}: ${safeErrorSummary(cause)}`);
      }
    }

    let blocked = false;
    const account = await findLinkedAccount(db, admin, doctorId);
    if (account && !account.banned) {
      try {
        await authFor(db).api.banUser({ body: { userId: account.userId, banReason: REMOVAL_BAN_REASON }, headers: await headers() });
        blocked = true;
      } catch (cause) {
        console.error(`Blocking the account of removed doctor ${doctorId} failed: ${safeErrorSummary(cause)}`);
      }
    }

    const refunds = result.cancelled.filter((booking) => booking.refundDue).length;
    const query = new URLSearchParams({
      notice: "removed",
      doctor: String(doctorId),
      cancelled: String(result.cancelled.length),
      refunds: String(refunds),
      unemailed: String(unemailed),
      blocked: blocked ? "1" : "0",
    });
    return { redirectTo: `/admin/doctors?${query}` };
  });
}

/** Put a removed doctor back on the site, and lift the block their removal put on their account. */
export async function restoreDoctorAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = doctorIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error("Doctor not found.");
  const { doctorId } = parsed.data;

  return asAdmin("restoreDoctor", async (db, admin) => {
    const result = await restoreDoctor(db, admin, doctorId);
    if (!result.ok) return error("This doctor is already on the site.");
    const account = await findLinkedAccount(db, admin, doctorId);
    let unblocked = false;
    if (account?.banned && account.banReason === REMOVAL_BAN_REASON) {
      try {
        await authFor(db).api.unbanUser({ body: { userId: account.userId }, headers: await headers() });
        unblocked = true;
      } catch (cause) {
        console.error(`Unblocking the account of restored doctor ${doctorId} failed: ${safeErrorSummary(cause)}`);
      }
    }
    return { redirectTo: `/admin/doctors?notice=restored&doctor=${doctorId}&unblocked=${unblocked ? "1" : "0"}` };
  });
}

// Pricing ------------------------------------------------------------------------------------

const pricingSchema = z.object({
  doctorId: id,
  fee: z.string().transform((value, ctx) => {
    const cents = parseAmountToCents(value);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: "Enter an amount like 45 or 45.50." });
      return z.NEVER;
    }
    return cents;
  }),
});

/** Change a doctor's fee. Existing bookings keep the fee they were booked at. Every doctor's length is siteConfig's. */
export async function updatePricingAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = pricingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error(firstIssue(parsed));
  const { doctorId, fee } = parsed.data;

  return asAdmin("updatePricing", async (db, admin) => {
    if (!(await updateDoctorPricing(db, admin, doctorId, { consultationFeeCents: fee }))) {
      return error("Doctor not found.");
    }
    revalidatePath("/admin/pricing");
    return success("Saved. New bookings use this fee.");
  });
}

// Departments --------------------------------------------------------------------------------

const departmentSchema = z.object({
  departmentId: id,
  name: text("Name", 80),
  summary: text("Summary", 300),
  intro: text("Introduction", 2000),
  location: text("Location", 120),
  sortOrder: z.coerce.number().int().min(0).max(1000),
  isActive: z.literal("on").optional(),
});

export async function updateDepartmentAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = departmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error(firstIssue(parsed));
  const { departmentId, isActive, ...values } = parsed.data;

  return asAdmin("updateDepartment", async (db, admin) => {
    if (!(await updateDepartment(db, admin, departmentId, { ...values, isActive: isActive === "on" }))) {
      return error("Department not found.");
    }
    revalidatePath("/admin/departments");
    return success("Saved.");
  });
}

// Bookings -----------------------------------------------------------------------------------

const bookingSchema = z.object({ bookingId: z.uuid(), view: z.enum(["upcoming", "past"]).catch("upcoming") });

/** Back to the bookings list with a notice; the row's action buttons are gone once its status changes. */
function bookingsNotice(view: "upcoming" | "past", notice: string, reference: string) {
  return { redirectTo: `/admin/bookings?${view === "past" ? "view=past&" : ""}notice=${notice}&ref=${encodeURIComponent(reference)}` };
}

/** Cancel a booking on the hospital's behalf, and tell the patient by email. */
export async function cancelBookingAsHospitalAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error("Booking not found.");

  return asAdmin("cancelBookingAsHospital", async (db, admin) => {
    const result = await cancelBookingAsHospital(db, admin, parsed.data.bookingId);
    if (!result.ok) return error(result.reason === "not_found" ? "Booking not found." : "This booking can no longer be cancelled.");

    const { booking, refundDue } = result;
    let emailed = false;
    if (booking.patientName && booking.patientEmail) {
      try {
        await sendCancellationEmail(
          createMailer(),
          await readSiteDetails(db),
          { ...booking, patientName: booking.patientName, patientEmail: booking.patientEmail },
          { refundDue },
        );
        emailed = true;
      } catch (cause) {
        console.error(`Cancellation email failed for booking ${booking.id}: ${safeErrorSummary(cause)}`);
      }
    }
    const notice = refundDue ? (emailed ? "cancelled-refund" : "cancelled-refund-not-emailed") : emailed ? "cancelled" : "cancelled-not-emailed";
    return bookingsNotice(parsed.data.view, notice, booking.reference);
  });
}

/** Record that a payment flagged for review was refunded in the Paystack dashboard. */
export async function markRefundedAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error("Booking not found.");

  return asAdmin("markRefunded", async (db, admin) => {
    const result = await markPaymentRefunded(db, admin, parsed.data.bookingId);
    if (!result.ok) return error("There’s no refund due on this booking.");
    return bookingsNotice(parsed.data.view, "refunded", result.reference);
  });
}

export async function markNoShowAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return error("Booking not found.");

  return asAdmin("markNoShow", async (db, admin) => {
    const result = await markBookingNoShow(db, admin, parsed.data.bookingId);
    if (!result.ok) return error(result.reason === "not_found" ? "Booking not found." : "This booking can’t be marked as missed.");
    return bookingsNotice(parsed.data.view, "no-show", result.booking.reference);
  });
}

// Site details ---------------------------------------------------------------------------------

/** Save the hospital's public details (/admin/site). Every page shows them, so all are refreshed. */
export async function updateSiteDetailsAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = siteDetailsSchema.safeParse(siteDetailsFormValues(formData));
  if (!parsed.success) return error(firstIssue(parsed));

  return asAdmin("updateSiteDetails", async (db, admin) => {
    if (!(await updateSiteDetails(db, admin, parsed.data))) return FAILED;
    revalidatePath("/", "layout");
    return success("Saved. Every page and email uses the new details now.");
  });
}
