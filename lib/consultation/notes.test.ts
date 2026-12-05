import { describe, expect, it } from "vitest";
import { consultationNoteSchema, NOTE_MAX_LENGTH, noteEditDeadline, noteWindow } from "./notes";

const endsAt = new Date("2026-11-20T09:30:00Z");
const DAY = 24 * 60 * 60_000;
const after = (ms: number) => new Date(endsAt.getTime() + ms);

describe("consultationNoteSchema", () => {
  it("trims both fields and normalises line endings", () => {
    const parsed = consultationNoteSchema.parse({ summary: "  Headaches for a week.\r\nNo fever.  ", plan: "\nRest, fluids.\r" });
    expect(parsed).toEqual({ summary: "Headaches for a week.\nNo fever.", plan: "Rest, fluids." });
  });

  it("requires both fields", () => {
    const result = consultationNoteSchema.safeParse({ summary: "   ", plan: "Rest." });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Please write what you discussed.");

    const noPlan = consultationNoteSchema.safeParse({ summary: "Headaches.", plan: "\r\n" });
    expect(noPlan.error?.issues[0]?.message).toBe("Please write the plan and next steps.");
  });

  it("allows exactly the maximum length, counting \\r\\n as one character", () => {
    const longest = "a".repeat(NOTE_MAX_LENGTH);
    expect(consultationNoteSchema.safeParse({ summary: longest, plan: longest }).success).toBe(true);
    const withBreaks = `${"a".repeat(NOTE_MAX_LENGTH - 3)}\r\nbb`;
    expect(consultationNoteSchema.parse({ summary: withBreaks, plan: "x" }).summary).toHaveLength(NOTE_MAX_LENGTH);
  });

  it("refuses longer text", () => {
    const result = consultationNoteSchema.safeParse({ summary: "ok", plan: "a".repeat(NOTE_MAX_LENGTH + 1) });
    expect(result.error?.issues[0]?.message).toBe("The plan can be at most 4,000 characters.");
  });

  it("refuses missing or non-text values", () => {
    expect(consultationNoteSchema.safeParse({ summary: null, plan: "x" }).success).toBe(false);
    expect(consultationNoteSchema.safeParse({ plan: "x" }).success).toBe(false);
  });
});

describe("noteWindow", () => {
  it("is open while the consultation is under way, whatever the time", () => {
    expect(noteWindow({ status: "in_progress", endsAt }, after(-10 * 60_000))).toBe("open");
    expect(noteWindow({ status: "in_progress", endsAt }, after(30 * DAY))).toBe("open");
  });

  it("is open for a completed consultation until the deadline, then closed", () => {
    expect(noteWindow({ status: "completed", endsAt }, after(0))).toBe("open");
    expect(noteWindow({ status: "completed", endsAt }, after(7 * DAY - 1))).toBe("open");
    expect(noteWindow({ status: "completed", endsAt }, after(7 * DAY))).toBe("closed");
    expect(noteWindow({ status: "completed", endsAt }, after(8 * DAY))).toBe("closed");
  });

  it("uses the configured number of days", () => {
    expect(noteWindow({ status: "completed", endsAt }, after(2 * DAY), 1)).toBe("closed");
    expect(noteEditDeadline({ endsAt }, 7)).toEqual(new Date("2026-11-27T09:30:00Z"));
  });

  it("isn't open before the consultation has taken place", () => {
    expect(noteWindow({ status: "confirmed", endsAt }, after(-DAY))).toBe("not_started");
    expect(noteWindow({ status: "confirmed", endsAt }, after(DAY))).toBe("not_started");
    expect(noteWindow({ status: "pending_payment", endsAt }, after(-DAY))).toBe("not_started");
  });

  it("is closed when there was no consultation", () => {
    expect(noteWindow({ status: "cancelled", endsAt }, after(-DAY))).toBe("closed");
    expect(noteWindow({ status: "no_show", endsAt }, after(DAY))).toBe("closed");
  });
});
