import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { BookingStatusBadge } from "@/components/bookings/booking-status";
import { ChatTranscript } from "@/components/consultation/chat-transcript";
import { ConsultationFiles } from "@/components/consultation/consultation-files";
import { NoteView } from "@/components/consultation/note-view";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { requireDoctor } from "@/lib/auth/session";
import { fileWindow } from "@/lib/consultation/files";
import { NOTE_MAX_LENGTH, noteEditDeadline, noteWindow } from "@/lib/consultation/notes";
import { getDb } from "@/lib/db/server";
import { getDoctorConsultation } from "@/lib/doctor/queries";
import { formatSlot, formatTime } from "@/lib/format";
import { siteConfig } from "@/lib/site";
import { saveConsultationNoteAction } from "../../actions";

export const metadata: Metadata = {
  title: "Consultation summary",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ id: string }> };

const hint = "font-normal text-ink-muted";

/**
 * One of the signed-in doctor's consultations, where they write its summary for the patient.
 * Another doctor's booking is a 404, the same as one that doesn't exist.
 */
export default async function DoctorConsultationPage({ params }: Props) {
  const { id } = await params;
  const doctor = await requireDoctor(`/doctor/consultations/${encodeURIComponent(id)}`);
  const consultation = await getDoctorConsultation(await getDb(), doctor, id);
  if (!consultation) notFound();

  const { note, timeZone } = consultation;
  const now = new Date();
  const state = noteWindow(consultation, now);
  const filesOpen = fileWindow(consultation, now) === "open";
  const deadline = noteEditDeadline(consultation);
  const { noteEditDays } = siteConfig.consultation;

  return (
    <>
      <PageHeader
        eyebrow={`Booking ${consultation.reference}`}
        breadcrumbs={[{ label: "Past consultations", href: "/doctor/consultations" }]}
        title={
          <>
            Consultation summary{" "}
            <span className="text-ink-subtle">
              {consultation.patientName ? `for ${consultation.patientName}.` : "."}
            </span>
          </>
        }
        description={`${formatSlot(consultation.startsAt, timeZone)}–${formatTime(consultation.endsAt, timeZone)}`}
      />
      <Container className="grid gap-6 pb-section lg:grid-cols-[minmax(0,1fr)_minmax(0,0.5fr)] lg:items-start">
        <Card>
          {state === "open" ? (
            <>
              <h2 className="text-h3">{note ? "Edit the summary" : "Write the summary"}</h2>
              <p className="mt-2 text-small text-ink-muted">
                Your patient reads this in their account, so write it for them, in plain words. We email them that it’s
                there, never what it says. You can edit it until {formatSlot(deadline, timeZone)}.
              </p>
              <ActionForm action={saveConsultationNoteAction} submitLabel="Save summary" className="mt-6 gap-5">
                <input type="hidden" name="bookingId" value={consultation.id} />
                <label className="grid gap-2 text-caption font-medium">
                  What we discussed
                  <textarea
                    name="summary"
                    rows={8}
                    required
                    maxLength={NOTE_MAX_LENGTH}
                    defaultValue={note?.summary}
                    className="field"
                  />
                  <span className={hint}>The reason for the consultation, what you found and what you concluded.</span>
                </label>
                <label className="grid gap-2 text-caption font-medium">
                  Plan and next steps
                  <textarea name="plan" rows={6} required maxLength={NOTE_MAX_LENGTH} defaultValue={note?.plan} className="field" />
                  <span className={hint}>Treatment, advice, tests or referrals, and when to follow up.</span>
                </label>
              </ActionForm>
            </>
          ) : note ? (
            <>
              <h2 className="text-h3">Summary</h2>
              <p className="mt-2 text-small text-ink-muted">
                Locked on {formatSlot(deadline, timeZone)}, {noteEditDays} days after the consultation.
              </p>
              <NoteView note={note} timeZone={timeZone} className="mt-6" />
            </>
          ) : (
            <>
              <h2 className="text-h3">No summary</h2>
              <p className="mt-2 text-small text-ink-muted">
                {state === "not_started"
                  ? "You can write the summary once the consultation has started."
                  : consultation.status === "cancelled" || consultation.status === "no_show"
                    ? "This consultation didn’t take place, so there’s nothing to summarise."
                    : `No summary was written, and summaries can only be added until ${noteEditDays} days after the consultation.`}
              </p>
            </>
          )}
        </Card>
        <Card tone="muted" className="lg:row-span-3">
          <dl className="grid gap-4 text-small">
            <div>
              <dt className="text-ink-muted">Patient</dt>
              <dd className="mt-1 font-medium">
                {consultation.patientName === null ? (
                  <span className="text-ink-muted">Patient details removed</span>
                ) : consultation.patientUserId ? (
                  <Link href={`/doctor/patients/${consultation.patientUserId}`} className="link">
                    {consultation.patientName}
                  </Link>
                ) : (
                  consultation.patientName
                )}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Status</dt>
              <dd className="mt-1">
                <BookingStatusBadge status={consultation.status} />
              </dd>
            </div>
          </dl>
        </Card>
        {(filesOpen || consultation.files.length > 0) && (
          <Card>
            <h2 className="text-h4">Results and images</h2>
            <div className="mt-4">
              <ConsultationFiles
                bookingId={consultation.id}
                viewer="doctor"
                peerName={consultation.patientName ?? "your patient"}
                timeZone={timeZone}
                files={consultation.files}
                canUpload={filesOpen}
              />
            </div>
          </Card>
        )}
        {consultation.messages.length > 0 && (
          <Card>
            <h2 className="text-h4">Messages from the call</h2>
            <ChatTranscript
              messages={consultation.messages}
              viewer="doctor"
              peerName={consultation.patientName ?? "Patient"}
              timeZone={timeZone}
              className="mt-5"
            />
          </Card>
        )}
      </Container>
    </>
  );
}
