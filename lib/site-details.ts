import { z } from "zod";

/**
 * The hospital's public details: name, contact details, address, opening hours and travel
 * information. Admins edit them at /admin/site; they're stored in the single `site_settings` row
 * and read with `getSiteDetails()` (lib/site-details-queries.ts). Pure: the rules for what can be
 * saved, and the links built from it. Admins never type a URL: phone, email and map links are
 * built here from validated values.
 */

export const SITE_LIMITS = {
  name: 60,
  tagline: 80,
  description: 200,
  phone: 30,
  email: 254,
  addressLine: 120,
  travel: 300,
  hoursRows: 5,
  hoursText: 40,
} as const;

export const HOURS_SERVICES = [
  { key: "emergency", service: "Emergency department", emergency: true },
  { key: "outpatient", service: "Outpatient clinics", emergency: false },
  { key: "online", service: "Online consultations", emergency: false },
] as const;

export type HoursServiceKey = (typeof HOURS_SERVICES)[number]["key"];
export type HoursRow = { days: string; hours: string };
export type SiteHours = Record<HoursServiceKey, HoursRow[]>;

/** What an admin edits, as stored. */
export type SiteDetailsInput = {
  name: string;
  tagline: string;
  description: string;
  phone: string;
  emergencyPhone: string;
  publicEmergencyPhone: string;
  email: string;
  addressLine1: string;
  /** May be empty. */
  addressLine2: string;
  hours: SiteHours;
  travelByCar: string;
  travelByBus: string;
  accessibility: string;
};

export type SiteLink = { label: string; href: string };

/** What pages and emails use. */
export type SiteDetails = {
  name: string;
  tagline: string;
  description: string;
  contact: {
    phone: SiteLink;
    emergencyPhone: SiteLink;
    /** The public number for ambulances, shown next to the hospital's emergency line. */
    publicEmergency: SiteLink;
    email: SiteLink;
    /** One or two lines. */
    address: string[];
    directionsHref: string;
    mapEmbedSrc: string;
  };
  hours: { key: HoursServiceKey; service: string; emergency: boolean; times: HoursRow[] }[];
  gettingHere: { car: string; bus: string; accessibility: string };
};

/**
 * The details the site launched with (placeholders: 555-01xx numbers and a .example domain are
 * reserved for fiction). Migration 0022 stores the same values; these are only used if the row is
 * missing.
 */
export const DEFAULT_SITE_DETAILS: SiteDetailsInput = {
  name: "Moskat",
  tagline: "Hospital & online care",
  description: "Specialist hospital care in person and online, from a team that takes time to listen.",
  phone: "+1 (555) 010-0123",
  emergencyPhone: "+1 (555) 010-0100",
  publicEmergencyPhone: "911",
  email: "hello@moskat.example",
  addressLine1: "120 Riverside Avenue",
  addressLine2: "Springfield, ST 01234",
  hours: {
    emergency: [{ days: "Every day", hours: "Open 24 hours" }],
    outpatient: [
      { days: "Monday – Friday", hours: "8:00 am – 6:00 pm" },
      { days: "Saturday", hours: "9:00 am – 2:00 pm" },
      { days: "Sunday", hours: "Closed" },
    ],
    online: [{ days: "Every day", hours: "7:00 am – 10:00 pm" }],
  },
  travelByCar: "Free parking on site, with accessible bays beside every entrance.",
  travelByBus: "Routes 4, 12 and 27 stop outside the main entrance on Riverside Avenue.",
  accessibility: "Step-free access, lifts and accessible toilets in every building. Wheelchairs at main reception.",
};

/** One line of text: control characters removed, runs of whitespace (newlines included) made one space. */
function oneLine(value: string) {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

const line = (label: string, max: number, { required = true } = {}) =>
  z
    .string()
    .transform(oneLine)
    .pipe(required ? z.string().min(1, `${label} is required.`).max(max, `${label} can be at most ${max} characters.`) : z.string().max(max, `${label} can be at most ${max} characters.`));

const digitCount = (value: string) => value.replace(/\D/g, "").length;

const phone = (label: string) =>
  line(label, SITE_LIMITS.phone).refine(
    (value) => /^\+?[0-9 ().-]+$/.test(value) && digitCount(value) >= 3 && digitCount(value) <= 15,
    `${label} must be a phone number: digits, with spaces, brackets, dashes or a leading +.`,
  );

const hoursRows = (service: string) =>
  z
    .array(z.object({ days: z.string().transform(oneLine), hours: z.string().transform(oneLine) }))
    .transform((rows) => rows.filter((row) => row.days || row.hours))
    .pipe(
      z
        .array(
          z.object({
            days: z
              .string()
              .min(1, `${service}: each row needs the days as well as the hours.`)
              .max(SITE_LIMITS.hoursText, `${service}: the days can be at most ${SITE_LIMITS.hoursText} characters.`),
            hours: z
              .string()
              .min(1, `${service}: each row needs the hours as well as the days.`)
              .max(SITE_LIMITS.hoursText, `${service}: the hours can be at most ${SITE_LIMITS.hoursText} characters.`),
          }),
        )
        .min(1, `${service}: add at least one row of opening hours.`)
        .max(SITE_LIMITS.hoursRows, `${service}: at most ${SITE_LIMITS.hoursRows} rows of opening hours.`),
    );

export const siteDetailsSchema = z.object({
  name: line("The hospital name", SITE_LIMITS.name),
  tagline: line("The tagline", SITE_LIMITS.tagline),
  description: line("The description", SITE_LIMITS.description),
  phone: phone("The main phone number"),
  emergencyPhone: phone("The emergency line"),
  publicEmergencyPhone: phone("The public emergency number"),
  email: z
    .string()
    .trim()
    .max(SITE_LIMITS.email, `The email address can be at most ${SITE_LIMITS.email} characters.`)
    .pipe(z.email("Enter a valid email address."))
    .transform((value) => value.toLowerCase()),
  addressLine1: line("The first address line", SITE_LIMITS.addressLine),
  addressLine2: line("The second address line", SITE_LIMITS.addressLine, { required: false }),
  hours: z.object({
    emergency: hoursRows("Emergency department"),
    outpatient: hoursRows("Outpatient clinics"),
    online: hoursRows("Online consultations"),
  }),
  travelByCar: line("By car", SITE_LIMITS.travel),
  travelByBus: line("By bus", SITE_LIMITS.travel),
  accessibility: line("Accessibility", SITE_LIMITS.travel),
}) satisfies z.ZodType<SiteDetailsInput, unknown>;

/** The form field for one cell of the opening hours: `hours.outpatient.2.days`. */
export const hoursFieldName = (key: HoursServiceKey, row: number, part: keyof HoursRow) => `hours.${key}.${row}.${part}`;

/** The /admin/site form's fields, as strings (missing ones as ""), for `siteDetailsSchema`. */
export function siteDetailsFormValues(formData: FormData) {
  const read = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const rows = (key: HoursServiceKey) =>
    Array.from({ length: SITE_LIMITS.hoursRows }, (_, row) => ({ days: read(hoursFieldName(key, row, "days")), hours: read(hoursFieldName(key, row, "hours")) }));
  return {
    name: read("name"),
    tagline: read("tagline"),
    description: read("description"),
    phone: read("phone"),
    emergencyPhone: read("emergencyPhone"),
    publicEmergencyPhone: read("publicEmergencyPhone"),
    email: read("email"),
    addressLine1: read("addressLine1"),
    addressLine2: read("addressLine2"),
    hours: { emergency: rows("emergency"), outpatient: rows("outpatient"), online: rows("online") },
    travelByCar: read("travelByCar"),
    travelByBus: read("travelByBus"),
    accessibility: read("accessibility"),
  };
}

/** `tel:` link for a phone number as written: "+1 (555) 010-0123" → "tel:+15550100123". */
export function telHref(label: string) {
  return `tel:${label.trim().startsWith("+") ? "+" : ""}${label.replace(/\D/g, "")}`;
}

/** Google Maps links for the address (no API key needed). */
export function mapLinks(address: string[]) {
  const query = encodeURIComponent(address.filter(Boolean).join(", "));
  return {
    directionsHref: `https://www.google.com/maps/search/?api=1&query=${query}`,
    mapEmbedSrc: `https://www.google.com/maps?q=${query}&output=embed`,
  };
}

/** The details pages use, with their links. */
export function toSiteDetails(input: SiteDetailsInput): SiteDetails {
  const address = [input.addressLine1, input.addressLine2].filter(Boolean);
  return {
    name: input.name,
    tagline: input.tagline,
    description: input.description,
    contact: {
      phone: { label: input.phone, href: telHref(input.phone) },
      emergencyPhone: { label: input.emergencyPhone, href: telHref(input.emergencyPhone) },
      publicEmergency: { label: input.publicEmergencyPhone, href: telHref(input.publicEmergencyPhone) },
      email: { label: input.email, href: `mailto:${input.email}` },
      address,
      ...mapLinks(address),
    },
    hours: HOURS_SERVICES.map(({ key, service, emergency }) => ({ key, service, emergency, times: input.hours[key] })),
    gettingHere: { car: input.travelByCar, bus: input.travelByBus, accessibility: input.accessibility },
  };
}

/** What account emails need: the hospital's name and its contact email. */
export function emailSite(site: SiteDetails) {
  return { name: site.name, email: site.contact.email.label };
}

/**
 * Stored hours, checked: a row written by an older version, or edited by hand, never breaks a
 * page. Falls back to the defaults for a service whose rows don't fit the shape.
 */
export function readStoredHours(value: unknown): SiteHours {
  const parsed = siteDetailsSchema.shape.hours.safeParse(value);
  if (parsed.success) return parsed.data;
  const hours = { ...DEFAULT_SITE_DETAILS.hours };
  for (const { key } of HOURS_SERVICES) {
    const one = siteDetailsSchema.shape.hours.shape[key].safeParse((value as Record<string, unknown> | null)?.[key]);
    if (one.success) hours[key] = one.data;
  }
  return hours;
}
