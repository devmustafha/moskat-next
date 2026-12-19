/**
 * The about page's profile of the hospital's Chief Medical Director, taken from the hospital's
 * previous website (moskathospital.com/about-9). Update it here when his details change.
 */

export type Stat = { value: string; label: string };
export type Achievement = { icon: "database" | "activity" | "cpu"; title: string; text: string };
export type Qualification = { year: string; award: string; institution: string; note?: string };
export type HonourGroup = { title: string; items: string[] };
export type Book = { year: string; title: string; detail: string };

export const chiefMedicalDirector = {
  name: "Prof. Ibraheem Katibi",
  credentials: "MBBS, MBA, MD (Glasgow), FWACP, FACC, FRCP, FESC, FNCS",
  role: "Chief Medical Director",
  portrait: {
    src: "/images/prof-ibraheem-katibi.jpg",
    width: 1200,
    height: 1026,
    alt: "Prof. Ibraheem Katibi in academic cap and gown",
  },
  bio: [
    "Prof. Ibraheem Katibi is a Professor of Medicine with more than two decades of experience as a non-invasive cardiologist. He is currently Dean of the Medical School at the University of Ilorin, Kwara State.",
    "He has trained more than twenty cardiologists and thousands of medical doctors. His doctoral research at the University of Glasgow established the normal limits of the electrocardiogram (ECG) in healthy Nigerians.",
    "He is currently working on the application of artificial intelligence to ECG analysis for improved diagnosis.",
  ],
  highlights: [
    { value: "20+", label: "Years as a cardiologist" },
    { value: "20+", label: "Cardiologists trained" },
    { value: "55", label: "Journal articles published" },
    { value: "14", label: "Conference papers presented" },
  ] satisfies Stat[],
  achievements: [
    {
      icon: "database",
      title: "Normal ECG database",
      text: "The first and largest electronic database of normal electrocardiograms in any indigenous Black African population.",
    },
    {
      icon: "activity",
      title: "Core ECG laboratory",
      text: "The first and only digital central core ECG laboratory in Nigeria.",
    },
    {
      icon: "cpu",
      title: "AI for heart diagnosis",
      text: "His current research applies artificial intelligence to ECG analysis for improved diagnosis.",
    },
  ] satisfies Achievement[],
  education: [
    {
      year: "2010",
      award: "Doctor of Medicine (MD)",
      institution: "University of Glasgow, UK",
      note: "Thesis: Establishment of normal limits of the electrocardiogram in healthy Nigerians using automated methods.",
    },
    {
      year: "1998",
      award: "Fellowship of the West African College of Physicians (FWACP)",
      institution: "West African Postgraduate Medical College",
      note: "Dissertation: Left ventricular hypertrophy among hypertensive Nigerians.",
    },
    {
      year: "1998",
      award: "Master of Business Administration (MBA)",
      institution: "University of Ilorin",
      note: "Dissertation: Health care financing in Nigeria.",
    },
    {
      year: "1991",
      award: "Bachelor of Medicine, Bachelor of Surgery (MB BS)",
      institution: "Ahmadu Bello University, Zaria",
    },
  ] satisfies Qualification[],
  honours: [
    {
      title: "Fellowships",
      items: [
        "Fellow, Royal College of Physicians",
        "Fellow, American College of Cardiology",
        "Fellow, European Society of Cardiology",
        "Fellow, Nigerian Cardiac Society",
        "Fellow, West African College of Physicians",
        "Associate Fellow, Medical College of Physicians, Nigeria",
        "Commonwealth Fellow, University of Glasgow",
        "Honorary Clinical Research Fellow, University of Glasgow",
        "Fellowship, International Society for Cardiovascular Disease Epidemiology and Prevention, Oxford",
        "Fellowship, South African Research and Ethics Training Initiative (SARETI)",
      ],
    },
    {
      title: "Memberships and advisory roles",
      items: [
        "Member, Hypertension Treatment in Nigeria Advisory Board",
        "Member, Expert Advisory Board on Cardiovascular Diseases, Novartis",
        "Member, International Society on Electrocardiology",
        "Member, Pan African Society of Cardiology",
        "Member by honorary invitation, American Diabetes Association",
        "Member, Nigerian Cardiac Society",
        "Member, Medical and Dental Consultants Association of Nigeria",
        "Member, Nigerian Medical Association",
      ],
    },
    {
      title: "Recognition",
      items: [
        "Shortlisted for Vice-Chancellor by the Governing Council, Federal University of Technology, Akure",
        "Outstanding Resident Doctor Award, University of Ilorin Teaching Hospital",
        "Best graduating student, Agolo High School, Ikare Akoko, Ondo State",
      ],
    },
  ] satisfies HonourGroup[],
  publications: {
    summary: [
      { value: "55", label: "Journal articles, 1997 to 2023" },
      { value: "14", label: "Conference papers, 2002 to 2023" },
      { value: "3", label: "Books and book chapters" },
      { value: "3", label: "National technical reports" },
    ] satisfies Stat[],
    topics: "Heart disease, hypertension, heart failure, diabetes, ECG standards and health policy.",
    books: [
      { year: "2024", title: "Afterword", detail: "In Conversations with Umaru Ayinla Saro: A leader with influence, by Muritala Awodun." },
      { year: "2022", title: "Cardiovascular examination", detail: "Chapter in the Clinical skills simulation textbook (TETFund)." },
      { year: "2013", title: "Inaugural lecture", detail: "University of Ilorin." },
    ] satisfies Book[],
  },
  profileUrl: "https://ng.linkedin.com/in/prof-ibraheem-katibi-13347132",
};
