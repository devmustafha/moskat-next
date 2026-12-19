import { describe, expect, it } from "vitest";
import { adminDoctorProfileSchema, doctorSlugBase, uniqueSlug } from "./doctor-profile";

const valid = {
  name: " Dr. Ada Okafor ",
  specialty: "Cardiologist",
  departmentId: "3",
  yearsExperience: "12",
  fee: "20000",
  languages: "English\nYoruba\n",
  qualifications: "MBBS, University of Ilorin",
  interests: "",
  bio: "",
};

describe("adminDoctorProfileSchema", () => {
  it("parses a new profile, with the biography optional", () => {
    expect(adminDoctorProfileSchema.parse(valid)).toEqual({
      name: "Dr. Ada Okafor",
      specialty: "Cardiologist",
      departmentId: 3,
      yearsExperience: 12,
      fee: 2_000_000,
      languages: ["English", "Yoruba"],
      qualifications: ["MBBS, University of Ilorin"],
      interests: [],
      bio: [],
    });
  });

  it("splits the biography into paragraphs", () => {
    expect(adminDoctorProfileSchema.parse({ ...valid, bio: "First.\n\nSecond\nline." }).bio).toEqual(["First.", "Second line."]);
  });

  it("refuses short or long names and specialties", () => {
    expect(adminDoctorProfileSchema.safeParse({ ...valid, name: " A " }).error?.issues[0]?.message).toBe("Name must be at least 2 characters.");
    expect(adminDoctorProfileSchema.safeParse({ ...valid, specialty: "x".repeat(81) }).error?.issues[0]?.message).toBe(
      "Specialty can be at most 80 characters.",
    );
  });

  it("needs a department, a language and a valid fee", () => {
    expect(adminDoctorProfileSchema.safeParse({ ...valid, departmentId: "" }).error?.issues[0]?.message).toBe("Choose a department.");
    expect(adminDoctorProfileSchema.safeParse({ ...valid, languages: "  \n" }).error?.issues[0]?.message).toBe("List at least one language.");
    expect(adminDoctorProfileSchema.safeParse({ ...valid, fee: "0" }).success).toBe(false);
    expect(adminDoctorProfileSchema.safeParse({ ...valid, fee: "12.345" }).success).toBe(false);
  });

  it("checks years of experience", () => {
    expect(adminDoctorProfileSchema.safeParse({ ...valid, yearsExperience: "-1" }).success).toBe(false);
    expect(adminDoctorProfileSchema.safeParse({ ...valid, yearsExperience: "71" }).success).toBe(false);
    expect(adminDoctorProfileSchema.safeParse({ ...valid, yearsExperience: "2.5" }).success).toBe(false);
  });
});

describe("doctorSlugBase", () => {
  it("drops the title, accents and punctuation", () => {
    expect(doctorSlugBase("Dr. Ada Okáfor")).toBe("ada-okafor");
    expect(doctorSlugBase("dr  Chidi O'Neil-Eze")).toBe("chidi-o-neil-eze");
    expect(doctorSlugBase("Dr.Hana Sato")).toBe("hana-sato");
    expect(doctorSlugBase("Prof. Ibraheem Katibi")).toBe("ibraheem-katibi");
    expect(doctorSlugBase("Professor Ada Okafor")).toBe("ada-okafor");
    expect(doctorSlugBase("Profumo Bello")).toBe("profumo-bello");
  });

  it("keeps a name that only starts with the letters dr", () => {
    expect(doctorSlugBase("Drew Barrymore")).toBe("drew-barrymore");
  });

  it("caps the length without a trailing hyphen", () => {
    const slug = doctorSlugBase(`Dr. ${"a".repeat(59)} b`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("falls back when nothing usable is left", () => {
    expect(doctorSlugBase("Dr. ---")).toBe("doctor");
    expect(doctorSlugBase("李明")).toBe("doctor");
  });
});

describe("uniqueSlug", () => {
  it("adds the first free number", () => {
    expect(uniqueSlug("ada-okafor", new Set())).toBe("ada-okafor");
    expect(uniqueSlug("ada-okafor", new Set(["ada-okafor"]))).toBe("ada-okafor-2");
    expect(uniqueSlug("ada-okafor", new Set(["ada-okafor", "ada-okafor-2", "ada-okafor-3"]))).toBe("ada-okafor-4");
  });
});
