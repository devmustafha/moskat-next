import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { verifications } from "@/lib/db/auth-schema";
import type { Db } from "@/lib/db/client";
import { siteConfig } from "@/lib/site";

/**
 * Doctor invite tokens (sent by lib/auth/invite.ts; also used by `npm run auth:check`, which is why
 * this module isn't server-only). An invite is a Better Auth password-reset token with a longer
 * life (`siteConfig.auth.inviteDays`), stored the way Better Auth stores reset tokens
 * (`verification.storeIdentifier: "hashed"`: base64url(SHA-256("reset-password:" + token)),
 * value = the user id), so /api/auth/reset-password accepts it and applies the same password rules.
 */

const DAY = 24 * 60 * 60 * 1000;

/** The stored identifier for a reset token (Better Auth's hashed storage). */
export function resetIdentifier(token: string) {
  return createHash("sha256").update(`reset-password:${token}`).digest("base64url");
}

/**
 * A new invite token for the user. Earlier invites (and any pending reset links) stop working, so
 * only the latest email's link does.
 */
export async function createInviteToken(db: Db, userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx.delete(verifications).where(eq(verifications.value, userId));
    await tx.insert(verifications).values({
      identifier: resetIdentifier(token),
      value: userId,
      expiresAt: new Date(now.getTime() + siteConfig.auth.inviteDays * DAY),
    });
  });
  return token;
}
