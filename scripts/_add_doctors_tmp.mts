import { sql } from "drizzle-orm";
import { withDb } from "@/lib/db/client";
import { departments, doctors } from "@/lib/db/schema";
import { siteConfig } from "@/lib/site";

try {
  process.loadEnvFile();
} catch {}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL not set.");

const profiles = [
  {
    slug: "evelyn-wright",
    departmentSlug: "paediatrics",
    name: "Dr. Evelyn Wright",
    specialty: "Consultant paediatrician",
    yearsExperience: 12,
    qualifications: ["MD"],
    languages: ["English"],
    bio: [
      "Dr. Evelyn Wright is a paediatrician providing family-centred care for babies, children, and teenagers at Moskat Specialist Hospital.",
      "Her focus covers routine child wellness checks, newborn follow-up, childhood immunisations, and ongoing care plans for common conditions such as asthma, allergies, and eczema.",
    ],
    interests: [
      "Child wellness checks",
      "Newborn care",
      "Immunisations",
      "Paediatric asthma & allergies",
    ],
    photo: null,
    consultationFeeCents: 2_000_000,
    sortOrder: 2,
  },
  {
    slug: "jenna-cadwell",
    departmentSlug: "womens-health",
    name: "Dr. Jenna Cadwell",
    specialty: "Consultant obstetrician & gynaecologist",
    yearsExperience: 14,
    qualifications: ["MD"],
    languages: ["English"],
    bio: [
      "Dr. Jenna Cadwell is an obstetrician and gynaecologist caring for women through every stage of life at Moskat Specialist Hospital.",
      "She provides antenatal consultations, routine screening, and assessment and follow-up for period concerns, pelvic pain, menopause, and reproductive health.",
    ],
    interests: [
      "Antenatal care",
      "Cervical screening",
      "General gynaecology",
      "Menopause care",
    ],
    photo: {
      src: "/images/dr-jenna-cadwell.jpg",
      width: 1920,
      height: 1399,
      alt: "Dr. Jenna Cadwell in a white coat with a stethoscope",
      credit: "Moskat Specialist Hospital",
    },
    consultationFeeCents: 2_000_000,
    sortOrder: 3,
  },
  {
    slug: "david-wayne",
    departmentSlug: "orthopaedics",
    name: "Dr. David Wayne",
    specialty: "Consultant orthopaedic surgeon",
    yearsExperience: 18,
    qualifications: ["MD"],
    languages: ["English"],
    bio: [
      "Dr. David Wayne is an orthopaedic surgeon assessing and treating bone, joint, muscle, and sports-related conditions at Moskat Specialist Hospital.",
      "He works alongside physiotherapy to manage joint pain, back and neck complaints, arthritis, and fracture follow-up, talking through non-surgical options first whenever possible.",
    ],
    interests: [
      "Joint & arthritis care",
      "Sports injuries",
      "Fracture follow-up",
      "Back & neck pain",
    ],
    photo: {
      src: "/images/dr-david-wayne.jpg",
      width: 1920,
      height: 1399,
      alt: "Dr. David Wayne in a white coat with a stethoscope",
      credit: "Moskat Specialist Hospital",
    },
    consultationFeeCents: 2_500_000,
    sortOrder: 4,
  },
];

await withDb(url, async (db) => {
  const deptRows = await db
    .select({ id: departments.id, slug: departments.slug })
    .from(departments);
  const deptMap = new Map(deptRows.map((d) => [d.slug, d.id]));

  for (const profile of profiles) {
    const departmentId = deptMap.get(profile.departmentSlug);
    if (!departmentId) {
      throw new Error(`Department not found: ${profile.departmentSlug}`);
    }

    const [row] = await db
      .insert(doctors)
      .values({
        slug: profile.slug,
        departmentId,
        name: profile.name,
        specialty: profile.specialty,
        yearsExperience: profile.yearsExperience,
        qualifications: profile.qualifications,
        languages: profile.languages,
        bio: profile.bio,
        interests: profile.interests,
        photo: profile.photo,
        consultationFeeCents: profile.consultationFeeCents,
        currency: siteConfig.currency,
        consultationMinutes: siteConfig.booking.consultationMinutes,
        timeZone: siteConfig.timeZone,
        sortOrder: profile.sortOrder,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: doctors.slug,
        set: {
          departmentId: sql`excluded.department_id`,
          name: sql`excluded.name`,
          specialty: sql`excluded.specialty`,
          yearsExperience: sql`excluded.years_experience`,
          qualifications: sql`excluded.qualifications`,
          languages: sql`excluded.languages`,
          bio: sql`excluded.bio`,
          interests: sql`excluded.interests`,
          photo: sql`excluded.photo`,
          consultationFeeCents: sql`excluded.consultation_fee_cents`,
          currency: sql`excluded.currency`,
          consultationMinutes: sql`excluded.consultation_minutes`,
          timeZone: sql`excluded.time_zone`,
          sortOrder: sql`excluded.sort_order`,
          isActive: sql`excluded.is_active`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: doctors.id, slug: doctors.slug, name: doctors.name });

    console.log("Upserted:", row);
  }

  const allDoctors = await db
    .select({
      id: doctors.id,
      slug: doctors.slug,
      name: doctors.name,
      specialty: doctors.specialty,
      departmentId: doctors.departmentId,
      consultationFeeCents: doctors.consultationFeeCents,
      sortOrder: doctors.sortOrder,
      isActive: doctors.isActive,
      hasPhoto: sql<boolean>`${doctors.photo} is not null`,
    })
    .from(doctors)
    .orderBy(doctors.sortOrder, doctors.id);

  console.log("All doctors in DB:");
  console.table(allDoctors);
});
