import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_DETAILS,
  hoursFieldName,
  mapLinks,
  readStoredHours,
  SITE_LIMITS,
  siteDetailsFormValues,
  siteDetailsSchema,
  telHref,
  toSiteDetails,
} from "./site-details";

/** The defaults, as the /admin/site form would submit them, with `changes` applied. */
function form(changes: Record<string, string> = {}) {
  const data = new FormData();
  const { hours, ...fields } = DEFAULT_SITE_DETAILS;
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  for (const [key, rows] of Object.entries(hours)) {
    rows.forEach((row, index) => {
      data.set(hoursFieldName(key as keyof typeof hours, index, "days"), row.days);
      data.set(hoursFieldName(key as keyof typeof hours, index, "hours"), row.hours);
    });
  }
  for (const [name, value] of Object.entries(changes)) data.set(name, value);
  return siteDetailsSchema.safeParse(siteDetailsFormValues(data));
}

const message = (result: ReturnType<typeof form>) => (result.success ? null : result.error.issues[0]?.message);

describe("siteDetailsSchema", () => {
  it("accepts the defaults unchanged", () => {
    const result = form();
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(DEFAULT_SITE_DETAILS);
  });

  it("accepts common phone formats, and short public emergency numbers", () => {
    for (const phone of ["+234 803 123 4567", "0803-123-4567", "(01) 234.5678", "112", "911"]) {
      expect(form({ phone }).success, phone).toBe(true);
    }
  });

  it("refuses phone numbers with letters, too few or too many digits", () => {
    for (const phone of ["call us", "12", "+1 555 CALL NOW", "1234567890123456", "tel:123456", "javascript:alert(1)"]) {
      expect(form({ phone }).success, phone).toBe(false);
    }
    expect(message(form({ emergencyPhone: "abc" }))).toMatch(/^The emergency line must be a phone number/);
  });

  it("requires the name and refuses one that's too long", () => {
    expect(message(form({ name: "   " }))).toBe("The hospital name is required.");
    expect(form({ name: "x".repeat(SITE_LIMITS.name + 1) }).success).toBe(false);
  });

  it("checks the email and stores it in lowercase", () => {
    expect(message(form({ email: "not an email" }))).toBe("Enter a valid email address.");
    const result = form({ email: "  Hello@Hospital.Example " });
    expect(result.success && result.data.email).toBe("hello@hospital.example");
  });

  it("makes text one line: control characters and newlines become single spaces", () => {
    const result = form({ addressLine1: "12 Marina\r\nRoad\u0000 ", description: "One\n\nsentence." });
    expect(result.success && result.data.addressLine1).toBe("12 Marina Road");
    expect(result.success && result.data.description).toBe("One sentence.");
  });

  it("allows an empty second address line", () => {
    const result = form({ addressLine2: "" });
    expect(result.success && result.data.addressLine2).toBe("");
  });

  it("allows empty travel details", () => {
    const result = form({ travelByCar: "", travelByBus: " ", accessibility: "" });
    expect(result.success && [result.data.travelByCar, result.data.travelByBus, result.data.accessibility]).toEqual(["", "", ""]);
  });

  it("drops blank rows of opening hours, and keeps the order of the rest", () => {
    const result = form({
      [hoursFieldName("outpatient", 0, "days")]: "",
      [hoursFieldName("outpatient", 0, "hours")]: " ",
      [hoursFieldName("outpatient", 4, "days")]: "Public holidays",
      [hoursFieldName("outpatient", 4, "hours")]: "Closed",
    });
    expect(result.success && result.data.hours.outpatient).toEqual([
      { days: "Saturday", hours: "9:00 am – 2:00 pm" },
      { days: "Sunday", hours: "Closed" },
      { days: "Public holidays", hours: "Closed" },
    ]);
  });

  it("needs at least one row per service, and both halves of a row", () => {
    expect(message(form({ [hoursFieldName("online", 0, "days")]: "", [hoursFieldName("online", 0, "hours")]: "" }))).toBe(
      "Online consultations: add at least one row of opening hours.",
    );
    expect(message(form({ [hoursFieldName("emergency", 0, "hours")]: "" }))).toBe("Emergency department: each row needs the hours as well as the days.");
    expect(form({ [hoursFieldName("emergency", 0, "days")]: "x".repeat(SITE_LIMITS.hoursText + 1) }).success).toBe(false);
  });
});

describe("links", () => {
  it("telHref keeps a leading + and the digits only", () => {
    expect(telHref("+1 (555) 010-0123")).toBe("tel:+15550100123");
    expect(telHref("0803-123-4567")).toBe("tel:08031234567");
    expect(telHref("112")).toBe("tel:112");
  });

  it("mapLinks encodes the address, so it can't add parameters or break out of the URL", () => {
    const { directionsHref, mapEmbedSrc } = mapLinks(["1 A&B Street #2", "Lagos?x=\"y\""]);
    expect(directionsHref).toBe("https://www.google.com/maps/search/?api=1&query=1%20A%26B%20Street%20%232%2C%20Lagos%3Fx%3D%22y%22");
    expect(mapEmbedSrc).toBe("https://www.google.com/maps?q=1%20A%26B%20Street%20%232%2C%20Lagos%3Fx%3D%22y%22&output=embed");
  });

  it("toSiteDetails builds the page shape, skipping an empty address line", () => {
    const site = toSiteDetails({ ...DEFAULT_SITE_DETAILS, addressLine2: "" });
    expect(site.contact.address).toEqual([DEFAULT_SITE_DETAILS.addressLine1]);
    expect(site.contact.email).toEqual({ label: "hello@moskat.example", href: "mailto:hello@moskat.example" });
    expect(site.contact.publicEmergency).toEqual({ label: "112", href: "tel:112" });
    expect(site.contact.phone).toEqual({ label: "+234 813 404 3300", href: "tel:+2348134043300" });
    expect(site.hours.map((entry) => [entry.key, entry.emergency])).toEqual([
      ["emergency", true],
      ["outpatient", false],
      ["online", false],
    ]);
  });
});

describe("readStoredHours", () => {
  it("returns well-formed stored hours as they are", () => {
    expect(readStoredHours(DEFAULT_SITE_DETAILS.hours)).toEqual(DEFAULT_SITE_DETAILS.hours);
  });

  it("falls back to the defaults for a service whose stored rows don't fit", () => {
    const stored = { emergency: [{ days: "Always", hours: "24 hours" }], outpatient: "closed", online: [] };
    expect(readStoredHours(stored)).toEqual({
      emergency: [{ days: "Always", hours: "24 hours" }],
      outpatient: DEFAULT_SITE_DETAILS.hours.outpatient,
      online: DEFAULT_SITE_DETAILS.hours.online,
    });
    expect(readStoredHours(null)).toEqual(DEFAULT_SITE_DETAILS.hours);
  });
});
