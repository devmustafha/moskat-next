import type { Metadata } from "next";
import { ConsultationList } from "@/components/doctor/consultation-list";
import { DoctorNav } from "@/components/doctor/doctor-nav";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { requireDoctor } from "@/lib/auth/session";
import { getDb } from "@/lib/db/server";
import { listPastDoctorConsultations } from "@/lib/doctor/queries";
import { formatTimeZoneName } from "@/lib/format";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Past consultations",
  robots: { index: false, follow: false },
};

/** The signed-in doctor's consultations that have taken place, most recent first, with their summaries. */
export default async function DoctorPastConsultationsPage() {
  const doctor = await requireDoctor("/doctor/consultations");
  const now = new Date();
  const { timeZone, bookings } = await listPastDoctorConsultations(await getDb(), doctor, now);

  return (
    <>
      <PageHeader
        title="Past consultations"
        description={`Most recent first, in ${formatTimeZoneName(timeZone, now)}. Write a summary of each consultation for your patient: you can edit it for ${siteConfig.consultation.noteEditDays} days after the consultation.`}
      />
      <DoctorNav current="/doctor/consultations" />
      <Container className="pb-section">
        {bookings.length === 0 ? (
          <div className="rounded-card border border-dashed border-line-strong p-8 text-center text-small text-ink-muted">
            You haven’t had any consultations yet.
          </div>
        ) : (
          <ConsultationList bookings={bookings} timeZone={timeZone} now={now} />
        )}
      </Container>
    </>
  );
}
