import { describe, expect, it } from "vitest";
import { cleanFileName, fileWindow, fitWithin, formatFileSize, sniffType } from "./files";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((value) => (typeof value === "string" ? [...value].map((c) => c.charCodeAt(0)) : [value])));

describe("sniffType", () => {
  it("recognises each allowed type by its first bytes", () => {
    expect(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe("image/jpeg");
    expect(sniffType(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(sniffType(bytes("RIFF", 1, 2, 3, 4, "WEBPVP8 "))).toBe("image/webp");
    expect(sniffType(bytes("%PDF-1.7\n"))).toBe("application/pdf");
  });

  it("refuses everything else, whatever the file claims to be", () => {
    expect(sniffType(bytes("hello, I am a png"))).toBeNull();
    expect(sniffType(bytes("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(sniffType(bytes("<html><script>"))).toBeNull();
    expect(sniffType(bytes("RIFF", 1, 2, 3, 4, "WAVE"))).toBeNull();
    expect(sniffType(bytes("GIF89a"))).toBeNull();
    expect(sniffType(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffType(new Uint8Array())).toBeNull();
  });
});

describe("cleanFileName", () => {
  it("keeps a normal name and sets the extension from the real type", () => {
    expect(cleanFileName("Lab result.pdf", "application/pdf")).toBe("Lab result.pdf");
    expect(cleanFileName("IMG_2034.HEIC", "image/jpeg")).toBe("IMG_2034.jpg");
    expect(cleanFileName("scan.png", "image/jpeg")).toBe("scan.jpg");
  });

  it("drops folders, control characters and leading dots", () => {
    expect(cleanFileName("C:\\Users\\ada\\scan.png", "image/png")).toBe("scan.png");
    expect(cleanFileName("../../etc/passwd", "application/pdf")).toBe("passwd.pdf");
    expect(cleanFileName("a\u0000b\nc<>?.jpg", "image/jpeg")).toBe("abc.jpg");
    expect(cleanFileName(".hidden.pdf", "application/pdf")).toBe("hidden.pdf");
  });

  it("falls back when nothing is left, and caps the length", () => {
    expect(cleanFileName("", "image/webp")).toBe("image.webp");
    expect(cleanFileName("...", "application/pdf")).toBe("document.pdf");
    const long = cleanFileName(`${"x".repeat(300)}.pdf`, "application/pdf");
    expect(long).toHaveLength(120);
    expect(long.endsWith(".pdf")).toBe(true);
  });
});

describe("fitWithin", () => {
  it("shrinks the longest side to the limit, keeping the shape", () => {
    expect(fitWithin(4032, 3024, 2400)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin(3024, 4032, 2400)).toEqual({ width: 1800, height: 2400 });
  });

  it("never enlarges", () => {
    expect(fitWithin(800, 600, 2400)).toEqual({ width: 800, height: 600 });
  });
});

describe("fileWindow", () => {
  const endsAt = new Date("2026-11-20T09:30:00Z");
  const DAY = 86_400_000;
  const at = (ms: number) => new Date(endsAt.getTime() + ms);

  it("is open from booking until 7 days after a completed consultation", () => {
    expect(fileWindow({ status: "confirmed", paid: true, endsAt }, at(-10 * DAY))).toBe("open");
    expect(fileWindow({ status: "in_progress", paid: true, endsAt }, at(0))).toBe("open");
    expect(fileWindow({ status: "completed", paid: true, endsAt }, at(7 * DAY - 1))).toBe("open");
    expect(fileWindow({ status: "completed", paid: true, endsAt }, at(7 * DAY))).toBe("closed");
  });

  it("is closed when unpaid, cancelled or missed", () => {
    expect(fileWindow({ status: "confirmed", paid: false, endsAt }, at(-DAY))).toBe("closed");
    expect(fileWindow({ status: "pending_payment", paid: false, endsAt }, at(-DAY))).toBe("closed");
    expect(fileWindow({ status: "cancelled", paid: true, endsAt }, at(-DAY))).toBe("closed");
    expect(fileWindow({ status: "no_show", paid: true, endsAt }, at(DAY))).toBe("closed");
  });
});

describe("formatFileSize", () => {
  it("reads naturally", () => {
    expect(formatFileSize(340_000)).toBe("340 KB");
    expect(formatFileSize(1_234_567)).toBe("1.2 MB");
    expect(formatFileSize(12)).toBe("1 KB");
  });
});
