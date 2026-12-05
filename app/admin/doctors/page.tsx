import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminNotice } from "@/components/admin/admin-notice";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { type AdminDoctor, listAdminDoctors } from "@/lib/admin/queries";
import { parseCount, removalNotice } from "@/lib/admin/removal";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/server";
import { siteConfig } from "@/lib/site";
import {
  createDoctorAccountAction,
  removeDoctorAction,
  resendDoctorInviteAction,
  restoreDoctorAction,
  setDoctorAccountBlockedAction,
} from "../actions";

export const metadata: Metadata = {
  title: "Doctors",
  robots: { index: false, follow: false },
};

const { inviteDays } = siteConfig.auth;

type Props = {
  searchParams: Promise<{
    notice?: string;
    doctor?: string;
    cancelled?: string;
    refunds?: string;
    unemailed?: string;
    blocked?: string;
    unblocked?: string;
  }>;
};

/** The banner after removing or restoring a doctor: the name comes from the database, only counts from the URL. */
function changeNotice(params: Awaited<Props["searchParams"]>, doctors: AdminDoctor[]) {
  const doctor = doctors.find((d) => String(d.id) === params.doctor);
  if (!doctor) return null;
  if (params.notice === "removed" && !doctor.isActive) {
    const notice = removalNotice(doctor.name, {
      cancelled: parseCount(params.cancelled),
      refunds: parseCount(params.refunds),
      unemailed: parseCount(params.unemailed),
      blocked: params.blocked === "1",
    });
    return { tone: notice.warning ? ("warning" as const) : ("success" as const), text: notice.text };
  }
  if (params.notice === "restored" && doctor.isActive) {
    const account = params.unblocked === "1" ? " Their account is unblocked." : "";
    return { tone: "success" as const, text: `${doctor.name} is back on the site and can be booked again.${account} Bookings cancelled when they were removed stay cancelled.` };
  }
  return null;
}

/** Remove (with what it will cancel spelled out) or restore. */
function RemoveOrRestore({ doctor }: { doctor: AdminDoctor }) {
  if (!doctor.isActive) {
    return (
      <ActionForm
        action={restoreDoctorAction}
        submitLabel="Restore to the site"
        pendingLabel="Restoring…"
        confirm={`Put ${doctor.name} back on the site${doctor.account?.banned ? " and unblock their account" : ""}?`}
        variant="outline"
      >
        <input type="hidden" name="doctorId" value={doctor.id} />
      </ActionForm>
    );
  }
  if (doctor.inProgress) {
    return <p className="text-caption text-ink-muted">A consultation with {doctor.name} is in progress. You can remove them once it has ended.</p>;
  }
  const bookings =
    doctor.upcomingBookings === 0
      ? ""
      : `, cancel their ${doctor.upcomingBookings === 1 ? "upcoming booking" : `${doctor.upcomingBookings} upcoming bookings`} (patients are emailed; paid ones are flagged for refund)`;
  const account = doctor.account && !doctor.account.banned ? " and block their account" : "";
  return (
    <ActionForm
      action={removeDoctorAction}
      submitLabel="Remove from hospital"
      pendingLabel="Removing…"
      confirm={`Take ${doctor.name} off the site${bookings}${account}?`}
      variant="outline"
    >
      <input type="hidden" name="doctorId" value={doctor.id} />
    </ActionForm>
  );
}

export default async function AdminDoctorsPage({ searchParams }: Props) {
  const admin = await requireAdmin("/admin/doctors");
  const doctors = await listAdminDoctors(await getDb(), admin);
  const params = await searchParams;
  const invited = params.notice === "invited" || params.notice === "invite-failed" ? doctors.find((doctor) => String(doctor.id) === params.doctor) : undefined;
  const change = changeNotice(params, doctors);

  return (
    <>
      <PageHeader
        title="Doctors"
        description="Add doctors and edit their profiles, and give each one a sign-in account: they then see their own schedule, consultation queue and patients, and nothing else. Removing a doctor takes them off the site and cancels their upcoming bookings; you can restore them later."
      />
      <AdminNav current="/admin/doctors" />
      {change && <AdminNotice tone={change.tone}>{change.text}</AdminNotice>}
      {invited?.account &&
        (params.notice === "invited" ? (
          <AdminNotice>
            Account created for {invited.name}. We’ve emailed {invited.account.email} a link to set their password; it works for{" "}
            {inviteDays} days.
          </AdminNotice>
        ) : (
          <AdminNotice tone="warning">
            Account created for {invited.name} ({invited.account.email}), but the invite email couldn’t be sent. Use Resend invite below.
          </AdminNotice>
        ))}
      <Container className="grid gap-6 pb-section">
        <ButtonLink href="/admin/doctors/new" className="justify-between sm:w-fit">
          Add a doctor
        </ButtonLink>
        <ul className="divide-y rounded-card border border-line">
          {doctors.map((doctor) => (
            <li key={doctor.id} id={`doctor-${doctor.id}`} className="grid scroll-mt-24 gap-4 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:px-6">
              <div className="grid content-start gap-1 text-small">
                {doctor.isActive ? (
                  <Link href={`/doctors/${doctor.slug}`} className="link text-h4">
                    {doctor.name}
                  </Link>
                ) : (
                  <span className="text-h4 text-ink-muted">{doctor.name}</span>
                )}
                <span className="text-ink-muted">
                  {doctor.specialty} · {doctor.department} ·{" "}
                  <Link href={`/admin/doctors/${doctor.id}`} className="link">
                    Edit profile
                  </Link>
                </span>
                {!doctor.isActive && (
                  <span className="mt-1 inline-flex w-fit rounded-full bg-alert-soft px-2.5 py-1 text-caption font-medium text-alert">Removed from the site</span>
                )}
                {doctor.isActive && doctor.upcomingBookings > 0 && (
                  <span className="text-caption text-ink-muted">
                    {doctor.upcomingBookings === 1 ? "1 upcoming booking" : `${doctor.upcomingBookings} upcoming bookings`}
                  </span>
                )}
                {!doctor.isActive && doctor.upcomingBookings > 0 && (
                  <span className="text-caption font-medium text-alert">
                    Still has {doctor.upcomingBookings === 1 ? "an upcoming booking" : `${doctor.upcomingBookings} upcoming bookings`}: cancel{" "}
                    {doctor.upcomingBookings === 1 ? "it" : "them"} on{" "}
                    <Link href="/admin/bookings" className="link">
                      Bookings
                    </Link>
                    .
                  </span>
                )}
                <div className="mt-3">
                  <RemoveOrRestore doctor={doctor} />
                </div>
              </div>

              {doctor.account ? (
                <div className="grid content-start gap-3 text-small">
                  <p>
                    Account: <span className="font-medium">{doctor.account.email}</span>
                    {doctor.account.banned && <span className="ml-2 text-alert">Blocked</span>}
                  </p>
                  {doctor.account.banned && doctor.isActive && (
                    <p className="text-caption text-ink-muted">
                      Hidden from the site and not bookable while blocked. Bookings already made are kept.
                    </p>
                  )}
                  <ActionForm
                    action={setDoctorAccountBlockedAction}
                    submitLabel={doctor.account.banned ? "Unblock account" : "Block account"}
                    confirm={doctor.account.banned ? undefined : "Block and sign the doctor out? They’re hidden from the site until you unblock them."}
                    variant="outline"
                  >
                    <input type="hidden" name="doctorId" value={doctor.id} />
                    <input type="hidden" name="ban" value={doctor.account.banned ? "false" : "true"} />
                  </ActionForm>
                  {!doctor.account.banned && (
                    <ActionForm
                      action={resendDoctorInviteAction}
                      submitLabel="Resend invite"
                      pendingLabel="Sending…"
                      confirm="Email a new link to set the password? Earlier links stop working."
                      variant="outline"
                    >
                      <input type="hidden" name="doctorId" value={doctor.id} />
                    </ActionForm>
                  )}
                </div>
              ) : (
                <details className="text-small">
                  <summary className="cursor-pointer font-medium">Create sign-in account</summary>
                  <ActionForm action={createDoctorAccountAction} submitLabel="Create account and invite" pendingLabel="Creating…" className="mt-4">
                    <input type="hidden" name="doctorId" value={doctor.id} />
                    <label className="grid gap-2 text-caption font-medium sm:max-w-sm">
                      Doctor’s email
                      <input name="email" type="email" required maxLength={254} autoComplete="off" className="field" />
                      <span className="font-normal text-ink-muted">
                        We email them a link to set their own password (it works for {inviteDays} days). You never see or send a password.
                      </span>
                    </label>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Container>
    </>
  );
}
