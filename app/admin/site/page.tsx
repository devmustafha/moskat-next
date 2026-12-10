import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { SiteDetailsForm } from "@/components/admin/site-details-form";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/server";
import { siteConfig } from "@/lib/site";
import { mapLinks } from "@/lib/site-details";
import { readSiteSettings } from "@/lib/site-details-queries";

export const metadata: Metadata = {
  title: "Site details",
  robots: { index: false, follow: false },
};

export default async function AdminSitePage() {
  await requireAdmin("/admin/site");
  const { input, updatedAt, updatedByName } = await readSiteSettings(await getDb());
  const { directionsHref } = mapLinks([input.addressLine1, input.addressLine2]);
  const updated = updatedAt
    ? new Intl.DateTimeFormat(siteConfig.locale, { dateStyle: "medium", timeStyle: "short", timeZone: siteConfig.timeZone }).format(updatedAt)
    : null;

  return (
    <>
      <PageHeader
        title="Site details"
        description="The hospital’s name, phone numbers, email, address, opening hours and travel information, as every page and email shows them. Changes show on the site as soon as you save."
      />
      <AdminNav current="/admin/site" />
      <Container className="grid gap-6 pb-section">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-ink-muted">
          {updated && (
            <span>
              Last saved {updated}
              {updatedByName ? ` by ${updatedByName}` : ""}.
            </span>
          )}
          <a href={directionsHref} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 font-medium">
            Check the saved address on Google Maps
            <ArrowUpRight aria-hidden="true" className="size-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
        <SiteDetailsForm details={input} />
      </Container>
    </>
  );
}
