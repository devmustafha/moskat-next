import { type ActionState, ActionForm } from "@/components/admin/action-form";
import type { AdminDoctorProfile, DepartmentOption } from "@/lib/admin/queries";
import { DOCTOR_NAME_MAX } from "@/lib/admin/doctor-profile";
import { linesToText, PROFILE_LIMITS, paragraphsToText } from "@/lib/doctor/profile";
import { centsToAmount } from "@/lib/money";
import { siteConfig } from "@/lib/site";

type DoctorProfileFormProps = {
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  departments: DepartmentOption[];
  /** The profile being edited; omitted for a new one. */
  profile?: AdminDoctorProfile;
  submitLabel: string;
};

const hint = "font-normal text-ink-muted";

/**
 * A doctor profile as the hospital sets it: name, specialty and department (which the doctor can't
 * change), the fee, and a starting point for the text the doctor can edit later themselves.
 */
export function DoctorProfileForm({ action, departments, profile, submitLabel }: DoctorProfileFormProps) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="gap-5">
      {profile && <input type="hidden" name="doctorId" value={profile.id} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid content-start gap-2 text-caption font-medium">
          Name
          <input name="name" required minLength={2} maxLength={DOCTOR_NAME_MAX} defaultValue={profile?.name} autoComplete="off" className="field" />
          <span className={hint}>As patients see it, e.g. Dr. Ada Okafor.</span>
        </label>
        <label className="grid content-start gap-2 text-caption font-medium">
          Specialty
          <input name="specialty" required minLength={2} maxLength={DOCTOR_NAME_MAX} defaultValue={profile?.specialty} className="field" />
          <span className={hint}>e.g. Cardiologist.</span>
        </label>
        <label className="grid content-start gap-2 text-caption font-medium">
          Department
          <select name="departmentId" required defaultValue={profile?.departmentId ?? ""} className="field">
            <option value="" disabled>
              Choose a department
            </option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
                {department.isActive ? "" : " (not listed)"}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid content-start gap-2 text-caption font-medium">
            Years of experience
            <input
              name="yearsExperience"
              type="number"
              min={0}
              max={PROFILE_LIMITS.maxYears}
              step={1}
              required
              defaultValue={profile?.yearsExperience}
              className="field"
            />
          </label>
          <label className="grid content-start gap-2 text-caption font-medium">
            Fee ({profile?.currency ?? siteConfig.currency})
            <input
              name="fee"
              inputMode="decimal"
              required
              defaultValue={profile ? centsToAmount(profile.consultationFeeCents) : undefined}
              className="field"
            />
          </label>
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <label className="grid content-start gap-2 text-caption font-medium">
          Languages
          <textarea name="languages" rows={3} required defaultValue={profile ? linesToText(profile.languages) : "English"} className="field" />
          <span className={hint}>One per line.</span>
        </label>
        <label className="grid content-start gap-2 text-caption font-medium">
          Qualifications
          <textarea name="qualifications" rows={3} defaultValue={profile ? linesToText(profile.qualifications) : undefined} className="field" />
          <span className={hint}>One per line. Optional.</span>
        </label>
        <label className="grid content-start gap-2 text-caption font-medium">
          Clinical interests
          <textarea name="interests" rows={3} defaultValue={profile ? linesToText(profile.interests) : undefined} className="field" />
          <span className={hint}>One per line. Optional.</span>
        </label>
      </div>
      <label className="grid gap-2 text-caption font-medium">
        Biography
        <textarea name="bio" rows={5} defaultValue={profile ? paragraphsToText(profile.bio) : undefined} className="field" />
        <span className={hint}>
          Optional. Up to {PROFILE_LIMITS.paragraphs} paragraphs, with a blank line between them. The doctor can edit the languages,
          qualifications, interests, biography and fee themselves once they have an account.
        </span>
      </label>
    </ActionForm>
  );
}
