import { escapeHtml } from "@/lib/email/html";
import type { Mailer } from "@/lib/email/resend";
import { formatPrice, formatSlot } from "@/lib/format";
import { siteConfig } from "@/lib/site";
import type { SiteDetails } from "@/lib/site-details";

/**
 * Booking emails, sent through `Mailer` (Resend). They contain the doctor, time, fee and a link
 * to the booking in the patient's account, and nothing clinical. `site`: the hospital's details
 * (lib/site-details-queries.ts readSiteDetails), for the phone numbers they give.
 */
type EmailBooking = {
  reference: string;
  startsAt: Date;
  feeCents: number;
  currency: string;
  patientName: string;
  patientEmail: string;
  doctor: { name: string; specialty: string; timeZone: string };
};

function layout(site: SiteDetails, heading: string, paragraphs: string[], link?: { href: string; label: string }) {
  const body = paragraphs.map((text) => `<p style="margin:0 0 16px">${text}</p>`).join("");
  const button = link
    ? `<p style="margin:24px 0"><a href="${link.href}" style="background:#0f1419;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:500">${escapeHtml(link.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;color:#0f1419;line-height:1.5;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px;font-weight:500">${escapeHtml(heading)}</h1>${body}${button}
<p style="margin:24px 0 0;padding:16px;background:#fef3f2;color:#b42318;border-radius:12px;font-size:14px"><strong>Online consultations are not for emergencies.</strong> If you need urgent help, call ${escapeHtml(site.contact.publicEmergency.label)} or our 24-hour emergency line on ${escapeHtml(site.contact.emergencyPhone.label)}.</p>
</body></html>`;
}

const emergencyLine = (site: SiteDetails) =>
  `Online consultations are not for emergencies. If you need urgent help, call ${site.contact.publicEmergency.label} or ${site.contact.emergencyPhone.label}.`;

function details(booking: EmailBooking) {
  const when = formatSlot(booking.startsAt, booking.doctor.timeZone);
  return { when, fee: formatPrice(booking.feeCents, booking.currency) };
}

/**
 * Sent once Paystack has confirmed payment. `bookingUrl` is the booking's page in the patient's
 * account (sign-in required), so the email carries no bearer link.
 */
export async function sendConfirmationEmail(mailer: Mailer, site: SiteDetails, booking: EmailBooking, bookingUrl: string) {
  const { when, fee } = details(booking);
  const name = escapeHtml(booking.patientName);
  const doctor = escapeHtml(booking.doctor.name);
  const subject = `Your video consultation with ${booking.doctor.name} is confirmed`;

  await mailer.send({
    from: siteConfig.email.from,
    to: { name: booking.patientName, email: booking.patientEmail },
    subject,
    text: [
      `Hello ${booking.patientName},`,
      "",
      `We’ve received your payment of ${fee}. Your video consultation with ${booking.doctor.name} (${booking.doctor.specialty}) is confirmed for ${when}.`,
      `Reference: ${booking.reference}. Paystack emails your payment receipt separately.`,
      "",
      `View or cancel your booking (sign in to your account): ${bookingUrl}`,
      `You can cancel online until ${siteConfig.booking.cancelUntilHours} hours before the start; we’ll refund your payment.`,
      "",
      emergencyLine(site),
    ].join("\n"),
    html: layout(
      site,
      "Your consultation is confirmed",
      [
        `Hello ${name},`,
        `We’ve received your payment of ${fee}. Your video consultation with <strong>${doctor}</strong> (${escapeHtml(booking.doctor.specialty)}) is confirmed for <strong>${escapeHtml(when)}</strong>.`,
        `Reference: <strong>${booking.reference}</strong>. Paystack emails your payment receipt separately.`,
        `You can cancel online until ${siteConfig.booking.cancelUntilHours} hours before the start, and we’ll refund your payment. Sign in to your account to view or cancel the booking.`,
      ],
      { href: bookingUrl, label: "View your booking" },
    ),
  });
}

/** `refundDue`: the booking was paid, so tell the patient a refund is on its way. */
export async function sendCancellationEmail(mailer: Mailer, site: SiteDetails, booking: EmailBooking, { refundDue = false }: { refundDue?: boolean } = {}) {
  const { when, fee } = details(booking);
  const refund = refundDue
    ? `We’ll refund your payment of ${fee} to the card or account you paid with, usually within ${siteConfig.booking.refundBusinessDays} business days.`
    : null;
  await mailer.send({
    from: siteConfig.email.from,
    to: { name: booking.patientName, email: booking.patientEmail },
    subject: `Your consultation on ${when} has been cancelled`,
    text: [
      `Hello ${booking.patientName},`,
      "",
      `Your video consultation with ${booking.doctor.name} on ${when} (reference ${booking.reference}) has been cancelled.`,
      ...(refund ? [refund] : []),
      `You can book another time at any point. Questions? Call us on ${site.contact.phone.label}.`,
    ].join("\n"),
    html: layout(site, "Your consultation has been cancelled", [
      `Hello ${escapeHtml(booking.patientName)},`,
      `Your video consultation with <strong>${escapeHtml(booking.doctor.name)}</strong> on ${escapeHtml(when)} (reference ${booking.reference}) has been cancelled.`,
      ...(refund ? [refund] : []),
      `You can book another time at any point. Questions? Call us on ${escapeHtml(site.contact.phone.label)}.`,
    ]),
  });
}

/**
 * Sent the first time the doctor saves a summary of the consultation. It says only that there is
 * one: the summary and plan are never emailed. `bookingUrl` is the booking in the patient's
 * account (sign-in required).
 */
export async function sendNoteAddedEmail(mailer: Mailer, site: SiteDetails, booking: EmailBooking, bookingUrl: string) {
  const when = formatSlot(booking.startsAt, booking.doctor.timeZone);
  await mailer.send({
    from: siteConfig.email.from,
    to: { name: booking.patientName, email: booking.patientEmail },
    subject: `${booking.doctor.name} added a summary of your consultation`,
    text: [
      `Hello ${booking.patientName},`,
      "",
      `${booking.doctor.name} has added a summary of your video consultation on ${when} (reference ${booking.reference}): what you discussed and the plan.`,
      "",
      `Sign in to your account to read it: ${bookingUrl}`,
      "",
      emergencyLine(site),
    ].join("\n"),
    html: layout(
      site,
      "Your consultation summary is ready",
      [
        `Hello ${escapeHtml(booking.patientName)},`,
        `<strong>${escapeHtml(booking.doctor.name)}</strong> has added a summary of your video consultation on ${escapeHtml(when)} (reference ${booking.reference}): what you discussed and the plan.`,
        "For your privacy, we don’t send it by email. Sign in to your account to read it.",
      ],
      { href: bookingUrl, label: "Read the summary" },
    ),
  });
}
