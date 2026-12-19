import type { ImageAsset } from "@/lib/images";
import type { Department, Doctor } from "@/lib/db/types";

/**
 * Catalogue loaded by `npm run db:seed`: the departments (placeholder text to replace with the
 * hospital's real, verified details) and any sample doctors.
 */
export type SeedDepartment = Omit<Department, "id">;

export type SeedDoctor = Omit<Doctor, "id" | "currency" | "timeZone" | "consultationMinutes" | "photo"> & { photo?: ImageAsset };

export const seedDepartments: SeedDepartment[] = [
  {
    slug: "cardiology",
    name: "Cardiology",
    icon: "heart-pulse",
    summary: "Heart checks, diagnosis and long-term care for heart and blood pressure conditions.",
    intro:
      "Our cardiology team looks after hearts at every stage, from a first blood pressure check to living well with a long-term condition. Most tests happen on the day of your visit, so you leave with answers rather than another appointment.",
    services: [
      { name: "ECG", description: "A quick, painless recording of your heart’s rhythm, read by a cardiologist." },
      { name: "Echocardiography", description: "An ultrasound scan that shows how your heart muscle and valves are working." },
      { name: "Hypertension clinic", description: "Diagnosis, home monitoring plans and medication reviews for high blood pressure." },
      { name: "Heart rhythm monitoring", description: "24-hour and 7-day monitors to catch palpitations that come and go." },
    ],
    conditions: ["High blood pressure", "Chest pain (non-urgent)", "Palpitations", "High cholesterol", "Heart failure"],
    location: "Building A, level 2",
    onlineConsultations: true,
  },
  {
    slug: "paediatrics",
    name: "Paediatrics",
    icon: "baby",
    summary: "Gentle, family-centred care for babies, children and teenagers.",
    intro:
      "Children aren’t small adults, and our paediatric team never treats them that way. Appointments are unhurried, parents stay in the room, and our play specialists help make tests and procedures less frightening.",
    services: [
      { name: "Child wellness checks", description: "Growth, development and wellbeing reviews from birth to 18." },
      { name: "Vaccinations", description: "Routine childhood immunisations and catch-up schedules." },
      { name: "Newborn care", description: "Checks, feeding support and advice in the first weeks at home." },
      { name: "Allergy & asthma clinic", description: "Diagnosis and care plans for allergies, eczema and asthma." },
    ],
    conditions: ["Fevers and infections", "Asthma", "Allergies and eczema", "Feeding concerns", "Growth and development"],
    location: "Building B, ground floor",
    onlineConsultations: true,
  },
  {
    slug: "womens-health",
    name: "Women’s health",
    icon: "venus",
    summary: "Obstetrics and gynaecology, from routine screening to pregnancy and birth.",
    intro:
      "Our obstetrics and gynaecology team supports women through every stage of life. You’ll see the same small team throughout your pregnancy, and every scan and test is explained in plain language.",
    services: [
      { name: "Antenatal care", description: "Scans, checks and classes from your first appointment to your due date." },
      { name: "Cervical screening", description: "Routine screening and follow-up, with results shared securely." },
      { name: "Gynaecology clinic", description: "Assessment and treatment for period problems, pelvic pain and menopause." },
      { name: "Fertility advice", description: "Initial assessment, tests and guidance on next steps." },
    ],
    conditions: ["Pregnancy", "Heavy or painful periods", "Endometriosis", "Menopause", "Polycystic ovary syndrome"],
    location: "Building B, level 1",
    onlineConsultations: true,
  },
  {
    slug: "orthopaedics",
    name: "Orthopaedics",
    icon: "bone",
    summary: "Treatment and rehabilitation for bones, joints, muscles and sports injuries.",
    intro:
      "Whether it’s a sports injury or years of joint pain, our orthopaedic surgeons and physiotherapists work as one team. Surgery is only ever one option, and we’ll talk through every alternative first.",
    services: [
      { name: "Joint clinic", description: "Assessment and treatment for hip, knee and shoulder pain." },
      { name: "Fracture clinic", description: "Follow-up care for broken bones after emergency treatment." },
      { name: "Sports injury clinic", description: "Diagnosis and return-to-sport plans for active people of all levels." },
      { name: "Physiotherapy", description: "One-to-one rehabilitation before and after injury or surgery." },
    ],
    conditions: ["Knee and hip pain", "Sports injuries", "Back and neck pain", "Arthritis", "Fracture follow-up"],
    location: "Building A, ground floor",
    onlineConsultations: true,
  },
  {
    slug: "neurology",
    name: "Neurology",
    icon: "brain",
    summary: "Specialist assessment and care for headaches, epilepsy, stroke and nerve conditions.",
    intro:
      "Neurological symptoms can be worrying and hard to describe. Our neurologists take a careful history, arrange the right tests, and give you a clear plan, with a named nurse you can contact between appointments.",
    services: [
      { name: "Headache clinic", description: "Diagnosis and treatment plans for migraine and other headaches." },
      { name: "EEG", description: "A recording of the brain’s electrical activity, used to investigate seizures." },
      { name: "Epilepsy clinic", description: "Ongoing care, medication reviews and support for living with epilepsy." },
      { name: "Stroke follow-up", description: "Recovery reviews and prevention plans after a stroke or mini-stroke." },
    ],
    conditions: ["Migraine", "Epilepsy", "Numbness or tingling", "Memory concerns", "Recovery after stroke"],
    location: "Building C, level 2",
    onlineConsultations: true,
  },
  {
    slug: "diagnostics",
    name: "Diagnostics & imaging",
    icon: "microscope",
    summary: "Fast, accurate laboratory tests and imaging, with results shared with your doctor.",
    intro:
      "Our on-site laboratory and imaging suite mean most tests are done in one visit. Results go straight to your doctor, and you can see them in your patient account as soon as they’ve been reviewed.",
    services: [
      { name: "Blood tests", description: "Walk-in phlebotomy, with most routine results the same day." },
      { name: "Ultrasound", description: "Abdominal, pelvic, pregnancy and vascular scans." },
      { name: "X-ray", description: "Walk-in digital X-ray with a radiologist’s report." },
      { name: "MRI & CT", description: "Detailed scans by appointment, with calm, spacious scanning rooms." },
    ],
    conditions: ["Routine screening", "Pre-operative tests", "Investigating symptoms", "Monitoring long-term conditions"],
    location: "Building C, ground floor",
    onlineConsultations: false,
  },
];

/**
 * Sample doctors: none. Real doctors are added at /admin/doctors, so the seed never brings back
 * placeholder profiles. Entries added here are upserted by slug with sample weekly hours.
 */
export const seedDoctors: SeedDoctor[] = [];
