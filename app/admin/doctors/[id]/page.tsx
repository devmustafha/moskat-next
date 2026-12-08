import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminNotice } from "@/components/admin/admin-notice";
import { DoctorProfileForm } from "@/components/admin/doctor-profile-form";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { findLinkedAccount, getAdminDoctorProfile, listDepartmentOptions } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/server";
import { updateDoctorProfileAction } from "../../actions";

export const metadata: Metadata = {
  title: "Doctor profile",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

/** Edit one doctor profile. Accounts, invites, blocking and removal stay on the Doctors list. */
export default async function AdminDoctorProfilePage({ params, searchParams }: Props) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/doctors/${encodeURIComponent(id)}`);
  const doctorId = /^\d{1,9}$/.test(id) ? Number(id) : null;
  if (!doctorId) notFound();

  const db = await getDb();
  const [profile, departments, account] = await Promise.all([
    getAdminDoctorProfile(db, admin, doctorId),
    listDepartmentOptions(db, admin),
    findLinkedAccount(db, admin, doctorId),
  ]);
  if (!profile) notFound();
  const { notice } = await searchParams;

  return (
    <>
      <PageHeader
        title={profile.name}
        breadcrumbs={[{ label: "Doctors", href: "/admin/doctors" }]}
        description={
          <>
            {profile.isActive ? (
              <>
                Public profile:{" "}
                <Link href={`/doctors/${profile.slug}`} className="link">
                  /doctors/{profile.slug}
                </Link>
                . The address stays the same if you rename the doctor.
              </>
            ) : (
              "Removed from the site. Restore them on the Doctors list."
            )}
          </>
        }
      />
      <AdminNav current="/admin/doctors" />
      {notice === "created" && (
        <AdminNotice>
          {profile.name} has been added.{" "}
          {account ? "" : (
            <>
              Next, create their sign-in account on{" "}
              <Link href={`/admin/doctors#doctor-${profile.id}`} className="link">
                Doctors
              </Link>
              : we’ll email them a link to set their password.
            </>
          )}
        </AdminNotice>
      )}
      <Container className="pb-section">
        <Card className="max-w-4xl">
          <DoctorProfileForm action={updateDoctorProfileAction} departments={departments} profile={profile} submitLabel="Save profile" />
        </Card>
      </Container>
    </>
  );
}
