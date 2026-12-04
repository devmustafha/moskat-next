import { describe, expect, it } from "vitest";
import { isReservedTestAddress } from "@/lib/email/addresses";
import { passwordChangedEmail, passwordResetEmail } from "./account-emails";

const url = "https://moskat.example/reset-password#token=abc123";

describe("passwordResetEmail", () => {
  it("carries the link and how long it works, in the text and the HTML", () => {
    const email = passwordResetEmail({ name: "Ada", url, minutes: 30 });
    expect(email.subject).toContain("Reset your");
    expect(email.text).toContain(url);
    expect(email.text).toContain("30 minutes");
    expect(email.html).toContain(`href="${url}"`);
    expect(email.text).toContain("you can ignore this email");
  });

  it("escapes the name in the HTML", () => {
    const { html } = passwordResetEmail({ name: "<script>x</script>", url, minutes: 30 });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#60;script&#62;");
  });
});

describe("passwordChangedEmail", () => {
  it("says what happened and how to act if it wasn't them", () => {
    const email = passwordChangedEmail({ name: "Ada", resetUrl: "https://moskat.example/forgot-password" });
    expect(email.text).toContain("signed out everywhere");
    expect(email.text).toContain("https://moskat.example/forgot-password");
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
