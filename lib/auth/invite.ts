import "server-only";
import type { Db } from "@/lib/db/client";
import { createMailer } from "@/lib/email/resend";
import { siteUrl } from "@/lib/origin";
import { siteConfig } from "@/lib/site";
import { emailSite } from "@/lib/site-details";
import { readSiteDetails } from "@/lib/site-details-queries";
import { doctorInviteEmail } from "./account-emails";
import { createInviteToken } from "./invite-token";

/**
 * Doctor invites: a link to set the password of an account an admin created (with a random
 * password nobody knows). The token is a long-lived password-reset token (./invite-token.ts).
 *
 * The link is /set-password#token=…: the fragment never reaches the server or its logs. Callers log
 * the user id only, never the email address or the link.
 */

/** Create an invite and email it. Throws if the email can't be sent (the caller says so). */
export async function sendDoctorInvite(db: Db, user: { id: string; name: string; email: string }, now = new Date()) {
  const token = await createInviteToken(db, user.id, now);
  const url = siteUrl(`/set-password#token=${encodeURIComponent(token)}`);
  const site = emailSite(await readSiteDetails(db));
  const email = doctorInviteEmail({ site, name: user.name, email: user.email, url, days: siteConfig.auth.inviteDays });
  await createMailer().send({
    from: { name: site.name, email: siteConfig.email.from.email },
    to: { name: user.name, email: user.email },
    ...email,
  });
}
