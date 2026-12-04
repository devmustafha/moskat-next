import { describe, expect, it } from "vitest";
import { parseCount, removalNotice } from "./removal";

const name = "Dr. Test";

describe("removalNotice", () => {
  it("says so when there was nothing to cancel", () => {
    expect(removalNotice(name, { cancelled: 0, refunds: 0, unemailed: 0, blocked: true })).toEqual({
      text: "Dr. Test has been removed from the site. They had no upcoming bookings. Their account is blocked.",
      warning: false,
    });
  });

  it("counts cancelled bookings and asks for refunds, in the singular and plural", () => {
    expect(removalNotice(name, { cancelled: 1, refunds: 1, unemailed: 0, blocked: false }).text).toBe(
      "Dr. Test has been removed from the site. 1 upcoming booking was cancelled and the patients emailed. It was paid: refund it in the Paystack dashboard, then mark it refunded on Bookings.",
    );
    const many = removalNotice(name, { cancelled: 3, refunds: 2, unemailed: 0, blocked: true });
    expect(many.text).toContain("3 upcoming bookings were cancelled and the patients emailed.");
    expect(many.text).toContain("2 of them were paid: refund them");
    expect(many.warning).toBe(true);
    expect(removalNotice(name, { cancelled: 3, refunds: 1, unemailed: 0, blocked: true }).text).toContain("1 of them was paid: refund it");
  });

  it("warns about patients who couldn't be emailed", () => {
    const notice = removalNotice(name, { cancelled: 2, refunds: 0, unemailed: 1, blocked: true });
    expect(notice.text).toContain("2 upcoming bookings were cancelled.");
    expect(notice.text).toContain("We couldn’t email 1 patient: please let them know");
    expect(notice.warning).toBe(true);
  });
});

describe("parseCount", () => {
  it("accepts small whole numbers only", () => {
    expect(parseCount("3")).toBe(3);
    expect(parseCount("0")).toBe(0);
    for (const value of [undefined, "", "-1", "1.5", "abc", "99999", "<b>"]) expect(parseCount(value)).toBe(0);
  });
});
