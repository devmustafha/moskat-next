import "server-only";
import { after } from "next/server";
import { isRateLimited } from "@/lib/booking/rate-limit";
import { safeErrorSummary } from "@/lib/db/errors";
import { runWithDb } from "@/lib/db/server";
import { createMailer } from "@/lib/email/resend";
import { siteUrl } from "@/lib/origin";
import { siteConfig } from "@/lib/site";
import { emailSite } from "@/lib/site-details";
import { readSiteDetails } from "@/lib/site-details-queries";
import { passwordChangedEmail, passwordResetEmail } from "./account-emails";
import type { PasswordResetHooks } from "./auth";

/**
 * Sends password reset emails for Better Auth (wired in lib/auth/session.ts).
 *
 * - The link is our own page with the token after "#" (/reset-password#token=…): a fragment is
 *   never sent to the server, so it stays out of Vercel's request logs and Referer headers.
 * - Sending runs after the response (Next's `after`), so "send a link" answers as fast for an
 *   unknown email as for a known one, and the answer doesn't reveal who has an account.
 * - At most `passwordResetEmailsPerHour` emails per account; more requests send nothing.
 * - Logs the user id and an error summary only, never the email address or the link.
 */

const HOUR = 60 * 60 * 1000;

/** The hospital's name and contact email for the message, and the sender (named after the hospital). */
async function sender() {
  const site = emailSite(await runWithDb(readSiteDetails));
  return { site, from: { name: site.name, email: siteConfig.email.from.email } };
}

function inBackground(label: string, userId: string, task: () => Promise<void>) {
  after(async () => {
    try {
      await task();
    } catch (error) {
      console.error(`${label} failed for user ${userId}: ${safeErrorSummary(error)}`);
    }
  });
}

export const passwordResetHooks: PasswordResetHooks = {
  sendLink(user, token) {
    inBackground("password reset email", user.id, async () => {
      const limited = await runWithDb((db) => isRateLimited(db, `password-reset:${user.id}`, siteConfig.auth.passwordResetEmailsPerHour, Date.now(), HOUR));
      if (limited) return void console.warn(`password reset email skipped for user ${user.id}: hourly limit reached`);
      const url = siteUrl(`/reset-password#token=${encodeURIComponent(token)}`);
      const { site, from } = await sender();
      const email = passwordResetEmail({ site, name: user.name, url, minutes: siteConfig.auth.passwordResetMinutes });
      await createMailer().send({ from, to: { name: user.name, email: user.email }, ...email });
    });
  },

  notifyChanged(user) {
    inBackground("password changed email", user.id, async () => {
      const { site, from } = await sender();
      const email = passwordChangedEmail({ site, name: user.name, resetUrl: siteUrl("/forgot-password") });
      await createMailer().send({ from, to: { name: user.name, email: user.email }, ...email });
    });
  },
};
