import { describe, expect, it } from "vitest";
import { isReservedTestAddress } from "@/lib/email/addresses";
import { doctorInviteEmail, passwordChangedEmail, passwordResetEmail } from "./account-emails";

const url = "https://moskat.example/reset-password#token=abc123";
const site = { name: "Riverside Hospital", email: "help@riverside.example" };

describe("passwordResetEmail", () => {
  it("carries the link and how long it works, in the text and the HTML", () => {
    const email = passwordResetEmail({ site, name: "Ada", url, minutes: 30 });
    expect(email.subject).toContain("Reset your");
    expect(email.text).toContain(url);
    expect(email.text).toContain("30 minutes");
    expect(email.html).toContain(`href="${url}"`);
    expect(email.text).toContain("you can ignore this email");
  });

  it("escapes the name in the HTML", () => {
    const { html } = passwordResetEmail({ site, name: "<script>x</script>", url, minutes: 30 });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#60;script&#62;");
  });
});

describe("passwordChangedEmail", () => {
  it("says what happened and how to act if it wasn't them", () => {
    const email = passwordChangedEmail({ site, name: "Ada", resetUrl: "https://moskat.example/forgot-password" });
    expect(email.text).toContain("signed out everywhere");
    expect(email.text).toContain("https://moskat.example/forgot-password");
  });

  it("names the hospital and gives its contact email, as set at /admin/site", () => {
    const email = passwordChangedEmail({ site, name: "Ada", resetUrl: "https://moskat.example/forgot-password" });
    expect(email.subject).toBe("Your Riverside Hospital password was changed");
    expect(email.text).toContain("help@riverside.example");
  });
});

describe("isReservedTestAddress", () => {
  it("recognises reserved test domains", () => {
    for (const email of ["check-1-a@example.test", "a@moskat.example", "a@x.invalid", "a@localhost", "a@example.com", "a@EXAMPLE.ORG"]) {
      expect(isReservedTestAddress(email)).toBe(true);
    }
  });

  it("lets real domains through", () => {
    for (const email of ["a@gmail.com", "a@test.com.ng", "a@examples.com", "a@contest.ng"]) {
      expect(isReservedTestAddress(email)).toBe(false);
    }
  });
});

describe("doctorInviteEmail", () => {
  const invite = "https://moskat.example/set-password#token=abc123";

  it("carries the link, the sign-in email and how long it works, and no password", () => {
    const email = doctorInviteEmail({ site, name: "Dr. Ada Okafor", email: "ada@hospital.example", url: invite, days: 3 });
    expect(email.subject).toContain("doctor account");
    expect(email.text).toContain(invite);
    expect(email.text).toContain("ada@hospital.example");
    expect(email.text).toContain("3 days");
    expect(email.html).toContain(`href="${invite}"`);
    expect(email.text).not.toMatch(/(temporary|first|your) password (is|:)/i);
  });

  it("escapes the name in the HTML", () => {
    const { html } = doctorInviteEmail({ site, name: "<b>x</b>", email: "a@b.example", url: invite, days: 3 });
    expect(html).not.toContain("<b>x</b>");
  });
});
