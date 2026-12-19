import { z } from "zod";
import { doctorProfileSchema, doctorRatesSchema, PROFILE_LIMITS, splitParagraphs } from "@/lib/doctor/profile";

/**
 * What a hospital admin sets on a doctor profile: everything the doctor can't change themselves
 * (name, specialty, department), the fee, and a starting point for the text the doctor can edit
 * later on their own Profile page. Pure: no database access.
 */

export const DOCTOR_NAME_MAX = 80;
const SLUG_MAX = 60;

function label(field: string) {
  return z
    .string()
    .trim()
    .min(2, `${field} must be at least 2 characters.`)
    .max(DOCTOR_NAME_MAX, `${field} can be at most ${DOCTOR_NAME_MAX} characters.`);
}

/** The biography, optional here: the doctor can write it once they have an account. */
const optionalBio = z
  .string()
  .max(PROFILE_LIMITS.paragraphs * (PROFILE_LIMITS.paragraphLength + 4))
  .transform(splitParagraphs)
  .pipe(
    z
      .array(z.string().max(PROFILE_LIMITS.paragraphLength, `Each paragraph of the biography can be at most ${PROFILE_LIMITS.paragraphLength} characters.`))
      .max(PROFILE_LIMITS.paragraphs, `The biography can have at most ${PROFILE_LIMITS.paragraphs} paragraphs.`),
  );

export const adminDoctorProfileSchema = z.object({
  name: label("Name"),
  specialty: label("Specialty"),
  departmentId: z.coerce.number({ error: "Choose a department." }).int().positive("Choose a department."),
  yearsExperience: doctorProfileSchema.shape.yearsExperience,
  fee: doctorRatesSchema.shape.fee,
  languages: doctorProfileSchema.shape.languages,
  qualifications: doctorProfileSchema.shape.qualifications,
  interests: doctorProfileSchema.shape.interests,
  bio: optionalBio,
});

export type AdminDoctorProfileInput = z.output<typeof adminDoctorProfileSchema>;

/** The form's fields, as strings (missing ones as ""), for `adminDoctorProfileSchema`. */
export function profileFormValues(formData: FormData) {
  const read = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    name: read("name"),
    specialty: read("specialty"),
    departmentId: read("departmentId"),
    yearsExperience: read("yearsExperience"),
    fee: read("fee"),
    languages: read("languages"),
    qualifications: read("qualifications"),
    interests: read("interests"),
    bio: read("bio"),
  };
}

/**
 * The web address for a new profile, from the name: "Dr. Ada Okáfor" → "ada-okafor" (a leading
 * "Dr." or "Prof." is dropped). Lowercase
 * ASCII letters and digits joined by hyphens; "doctor" if nothing is left.
 */
export function doctorSlugBase(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^\s*(?:dr|prof|professor)(?:\.\s*|\s+)/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
  return slug || "doctor";
}

/** `base`, or `base-2`, `base-3`… : the first one not in `taken`. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>) {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
