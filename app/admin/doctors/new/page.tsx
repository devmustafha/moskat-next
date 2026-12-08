import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { DoctorProfileForm } from "@/components/admin/doctor-profile-form";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/ui/page-header";
import { listDepartmentOptions } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/server";
import { createDoctorProfileAction } from "../../actions";

export const metadata: Metadata = {
  title: "Add a doctor",
  robots: { index: false, follow: false },
};

/** A new doctor profile. Next, on its page, the admin creates the doctor's account and invites them. */
export default async function NewDoctorPage() {
  const admin = await requireAdmin("/admin/doctors/new");
  const departments = await listDepartmentOptions(await getDb(), admin);

  return (
    <>
      <PageHeader
        title="Add a doctor"
        breadcrumbs={[{ label: "Doctors", href: "/admin/doctors" }]}
        description="The profile appears in the doctor directory straight away, with the doctor’s initials until a photo is added. Patients can book once the doctor has an account and has set their weekly hours."
      />
      <AdminNav current="/admin/doctors" />
      <Container className="pb-section">
        <Card className="max-w-4xl">
          <DoctorProfileForm action={createDoctorProfileAction} departments={departments} submitLabel="Add doctor" />
        </Card>
      </Container>
    </>
  );
}
