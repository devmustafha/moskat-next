import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand } from "@/components/shared/cta-band";
import { EmergencyNotice } from "@/components/shared/emergency-notice";
import { ButtonLink } from "@/components/ui/button";
import { Section } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeading } from "@/components/ui/section-heading";
import { getCatalogueStats, listDepartments, listDoctors } from "@/lib/db/queries";
import { formatPrice } from "@/lib/format";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Video consultation fees for each doctor, paid online when you book.",
};

const { cancelUntilHours, refundBusinessDays } = siteConfig.booking;

/** How paying for a video consultation works. Built from siteConfig, so the hours and days can't drift. */
const paymentTerms = [
  {
    title: "Pay online when you book",
    text: "Pay securely through Paystack when you choose your time. Your consultation is confirmed straight away.",
  },
  {
    title: "Full refunds",
    text: `Cancel online up to ${cancelUntilHours} hours before your consultation and we refund you in full. If the hospital has to cancel, we refund you in full too, usually within ${refundBusinessDays} business days.`,
  },
  {
    title: "The price you see is the price you pay",
    text: "The fee shown when you book is the fee you pay, even if the doctor’s fee changes later.",
  },
];

export default async function PricingPage() {
  const [doctors, departments, stats] = await Promise.all([listDoctors(), listDepartments(), getCatalogueStats()]);
  const departmentName = new Map(departments.map((department) => [department.slug, department.name]));
  const byFee = [...doctors].sort(
    (a, b) => a.consultationFeeCents - b.consultationFeeCents || a.name.localeCompare(b.name),
  );

  return (
    <>
      <PageHeader
        eyebrow="Pricing"
        title={
          <>
            Clear prices, <span className="text-ink-subtle">agreed before anything happens.</span>
          </>
        }
        description={`Video consultations from ${formatPrice(stats.lowestFeeCents)}. Each doctor’s fee is shown below and on their profile, and you pay it online when you book.`}
      >
        <EmergencyNotice />
      </PageHeader>

      <Section tone="surface" aria-labelledby="video-title">
        <SectionHeading
          id="video-title"
          title="Video consultations"
          description="Each doctor sets their own fee, shown here and on their profile. You pay online through Paystack when you book, and your booking is confirmed straight away."
          action={<ButtonLink href="/doctors">Find a doctor</ButtonLink>}
        />
        <div className="mt-12 overflow-x-auto rounded-card border bg-canvas md:mt-16">
          <table className="w-full text-left text-small sm:min-w-[36rem]">
            <caption className="sr-only">Video consultation fees by doctor</caption>
            <thead className="border-b text-caption text-ink-muted">
              <tr>
                <th scope="col" className="px-5 py-4 font-medium md:px-7">Doctor</th>
                <th scope="col" className="hidden px-5 py-4 font-medium sm:table-cell">Department</th>
                <th scope="col" className="hidden px-5 py-4 font-medium sm:table-cell">Length</th>
                <th scope="col" className="px-5 py-4 text-right font-medium md:px-7">Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {byFee.map((doctor) => (
                <tr key={doctor.slug}>
                  <th scope="row" className="px-5 py-4 font-medium md:px-7">
                    <Link href={`/doctors/${doctor.slug}`} className="link">
                      {doctor.name}
                    </Link>
                    <span className="block font-normal text-ink-muted">{doctor.specialty}</span>
                  </th>
                  <td className="hidden px-5 py-4 text-ink-muted sm:table-cell">{departmentName.get(doctor.department)}</td>
                  <td className="hidden px-5 py-4 text-ink-muted sm:table-cell">{doctor.consultationMinutes} min</td>
                  <td className="px-5 py-4 text-right text-h4 font-normal md:px-7">{formatPrice(doctor.consultationFeeCents, doctor.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="mt-12 grid gap-8 md:mt-16 md:grid-cols-3">
          {paymentTerms.map((term) => (
            <li key={term.title}>
              <h3 className="text-h4">{term.title}</h3>
              <p className="mt-2 text-small text-ink-muted">{term.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <CtaBand />
    </>
  );
}
