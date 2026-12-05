import { describe, expect, it } from "vitest";
import { decideAccess } from "./access";
import { CHAT_MAX_LENGTH, chatMessageSchema, chatRefusal, mergeMessages } from "./chat";

const clientId = "3f1c2a4e-3b7d-4c9a-9e21-5d8f0a7b1c33";

describe("chatMessageSchema", () => {
  it("trims the body and normalises line endings", () => {
    expect(chatMessageSchema.parse({ clientId, body: "  Amoxicillin\r\n500 mg  " })).toEqual({ clientId, body: "Amoxicillin\n500 mg" });
  });

  it("refuses an empty message", () => {
    expect(chatMessageSchema.safeParse({ clientId, body: " \r\n " }).error?.issues[0]?.message).toBe("Write a message first.");
  });

  it("allows exactly the maximum length and refuses one more", () => {
    expect(chatMessageSchema.safeParse({ clientId, body: "a".repeat(CHAT_MAX_LENGTH) }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ clientId, body: "a".repeat(CHAT_MAX_LENGTH + 1) }).error?.issues[0]?.message).toBe(
      "A message can be at most 1,000 characters.",
    );
  });

  it("needs a uuid client id and text", () => {
    expect(chatMessageSchema.safeParse({ clientId: "1", body: "hi" }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ body: "hi" }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ clientId, body: 42 }).success).toBe(false);
  });
});

describe("chatRefusal (who may send is the call's own rule)", () => {
  const startsAt = new Date("2026-11-20T09:00:00Z");
  const endsAt = new Date("2026-11-20T09:30:00Z");
  const at = (hhmm: string) => new Date(`2026-11-20T${hhmm}:00Z`);
  const config = { joinOpensMinutesBefore: 10, lateJoinMinutesAfterStart: 30, graceMinutesAfterEnd: 15, tokenTtlSeconds: 600 };
  const joined = { endedAt: null, doctorJoinedAt: at("08:55"), patientJoinedAt: at("09:01") };
  const decide = (overrides: Partial<Parameters<typeof decideAccess>[0]>) =>
    decideAccess({ role: "patient", booking: { status: "in_progress", startsAt, endsAt, paid: true }, call: joined, now: at("09:10"), ...overrides }, config);
  const refusal = (overrides: Partial<Parameters<typeof decideAccess>[0]>) => {
    const decision = decide(overrides);
    return decision.ok ? "ok" : chatRefusal(decision);
  };

  it("allows sending during the call and until the hard stop", () => {
    expect(refusal({})).toBe("ok");
    expect(refusal({ now: at("09:44") })).toBe("ok");
  });

  it("is closed from the hard stop, and ended once the call ended", () => {
    expect(refusal({ now: at("09:45") })).toBe("closed");
    expect(refusal({ call: { ...joined, endedAt: at("09:20") } })).toBe("ended");
    expect(refusal({ booking: { status: "completed", startsAt, endsAt, paid: true } })).toBe("ended");
  });

  it("isn't open before the window, unpaid or cancelled", () => {
    expect(refusal({ now: at("08:49"), call: null, booking: { status: "confirmed", startsAt, endsAt, paid: true } })).toBe("not_active");
    expect(refusal({ booking: { status: "confirmed", startsAt, endsAt, paid: false } })).toBe("not_active");
    expect(refusal({ booking: { status: "cancelled", startsAt, endsAt, paid: true } })).toBe("not_active");
  });
});

describe("mergeMessages", () => {
  const m = (clientId: string, createdAt: string) => ({ clientId, createdAt });

  it("keeps each message once (by client id), the incoming copy winning, oldest first", () => {
    const merged = mergeMessages([m("b", "2026-11-20T09:01:00Z"), m("a", "2026-11-20T09:00:00Z")], [m("b", "2026-11-20T09:01:00Z"), m("c", "2026-11-20T09:02:00Z")]);
    expect(merged.map((x) => x.clientId)).toEqual(["a", "b", "c"]);
  });

  it("orders messages saved in the same instant by client id", () => {
    const same = "2026-11-20T09:00:00.000Z";
    expect(mergeMessages([m("z", same)], [m("y", same)]).map((x) => x.clientId)).toEqual(["y", "z"]);
  });

  it("returns an empty list for nothing", () => {
    expect(mergeMessages([], [])).toEqual([]);
  });
});

describe("mergeMessages with a message still being sent", () => {
  it("replaces the sending copy with the saved one", () => {
    const sending = { clientId: "k", createdAt: "2026-11-20T09:00:01.000Z", state: "sending" };
    const saved = { clientId: "k", createdAt: "2026-11-20T09:00:00.500Z", state: "sent" };
    expect(mergeMessages([sending], [saved])).toEqual([saved]);
  });
});
