import { escapeHtml } from "@/lib/email/html";

/**
 * Account emails (password reset, password changed). Pure, so they're unit-tested; sent by
 * lib/auth/password-reset.ts. They hold the person's name and a link, nothing about bookings.
 */

export type AccountEmail = { subject: string; text: string; html: string };

/** The hospital's name and contact email (lib/site-details.ts SiteDetails). */
export type EmailSite = { name: string; email: string };

function page(heading: string, paragraphs: string[], button?: { href: string; label: string }) {
  const body = paragraphs.map((text) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`).join("");
  const link = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="background:#0f1419;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:500">${escapeHtml(button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;color:#0f1419;line-height:1.5;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px;font-weight:500">${escapeHtml(heading)}</h1>${body}${link}
</body></html>`;
}

/** The link to choose a new password. `url` carries the token after "#", so it never reaches server logs. */
export function passwordResetEmail({ site, name, url, minutes }: { site: EmailSite; name: string; url: string; minutes: number }): AccountEmail {
  const subject = `Reset your ${site.name} password`;
  const paragraphs = [
    `Hello ${name},`,
    `We received a request to reset the password for your ${site.name} account. Use the link below to choose a new one. It works once, for ${minutes} minutes.`,
    "If you didn’t ask for this, you can ignore this email: your password stays the same.",
  ];
  return {
    subject,
    text: [...paragraphs.slice(0, 2), "", `Choose a new password: ${url}`, "", paragraphs[2]].join("\n"),
    html: page("Reset your password", paragraphs, { href: url, label: "Choose a new password" }),
  };
}

/** Sent after a reset, so someone who didn't ask for it finds out. */
export function passwordChangedEmail({ site, name, resetUrl }: { site: EmailSite; name: string; resetUrl: string }): AccountEmail {
  const subject = `Your ${site.name} password was changed`;
  const paragraphs = [
    `Hello ${name},`,
    `The password for your ${site.name} account was just changed, and you’ve been signed out everywhere.`,
    `If this wasn’t you, reset your password now and contact the hospital: ${site.email}.`,
  ];
  return {
    subject,
    text: [...paragraphs, "", `Reset your password: ${resetUrl}`].join("\n"),
    html: page("Your password was changed", paragraphs, { href: resetUrl, label: "Reset your password" }),
  };
}

/**
 * A new doctor's invite: a link to set the password for the account the hospital created. `url`
 * carries the token after "#", like the reset link. Never contains a password.
 */
export function doctorInviteEmail({ site, name, email, url, days }: { site: EmailSite; name: string; email: string; url: string; days: number }): AccountEmail {
  const subject = `Set up your ${site.name} doctor account`;
  const paragraphs = [
    `Hello ${name},`,
    `${site.name} has created a doctor account for you. Your sign-in email is ${email}. Use the link below to choose your password. It works once, for ${days} days.`,
    "After that, sign in to see your consultation queue, set your weekly hours and edit your profile.",
    `If you weren’t expecting this, you can ignore this email, or contact the hospital: ${site.email}.`,
  ];
  return {
    subject,
    text: [...paragraphs.slice(0, 2), "", `Choose your password: ${url}`, "", ...paragraphs.slice(2)].join("\n"),
    html: page("Set up your doctor account", paragraphs, { href: url, label: "Choose your password" }),
  };
}
