import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import type { AdminSession } from "@/lib/auth/session";
import type { Db } from "@/lib/db/client";
import { siteSettings, users } from "@/lib/db/schema";
import { getDb } from "@/lib/db/server";
import { DEFAULT_SITE_DETAILS, readStoredHours, type SiteDetails, type SiteDetailsInput, toSiteDetails } from "@/lib/site-details";

/** The stored details (the defaults if the row is missing), with when and by whom they were last changed. */
export async function readSiteSettings(db: Db): Promise<{ input: SiteDetailsInput; updatedAt: Date | null; updatedByName: string | null }> {
  const [row] = await db
    .select({
      name: siteSettings.name,
      tagline: siteSettings.tagline,
      description: siteSettings.description,
      phone: siteSettings.phone,
      emergencyPhone: siteSettings.emergencyPhone,
      publicEmergencyPhone: siteSettings.publicEmergencyPhone,
      email: siteSettings.email,
      addressLine1: siteSettings.addressLine1,
      addressLine2: siteSettings.addressLine2,
      hours: siteSettings.hours,
      travelByCar: siteSettings.travelByCar,
      travelByBus: siteSettings.travelByBus,
      accessibility: siteSettings.accessibility,
      updatedAt: siteSettings.updatedAt,
      updatedByName: users.name,
    })
    .from(siteSettings)
    .leftJoin(users, eq(users.id, siteSettings.updatedBy))
    .where(eq(siteSettings.id, 1))
    .limit(1);
  if (!row) return { input: DEFAULT_SITE_DETAILS, updatedAt: null, updatedByName: null };
  const { updatedAt, updatedByName, hours, ...rest } = row;
  return { input: { ...rest, hours: readStoredHours(hours) }, updatedAt, updatedByName };
}

/** The site's details on this connection (server actions, emails). */
export async function readSiteDetails(db: Db): Promise<SiteDetails> {
  return toSiteDetails((await readSiteSettings(db)).input);
}

/** The site's details for pages and layouts: read once per request. */
export const getSiteDetails = cache(async (): Promise<SiteDetails> => readSiteDetails(await getDb()));

/** Save the details an admin entered (already checked with `siteDetailsSchema`). */
export async function updateSiteDetails(db: Db, admin: AdminSession, input: SiteDetailsInput) {
  const updated = await db
    .update(siteSettings)
    .set({ ...input, updatedAt: new Date(), updatedBy: admin.id })
    .where(eq(siteSettings.id, 1))
    .returning({ id: siteSettings.id });
  return updated.length === 1;
}
