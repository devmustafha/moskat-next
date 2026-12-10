/**
 * Access check for sign-in, roles and the protected areas, over HTTP against a running site:
 *
 *   npm run auth:check -- --base-url http://localhost:3000   (or a Vercel preview URL)
 *
 * Creates patients A and B, doctors X and Y (linked to two doctor profiles), an unlinked doctor Z
 * and an admin, gives them bookings, then asserts what each may see, plus session, cookie and
 * abuse rules. Everything it creates is deleted at the end.
 *
 * Uses the owner DATABASE_URL from .env for setup, so it must point at the database behind
 * `--base-url`. It refuses to run against production (DATABASE_URL_MAIN, or PRODUCTION_URL if set).
 * When the site can issue Agora tokens, it also checks the call's attendance, status and "End for
 * both" endpoints, and the password reset flow (with tokens it creates itself, as no email is read).
 * It runs the daily maintenance job once, and ends by tripping the sign-in rate limit, which blocks
 * sign-in from this machine for a minute.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { createInviteToken } from "@/lib/auth/invite-token";
import { withDb } from "@/lib/db/client";
import { runMaintenance } from "@/lib/db/maintenance";
import { siteConfig } from "@/lib/site";

try {
  process.loadEnvFile();
} catch {}

const { values } = parseArgs({ options: { "base-url": { type: "string" } } });
const base = values["base-url"]?.replace(/\/$/, "");
const { DATABASE_URL, DATABASE_URL_MAIN, PRODUCTION_URL } = process.env;
if (!base) throw new Error("Usage: npm run auth:check -- --base-url <site origin>");
if (!DATABASE_URL) throw new Error("Set DATABASE_URL (the database behind --base-url).");
if ((PRODUCTION_URL && base === PRODUCTION_URL.replace(/\/$/, "")) || DATABASE_URL === DATABASE_URL_MAIN) {
  throw new Error("Refusing to run against production.");
}

const origin = new URL(base).origin;
const secure = origin.startsWith("https://");
const run = Date.now().toString(36);
const password = randomBytes(12).toString("base64url");
const emailOf = (who: string) => `check-${run}-${who.toLowerCase()}@example.test`;

// Results ------------------------------------------------------------------------------------

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
}

// HTTP with a cookie jar per user -----------------------------------------------------------

const NETWORK_ERRORS = /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket/i;

class Visitor {
  cookies = new Map<string, string>();
  lastSetCookie: string[] = [];

  async request(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { origin, ...init.headers };
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    // A FormData body (file uploads) sets its own multipart content type.
    const isForm = init.body instanceof FormData;
    if (init.body !== undefined && !isForm) headers["content-type"] = "application/json";
    // Retry dropped connections (slow links); never retry a response.
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(`${base}${path}`, {
          method: init.method ?? "GET",
          headers,
          body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
          redirect: "manual",
          signal: AbortSignal.timeout(90_000),
        });
        this.lastSetCookie = response.headers.getSetCookie();
        for (const line of this.lastSetCookie) {
          const [pair] = line.split(";");
          const at = pair.indexOf("=");
          const name = pair.slice(0, at);
          const value = pair.slice(at + 1);
          // Better Auth clears cookies with an empty value / Max-Age=0.
          if (!value || /max-age=0/i.test(line)) this.cookies.delete(name);
          else this.cookies.set(name, value);
        }
        return response;
      } catch (error) {
        if (attempt >= 5 || !(error instanceof Error) || !NETWORK_ERRORS.test(`${error.message} ${String(error.cause)}`)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      }
    }
  }

  post(path: string, body: unknown = {}, headers?: Record<string, string>) {
    return this.request(path, { method: "POST", body, headers });
  }
}

/** Status of a page, and where a redirect points (path + search). */
async function page(visitor: Visitor, path: string) {
  const response = await visitor.request(path);
  const location = response.headers.get("location");
  await response.body?.cancel();
  return { status: response.status, location: location ? new URL(location, base).pathname + new URL(location, base).search : null, response };
}

async function text(visitor: Visitor, path: string) {
  const response = await visitor.request(path);
  return { status: response.status, body: await response.text() };
}

// Owner database, for setup ----------------------------------------------------------------

async function sql<T = Record<string, unknown>>(query: string, params: unknown[] = []): Promise<T[]> {
  for (let attempt = 1; ; attempt++) {
    const client = new Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 30_000 });
    client.on("error", () => {});
    try {
      await client.connect();
      return (await client.query(query, params)).rows as T[];
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      const network = ["ETIMEDOUT", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "EAI_AGAIN", "ENOTFOUND"].includes(code);
      if (!network || attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    } finally {
      await client.end().catch(() => {});
    }
  }
}

// The check --------------------------------------------------------------------------------

const who = ["A", "B", "X", "Y", "Z", "Admin"] as const;
type Who = (typeof who)[number];
const visitors = Object.fromEntries(who.map((name) => [name, new Visitor()])) as Record<Who, Visitor>;
const ids = {} as Record<Who, string>;
const linkedSlugs: string[] = [];

async function signUp(name: Who) {
  const response = await visitors[name].post("/api/auth/sign-up/email", { name: `Check ${name} ${run}`, email: emailOf(name), password });
  if (response.status !== 200) throw new Error(`Sign-up for ${name} failed with ${response.status}: ${await response.text()}`);
  ids[name] = ((await response.json()) as { user: { id: string } }).user.id;
}

/**
 * Inserts a booking for setup, far in the future so it never collides with real ones (unless
 * `startsAt` is given).
 */
async function insertBooking(slug: string, patient: Who, status: "confirmed" | "cancelled" | "completed" | "in_progress", hourOffset: number, startsAt = startFor(hourOffset)) {
  const [row] = await sql<{ id: string; reference: string }>(
    `insert into consultation_bookings
       (reference, manage_token_hash, doctor_id, starts_at, ends_at, status, fee_cents, currency,
        patient_name, patient_email, patient_user_id, consented_at, cancelled_at, cancelled_by)
     select $1, encode(sha256(convert_to(gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'), d.id,
            $2::timestamptz, $2::timestamptz + make_interval(mins => d.consultation_minutes), $3::booking_status,
            d.consultation_fee_cents, d.currency, $4, $5, $6, now(),
            case when $3 = 'cancelled' then now() end, case when $3 = 'cancelled' then 'patient'::cancelled_by end
     from doctors d where d.slug = $7
     returning id, reference`,
    [`CHK-${run.slice(-5).toUpperCase()}${hourOffset}`, startsAt, status, `Check ${patient} ${run}`, emailOf(patient), ids[patient], slug],
  );
  if (!row) throw new Error(`Doctor ${slug} not found`);
  return row;
}

/** A start time in 2099, unique per run, on the hour; offsets are 3 h apart so bookings never overlap. */
function startFor(slot: number) {
  const hours = (Number.parseInt(run, 36) % 2000) * 4 * 3 + slot * 3;
  return new Date(Date.UTC(2099, 0, 1) + hours * 3_600_000).toISOString();
}

/** The session token inside a Better Auth session cookie ("<token>.<signature>"). */
function sessionToken(visitor: Visitor) {
  const value = [...visitor.cookies].find(([name]) => name.endsWith("moskat.session_token"))?.[1];
  return value ? decodeURIComponent(value).split(".")[0] : null;
}

try {
  console.log(`Checking ${base} (run ${run})\n`);

  // Signed out.
  {
    const visitor = new Visitor();
    for (const path of ["/account", "/account/bookings", "/doctor/queue", "/doctor/consultations", "/doctor/hours", "/doctor/profile", "/admin/doctors"]) {
      const r = await page(visitor, path);
      check(`signed out: ${path} → sign-in`, r.status >= 300 && r.status < 400 && r.location === `/sign-in?next=${encodeURIComponent(path)}`, `${r.status} ${r.location}`);
    }
  }

  // Accounts.
  for (const name of who) await signUp(name);
  const [slugX, slugY] = (
    await sql<{ slug: string }>("select slug from doctors where is_active and user_id is null order by sort_order, name limit 2")
  ).map((row) => row.slug);
  if (!slugY) throw new Error("Need two active, unlinked doctor profiles");
  const [{ id: doctorIdX }] = await sql<{ id: number }>("select id from doctors where slug = $1", [slugX]);
  await sql("update users set role = 'doctor' where id = any($1)", [[ids.X, ids.Y, ids.Z]]);
  await sql("update users set role = 'admin' where id = $1", [ids.Admin]);
  for (const [name, slug] of [["X", slugX], ["Y", slugY]] as const) {
    await sql("update doctors set user_id = $1 where slug = $2 and user_id is null", [ids[name], slug]);
    linkedSlugs.push(slug);
  }
  const AX = await insertBooking(slugX, "A", "confirmed", 0);
  const BY = await insertBooking(slugY, "B", "confirmed", 1);
  const AY = await insertBooking(slugY, "A", "cancelled", 2);
  console.log(`Setup: X → ${slugX}, Y → ${slugY}, Z unlinked; bookings A–X ${AX.reference}, B–Y ${BY.reference}, A–Y ${AY.reference} (cancelled)\n`);

  // Cookie attributes, from A's sign-up response.
  {
    const visitor = new Visitor();
    await visitor.post("/api/auth/sign-in/email", { email: emailOf("A"), password });
    const cookie = visitor.lastSetCookie.find((line) => line.includes("moskat.session_token="));
    const name = cookie?.split("=")[0];
    check("session cookie name", name === (secure ? "__Secure-moskat.session_token" : "moskat.session_token"), name);
    check("session cookie is HttpOnly, SameSite=Lax, Path=/", Boolean(cookie && /httponly/i.test(cookie) && /samesite=lax/i.test(cookie) && /path=\//i.test(cookie)), cookie?.split(";").slice(1).join(";"));
    check("session cookie is Secure on https", !secure || Boolean(cookie && /;\s*secure/i.test(cookie)));
    check("session cookie has no Domain (host-only)", Boolean(cookie && !/domain=/i.test(cookie)));
  }

  // Privacy headers on signed-in pages.
  {
    const { response } = await page(visitors.A, "/account");
    const h = response.headers;
    check("/account: Cache-Control private, no-store", h.get("cache-control")?.includes("no-store") === true, h.get("cache-control") ?? "");
    check("/account: X-Robots-Tag noindex", h.get("x-robots-tag")?.includes("noindex") === true, h.get("x-robots-tag") ?? "");
    check("/account: Referrer-Policy no-referrer", h.get("referrer-policy") === "no-referrer", h.get("referrer-policy") ?? "");
  }

  // Patient A.
  {
    const list = await text(visitors.A, "/account/bookings");
    check("A: /account/bookings 200 with A's booking only", list.status === 200 && list.body.includes(AX.reference) && !list.body.includes(BY.reference), `${list.status}`);
    let r = await page(visitors.A, `/account/bookings/${BY.id}`);
    check("A: B's booking is 404", r.status === 404, `${r.status}`);
    for (const path of ["/doctor/queue", "/doctor/consultations", `/doctor/consultations/${AX.id}`, "/doctor/hours", "/doctor/profile", "/admin/bookings"]) {
      r = await page(visitors.A, path);
      check(`A: ${path} 403`, r.status === 403, `${r.status}`);
    }
    let res = await visitors.A.post("/api/auth/admin/create-user", { email: emailOf("sneaky"), password, name: "Sneaky", role: "admin" });
    check("A: POST admin/create-user 403", res.status === 403, `${res.status}`);
    res = await visitors.A.post("/api/auth/admin/set-role", { userId: ids.A, role: "admin" });
    check("A: POST admin/set-role 403", res.status === 403, `${res.status}`);
  }

  // Doctors.
  {
    const queue = await text(visitors.X, "/doctor/queue");
    check("X: /doctor/queue 200 with X's bookings only", queue.status === 200 && queue.body.includes(AX.reference) && !queue.body.includes(BY.reference), `${queue.status}`);
    let r = await page(visitors.X, `/doctor/patients/${ids.A}`);
    check("X: /doctor/patients/<A> 200", r.status === 200, `${r.status}`);
    r = await page(visitors.X, `/doctor/patients/${ids.B}`);
    check("X: /doctor/patients/<B> 404 (B only booked Y)", r.status === 404, `${r.status}`);
    r = await page(visitors.Y, `/doctor/patients/${ids.A}`);
    check("Y: /doctor/patients/<A> 404 (A's only booking with Y is cancelled)", r.status === 404, `${r.status}`);
    for (const path of ["/admin/doctors", "/account/bookings"]) {
      r = await page(visitors.X, path);
      check(`X: ${path} 403`, r.status === 403, `${r.status}`);
    }
    for (const path of ["/doctor/hours", "/doctor/profile", "/doctor/consultations", `/doctor/consultations/${AX.id}`]) {
      r = await page(visitors.X, path);
      check(`X: ${path} 200`, r.status === 200, `${r.status}`);
    }
    r = await page(visitors.X, `/doctor/consultations/${BY.id}`);
    check("X: /doctor/consultations/<B–Y> 404 (Y's booking)", r.status === 404, `${r.status}`);
    r = await page(visitors.Y, `/doctor/consultations/${AX.id}`);
    check("Y: /doctor/consultations/<A–X> 404 (X's booking)", r.status === 404, `${r.status}`);
    r = await page(visitors.X, "/doctor/consultations/not-a-uuid");
    check("X: /doctor/consultations/<malformed> 404", r.status === 404, `${r.status}`);
    for (const path of ["/doctor/queue", "/doctor/consultations", "/doctor/hours", "/doctor/profile"]) {
      r = await page(visitors.Z, path);
      check(`Z (unlinked): ${path} → not-linked page`, r.status >= 300 && r.status < 400 && r.location === "/doctor/not-linked", `${r.status} ${r.location}`);
    }
    const notLinked = await text(visitors.Z, "/doctor/not-linked");
    check("Z: not-linked page shows no bookings", notLinked.status === 200 && !notLinked.body.includes("CHK-"), `${notLinked.status}`);
  }

  // Consultation summaries: only the booking's doctor and patient read them.
  {
    const pastStart = new Date(new Date(startFor(9)).getTime() - 98 * 365 * 86_400_000).toISOString();
    const done = await insertBooking(slugX, "A", "completed", 9, pastStart);
    const marker = `Summarycheck${run}`;
    await sql("insert into consultation_notes (booking_id, summary, plan) values ($1, $2, $3)", [done.id, `${marker} discussed`, `${marker} plan`]);
    const shows = async (visitor: Visitor, path: string) => {
      const r = await text(visitor, path);
      return { status: r.status, has: r.body.includes(marker) };
    };
    let r = await shows(visitors.X, `/doctor/consultations/${done.id}`);
    check("X: own consultation shows its summary", r.status === 200 && r.has, `${r.status}`);
    r = await shows(visitors.X, `/doctor/patients/${ids.A}`);
    check("X: patient page shows the summary", r.status === 200 && r.has, `${r.status}`);
    r = await shows(visitors.A, `/account/bookings/${done.id}`);
    check("A: own booking shows the summary", r.status === 200 && r.has, `${r.status}`);
    r = await shows(visitors.B, `/account/bookings/${done.id}`);
    check("B: A's booking 404, no summary", r.status === 404 && !r.has, `${r.status}`);
    r = await shows(visitors.Y, `/doctor/consultations/${done.id}`);
    check("Y: X's consultation 404, no summary", r.status === 404 && !r.has, `${r.status}`);
    r = await shows(visitors.Admin, "/admin/bookings");
    check("Admin: /admin/bookings shows no summary", r.status === 200 && !r.has, `${r.status}`);
    const live = await insertBooking(slugX, "A", "in_progress", 10, new Date(new Date(pastStart).getTime() + 6 * 3_600_000).toISOString());
    const form = await text(visitors.X, `/doctor/consultations/${live.id}`);
    check("X: consultation under way shows the summary form", form.status === 200 && form.body.includes('name="summary"') && form.body.includes('name="plan"'), `${form.status}`);
    const locked = await text(visitors.X, `/doctor/consultations/${done.id}`);
    check("X: a summary past its window has no form", locked.status === 200 && !locked.body.includes('name="summary"'), `${locked.status}`);
  }

  // Video call tokens (before the session checks below, which sign people out).
  {
    const tokenFor = async (visitor: Visitor, bookingId: string, headers?: Record<string, string>) => {
      const response = await visitor.post(`/api/consultations/${bookingId}/token`, {}, headers);
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      return { status: response.status, body, cacheControl: response.headers.get("cache-control") ?? "" };
    };
    const pay = (bookingId: string) =>
      sql(
        `insert into payments (booking_id, reference, amount_minor, currency, status, paid_at)
         select id, 'CHK-PAY-' || reference, fee_cents, currency, 'succeeded', now() from consultation_bookings where id = $1`,
        [bookingId],
      );

    // A paid consultation with X that started a minute ago, so its call is open now.
    const live = await insertBooking(slugX, "A", "confirmed", 3, new Date(Math.floor(Date.now() / 60_000) * 60_000 - 60_000).toISOString());
    await pay(live.id);

    let r = await tokenFor(new Visitor(), live.id);
    check("token: signed out → 401", r.status === 401, `${r.status}`);
    r = await tokenFor(visitors.A, live.id, { origin: "https://evil.example" });
    check("token: from another origin → 403", r.status === 403, `${r.status}`);
    for (const [name, label] of [["B", "another patient"], ["Y", "another doctor"], ["Z", "an unlinked doctor"], ["Admin", "an admin"]] as const) {
      r = await tokenFor(visitors[name], live.id);
      check(`token: ${label} (${name}) → 404`, r.status === 404 && r.body.error === "not_found", `${r.status} ${String(r.body.error)}`);
    }
    r = await tokenFor(visitors.A, BY.id);
    check("token: A for B's booking → 404", r.status === 404, `${r.status}`);
    r = await tokenFor(visitors.A, AX.id);
    check("token: confirmed but unpaid → 409 not_paid", r.status === 409 && r.body.error === "not_paid", `${r.status} ${String(r.body.error)}`);
    await pay(AX.id);
    r = await tokenFor(visitors.A, AX.id);
    check("token: paid, before the window → 403 too_early", r.status === 403 && r.body.error === "too_early" && typeof r.body.opensAt === "string", `${r.status} ${String(r.body.error)}`);
    r = await tokenFor(visitors.A, AY.id);
    check("token: cancelled → 409", r.status === 409 && r.body.error === "cancelled", `${r.status} ${String(r.body.error)}`);

    // In-call chat: the call's own access rule, its own endpoint. Works before any token.
    const chatMarker = `Chatcheck${run}`;
    const chatApi = async (visitor: Visitor, bookingId: string, body?: unknown, headers?: Record<string, string>, query = "") => {
      const path = `/api/consultations/${bookingId}/messages${query}`;
      const response = body === undefined ? await visitor.request(path, { headers }) : await visitor.request(path, { method: "POST", body, headers });
      const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      return { status: response.status, body: json, cacheControl: response.headers.get("cache-control") ?? "" };
    };
    {
      const clientId = randomUUID();
      let m = await chatApi(visitors.A, live.id, { clientId, body: `${chatMarker} from patient` });
      const sent = m.body.message as { sender?: string; clientId?: string } | undefined;
      check("chat: the patient sends → 200, sender patient", m.status === 200 && sent?.sender === "patient" && sent.clientId === clientId, `${m.status}`);
      m = await chatApi(visitors.A, live.id, { clientId, body: `${chatMarker} from patient` });
      check("chat: the same clientId again → 200", m.status === 200, `${m.status}`);
      m = await chatApi(visitors.X, live.id, { clientId: randomUUID(), body: `${chatMarker} from doctor`, sender: "patient" });
      check("chat: the doctor sends; a sender in the body is ignored", m.status === 200 && (m.body.message as { sender?: string }).sender === "doctor", `${m.status}`);
      m = await chatApi(visitors.X, live.id);
      const list = (m.body.messages ?? []) as { sender: string; body: string }[];
      check(
        "chat: the doctor reads both, once each, never cached",
        m.status === 200 && list.length === 2 && list[0]?.sender === "patient" && m.body.canSend === true && m.cacheControl.includes("no-store"),
        `${m.status} ${list.length}`,
      );
      m = await chatApi(visitors.A, live.id, undefined, undefined, `?after=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`);
      check("chat: after a later time → none", m.status === 200 && Array.isArray(m.body.messages) && m.body.messages.length === 0, `${m.status}`);
      m = await chatApi(visitors.A, live.id, undefined, undefined, "?after=yesterday");
      check("chat: a malformed after → 400", m.status === 400, `${m.status}`);
      m = await chatApi(new Visitor(), live.id);
      check("chat: signed out → 401", m.status === 401, `${m.status}`);
      for (const [name, visitor] of [["another patient", visitors.B], ["another doctor", visitors.Y], ["an admin", visitors.Admin]] as const) {
        m = await chatApi(visitor, live.id);
        check(`chat: ${name} reads → 404`, m.status === 404 && !JSON.stringify(m.body).includes(chatMarker), `${m.status}`);
        m = await chatApi(visitor, live.id, { clientId: randomUUID(), body: "hello" });
        check(`chat: ${name} sends → 404`, m.status === 404, `${m.status}`);
      }
      m = await chatApi(visitors.A, live.id, { clientId: randomUUID(), body: "hello" }, { origin: "https://evil.example" });
      check("chat: from another origin → 403", m.status === 403, `${m.status}`);
      m = await chatApi(visitors.A, live.id, { clientId: randomUUID(), body: "   " });
      check("chat: an empty message → 400", m.status === 400, `${m.status}`);
      m = await chatApi(visitors.A, live.id, { clientId: randomUUID(), body: "a".repeat(1001) });
      check("chat: 1,001 characters → 400", m.status === 400, `${m.status}`);
      m = await chatApi(visitors.A, AX.id, { clientId: randomUUID(), body: "too early" });
      check("chat: before the call opens → 409 not_active", m.status === 409 && m.body.error === "not_active", `${m.status} ${String(m.body.error)}`);
      m = await chatApi(visitors.A, AY.id, { clientId: randomUUID(), body: "cancelled" });
      check("chat: a cancelled booking → 409 not_active", m.status === 409 && m.body.error === "not_active", `${m.status} ${String(m.body.error)}`);
    }

    // Results and images: the call's participants only, real types by their bytes, 4 MB, uploader-only deletes.
    const fileMarker = `Resultcheck${run}`;
    {
      const filesPath = (bookingId: string, fileId = "") => `/api/consultations/${bookingId}/files${fileId ? `/${fileId}` : ""}`;
      const form = (bytes: Uint8Array, name: string, clientId = randomUUID(), thumbnail?: Uint8Array) => {
        const data = new FormData();
        data.append("clientId", clientId);
        data.append("file", new Blob([Uint8Array.from(bytes)]), name);
        if (thumbnail) data.append("thumbnail", new Blob([Uint8Array.from(thumbnail)]), "preview.jpg");
        return data;
      };
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...randomBytes(64)]);
      const upload = async (visitor: Visitor, bookingId: string, data: FormData, headers?: Record<string, string>) => {
        const response = await visitor.request(filesPath(bookingId), { method: "POST", body: data, headers });
        return { status: response.status, body: (await response.json().catch(() => ({}))) as { file?: { id: string; name: string; uploadedBy: string }; error?: string } };
      };

      let u = await upload(visitors.A, live.id, form(png, "C:\\photos\\scan.PNG"));
      check("files: the patient uploads a PNG (name cleaned, uploader from the session)", u.status === 200 && u.body.file?.name === "scan.png" && u.body.file.uploadedBy === "patient", `${u.status} ${JSON.stringify(u.body)}`);
      const imageId = u.body.file?.id ?? "";
      const listed = await visitors.X.request(filesPath(live.id));
      const listBody = (await listed.json().catch(() => ({}))) as { files?: { id: string }[] };
      check("files: the doctor lists it, never cached", listed.status === 200 && listBody.files?.some((f) => f.id === imageId) === true && listed.headers.get("cache-control")?.includes("no-store") === true, `${listed.status}`);
      const download = await visitors.X.request(filesPath(live.id, imageId));
      const bytes = new Uint8Array(await download.arrayBuffer());
      const h = download.headers;
      check(
        "files: the doctor downloads the same bytes, as image/png, inline, nosniff, sandboxed, never cached",
        download.status === 200 && bytes.length === png.length && bytes.every((b, i) => b === png[i]) && h.get("content-type") === "image/png" &&
          h.get("x-content-type-options") === "nosniff" && h.get("content-security-policy")?.includes("sandbox") === true &&
          h.get("cache-control")?.includes("no-store") === true && h.get("content-disposition")?.startsWith("inline") === true,
        `${download.status} ${h.get("content-type")} ${h.get("content-disposition")}`,
      );

      // Previews: an image without one falls back to itself; one sent with it is what ?size=preview serves.
      const fallback = await visitors.X.request(`${filesPath(live.id, imageId)}?size=preview`);
      const fallbackBytes = new Uint8Array(await fallback.arrayBuffer());
      check("files: ?size=preview without a preview serves the image itself", fallback.status === 200 && fallback.headers.get("content-type") === "image/png" && fallbackBytes.length === png.length, `${fallback.status} ${fallback.headers.get("content-type")}`);
      const thumb = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...randomBytes(32)]);
      u = await upload(visitors.A, live.id, form(png, "with-preview.png", randomUUID(), thumb));
      const withPreview = await visitors.X.request(`${filesPath(live.id, u.body.file?.id ?? "")}?size=preview`);
      const previewBytes = new Uint8Array(await withPreview.arrayBuffer());
      check(
        "files: ?size=preview serves the uploaded preview, as JPEG",
        u.status === 200 && withPreview.status === 200 && withPreview.headers.get("content-type") === "image/jpeg" && previewBytes.length === thumb.length,
        `${u.status}/${withPreview.status} ${withPreview.headers.get("content-type")}`,
      );
      u = await upload(visitors.A, live.id, form(png, "bad-preview.png", randomUUID(), png));
      check("files: a preview that isn't a JPEG → 400", u.status === 400, `${u.status}`);

      const pdf = new TextEncoder().encode(`%PDF-1.4\n% ${fileMarker}\n`);
      u = await upload(visitors.X, live.id, form(pdf, `${fileMarker}.pdf`));
      check("files: the doctor uploads a PDF", u.status === 200 && u.body.file?.uploadedBy === "doctor", `${u.status}`);
      const pdfWithPreview = await upload(visitors.X, live.id, form(pdf, "x.pdf", randomUUID(), thumb));
      check("files: a preview sent with a PDF → 400", pdfWithPreview.status === 400, `${pdfWithPreview.status}`);
      const pdfDownload = await visitors.A.request(filesPath(live.id, u.body.file?.id ?? ""));
      await pdfDownload.body?.cancel();
      check("files: a PDF always downloads (attachment)", pdfDownload.status === 200 && pdfDownload.headers.get("content-disposition")?.startsWith("attachment") === true, pdfDownload.headers.get("content-disposition") ?? "");

      for (const [name, visitor] of [["another patient", visitors.B], ["another doctor", visitors.Y], ["an admin", visitors.Admin]] as const) {
        const list = await visitor.request(filesPath(live.id));
        await list.body?.cancel();
        const file = await visitor.request(filesPath(live.id, imageId));
        await file.body?.cancel();
        const sent = await upload(visitor, live.id, form(png, "x.png"));
        check(`files: ${name} → 404 to list, download and upload`, list.status === 404 && file.status === 404 && sent.status === 404, `${list.status}/${file.status}/${sent.status}`);
      }
      const anonymous = await new Visitor().request(filesPath(live.id, imageId));
      await anonymous.body?.cancel();
      check("files: signed out → 401", anonymous.status === 401, `${anonymous.status}`);
      u = await upload(visitors.A, live.id, form(png, "x.png"), { origin: "https://evil.example" });
      check("files: an upload from another origin → 403", u.status === 403, `${u.status}`);
      u = await upload(visitors.A, live.id, form(new TextEncoder().encode("<svg onload=alert(1)></svg>"), "innocent.png"));
      check("files: a non-image named .png → 400", u.status === 400, `${u.status}`);
      u = await upload(visitors.A, live.id, form(new Uint8Array(4_100_000).fill(0x25), "big.pdf"));
      check("files: over 4 MB → 413", u.status === 413, `${u.status}`);
      u = await upload(visitors.A, AX.id, form(png, "ahead.png"));
      check("files: a paid booking days ahead → 200 (the doctor can look before the call)", u.status === 200, `${u.status}`);
      const unpaid = await insertBooking(slugX, "A", "confirmed", 11);
      u = await upload(visitors.A, unpaid.id, form(png, "x.png"));
      check("files: an unpaid booking → 403 closed", u.status === 403 && u.body.error === "closed", `${u.status} ${String(u.body.error)}`);
      u = await upload(visitors.A, AY.id, form(png, "x.png"));
      check("files: a cancelled booking → 403 closed", u.status === 403 && u.body.error === "closed", `${u.status} ${String(u.body.error)}`);

      let removed = await visitors.X.request(filesPath(live.id, imageId), { method: "DELETE" });
      check("files: the doctor can't delete the patient's file → 403", removed.status === 403, `${removed.status}`);
      removed = await visitors.A.request(filesPath(live.id, imageId), { method: "DELETE", headers: { origin: "https://evil.example" } });
      check("files: a delete from another origin → 403", removed.status === 403, `${removed.status}`);
      removed = await visitors.A.request(filesPath(live.id, imageId), { method: "DELETE" });
      const gone = await visitors.A.request(filesPath(live.id, imageId));
      await gone.body?.cancel();
      check("files: the patient deletes their own file → 204, then 404", removed.status === 204 && gone.status === 404, `${removed.status}/${gone.status}`);
    }

    const patient = await tokenFor(visitors.A, live.id);
    if (patient.status === 503) {
      console.log("NOTE  token: issuing skipped (503): set AGORA_APP_ID and AGORA_APP_CERTIFICATE on the site to check it");
    } else {
      const doctor = await tokenFor(visitors.X, live.id);
      check(
        "token: the patient gets one as uid 2",
        patient.status === 200 && patient.body.uid === 2 && patient.body.role === "patient" && typeof patient.body.token === "string",
        `${patient.status} uid=${String(patient.body.uid)}`,
      );
      check(
        "token: the doctor gets one as uid 1, for the same random channel",
        doctor.status === 200 && doctor.body.uid === 1 && doctor.body.channel === patient.body.channel && /^[0-9a-f]{32}$/.test(String(patient.body.channel)),
        `${doctor.status} uid=${String(doctor.body.uid)}`,
      );
      check("token: response is never cached", patient.cacheControl.includes("no-store"), patient.cacheControl);
      const pe = patient.body.encryption as { mode?: string; secret?: string; salt?: string } | undefined;
      const de = doctor.body.encryption as typeof pe;
      check(
        "token: media encryption is aes-256-gcm2, the same secret and salt for both",
        pe?.mode === "aes-256-gcm2" && typeof pe.secret === "string" && pe.secret.length >= 32 && typeof pe.salt === "string" && pe.secret === de?.secret && pe.salt === de?.salt,
        `mode=${String(pe?.mode)} same=${String(pe?.secret === de?.secret && pe?.salt === de?.salt)}`,
      );

      // Attendance, status and "End for both" (needs the call row the tokens created).
      const callApi = async (visitor: Visitor, bookingId: string, action: "attendance" | "end" | "status", body?: unknown, headers?: Record<string, string>) => {
        const path = `/api/consultations/${bookingId}/${action}`;
        const response = action === "status" ? await visitor.request(path, { headers }) : await visitor.request(path, { method: "POST", body: body ?? {}, headers });
        const json = response.status === 204 ? {} : ((await response.json().catch(() => ({}))) as Record<string, unknown>);
        return { status: response.status, body: json, cacheControl: response.headers.get("cache-control") ?? "" };
      };
      const joined = { event: "joined" };

      let c = await callApi(new Visitor(), live.id, "attendance", joined);
      check("attendance: signed out → 401", c.status === 401, `${c.status}`);
      c = await callApi(visitors.A, live.id, "attendance", joined, { origin: "https://evil.example" });
      check("attendance: from another origin → 403", c.status === 403, `${c.status}`);
      c = await callApi(visitors.A, live.id, "attendance", { event: "teleported" });
      check("attendance: unknown event → 400", c.status === 400, `${c.status}`);
      c = await callApi(visitors.B, live.id, "attendance", joined);
      check("attendance: another patient → 404", c.status === 404, `${c.status}`);
      c = await callApi(visitors.A, AX.id, "attendance", joined);
      check("attendance: before any token → 409 no_call", c.status === 409 && c.body.error === "no_call", `${c.status} ${String(c.body.error)}`);

      c = await callApi(visitors.X, live.id, "attendance", joined);
      check("attendance: the doctor joins → 204", c.status === 204, `${c.status}`);
      c = await callApi(visitors.X, live.id, "end");
      check("end: before the patient joined → 409 not_started", c.status === 409 && c.body.error === "not_started", `${c.status} ${String(c.body.error)}`);
      c = await callApi(visitors.A, live.id, "status");
      check("status: not started yet", c.status === 200 && c.body.started === false && c.body.ended === false, `${c.status} ${JSON.stringify(c.body)}`);

      c = await callApi(visitors.A, live.id, "attendance", joined);
      check("attendance: the patient joins → 204", c.status === 204, `${c.status}`);
      const [afterJoin] = await sql<{ status: string; started: boolean }>(
        "select b.status, c.started_at is not null as started from consultation_bookings b join consultation_calls c on c.booking_id = b.id where b.id = $1",
        [live.id],
      );
      check("attendance: both in the call → booking in_progress, started_at set", afterJoin?.status === "in_progress" && afterJoin.started, JSON.stringify(afterJoin));
      c = await callApi(visitors.X, live.id, "status");
      check("status: started, not ended, never cached", c.status === 200 && c.body.started === true && c.body.ended === false && c.cacheControl.includes("no-store"), `${c.status} ${JSON.stringify(c.body)}`);
      c = await callApi(visitors.Y, live.id, "status");
      check("status: another doctor → 404", c.status === 404, `${c.status}`);

      c = await callApi(visitors.A, live.id, "end");
      check("end: the patient → 403 doctor_only", c.status === 403 && c.body.error === "doctor_only", `${c.status} ${String(c.body.error)}`);
      c = await callApi(visitors.Y, live.id, "end");
      check("end: another doctor → 404", c.status === 404, `${c.status}`);
      c = await callApi(visitors.X, live.id, "end", {}, { origin: "https://evil.example" });
      check("end: from another origin → 403", c.status === 403, `${c.status}`);
      const ended = await callApi(visitors.X, live.id, "end");
      check("end: the doctor ends it for both → 200 completed", ended.status === 200 && ended.body.status === "completed" && typeof ended.body.durationSeconds === "number", `${ended.status} ${JSON.stringify(ended.body)}`);
      c = await callApi(visitors.X, live.id, "end");
      check("end: repeating it returns the same end", c.status === 200 && c.body.endedAt === ended.body.endedAt, `${c.status} ${JSON.stringify(c.body)}`);

      c = await callApi(visitors.A, live.id, "status");
      check("status: the patient sees it ended by the doctor", c.status === 200 && c.body.ended === true && c.body.endedBy === "doctor", `${c.status} ${JSON.stringify(c.body)}`);
      r = await tokenFor(visitors.A, live.id);
      check("token: after the end → 409 ended", r.status === 409 && r.body.error === "ended", `${r.status} ${String(r.body.error)}`);
      c = await callApi(visitors.A, live.id, "attendance", joined);
      check("attendance: joining after the end → 409 ended", c.status === 409 && c.body.error === "ended", `${c.status} ${String(c.body.error)}`);
      const late = await chatApi(visitors.A, live.id, { clientId: randomUUID(), body: "after the end" });
      check("chat: sending after the end → 409 ended", late.status === 409 && late.body.error === "ended", `${late.status} ${String(late.body.error)}`);
      const readable = await chatApi(visitors.A, live.id);
      check("chat: still readable after the end, canSend false", readable.status === 200 && readable.body.canSend === false, `${readable.status}`);
      for (const [label, visitor, path, shows] of [
        ["A: booking page shows the chat", visitors.A, `/account/bookings/${live.id}`, true],
        ["X: consultation page shows the chat", visitors.X, `/doctor/consultations/${live.id}`, true],
        ["Admin: /admin/bookings shows no chat", visitors.Admin, "/admin/bookings", false],
      ] as const) {
        const pageText = await text(visitor, path);
        check(label, pageText.status === 200 && pageText.body.includes(chatMarker) === shows, `${pageText.status}`);
      }
      for (const [label, visitor, path, shows] of [
        ["A: booking page lists the shared PDF", visitors.A, `/account/bookings/${live.id}`, true],
        ["X: consultation page lists the shared PDF", visitors.X, `/doctor/consultations/${live.id}`, true],
        ["Admin: /admin/bookings shows no files", visitors.Admin, "/admin/bookings", false],
      ] as const) {
        const pageText = await text(visitor, path);
        check(label, pageText.status === 200 && pageText.body.includes(fileMarker) === shows, `${pageText.status}`);
      }
      const [afterEnd] = await sql<{ status: string; ended_by: string; patient_left: boolean }>(
        "select b.status, c.ended_by, c.patient_left_at is not null as patient_left from consultation_bookings b join consultation_calls c on c.booking_id = b.id where b.id = $1",
        [live.id],
      );
      check("end: booking completed, ended by the doctor, patient marked left", afterEnd?.status === "completed" && afterEnd.ended_by === "doctor" && afterEnd.patient_left, JSON.stringify(afterEnd));
    }
  }

  // Admin.
  {
    for (const path of ["/admin/bookings", "/admin/doctors", "/admin/pricing", "/admin/departments", "/admin/site", "/admin/doctors/new", `/admin/doctors/${doctorIdX}`]) {
      const r = await page(visitors.Admin, path);
      check(`Admin: ${path} 200`, r.status === 200, `${r.status}`);
    }
    for (const path of ["/admin/doctors/999999999", "/admin/doctors/abc"]) {
      const r = await page(visitors.Admin, path);
      check(`Admin: ${path} 404`, r.status === 404, `${r.status}`);
    }
    for (const [name, visitor] of [["A", visitors.A], ["X", visitors.X]] as const) {
      for (const path of ["/admin/doctors/new", `/admin/doctors/${doctorIdX}`, "/admin/site"]) {
        const r = await page(visitor, path);
        check(`${name}: ${path} 403`, r.status === 403, `${r.status}`);
      }
    }
    for (const path of ["/admin/doctors/new", `/admin/doctors/${doctorIdX}`, "/admin/site"]) {
      const r = await page(new Visitor(), path);
      check(`signed out: ${path} → sign-in`, r.status >= 300 && r.status < 400 && r.location === `/sign-in?next=${encodeURIComponent(path)}`, `${r.status} ${r.location}`);
    }
    for (const path of ["/doctor/queue", "/doctor/consultations", `/doctor/consultations/${AX.id}`, "/doctor/hours", "/doctor/profile", `/doctor/patients/${ids.A}`]) {
      const r = await page(visitors.Admin, path);
      check(`Admin: ${path} 403`, r.status === 403, `${r.status}`);
    }
    let res = await visitors.Admin.post("/api/auth/admin/impersonate-user", { userId: ids.X });
    check("Admin: POST admin/impersonate-user 403", res.status === 403, `${res.status}`);
    res = await visitors.Admin.post("/api/auth/admin/set-role", { userId: ids.Admin, role: "patient" });
    check("Admin: set-role on self refused", res.status === 403, `${res.status}`);
    res = await visitors.Admin.post("/api/auth/admin/ban-user", { userId: ids.Admin });
    check("Admin: ban self refused", res.status === 403, `${res.status}`);
  }

  // Sign-up can't choose a role.
  {
    const email = emailOf("rolesignup");
    const res = await new Visitor().post("/api/auth/sign-up/email", { email, password, name: "Role Sneak", role: "admin" });
    const [row] = await sql<{ role: string }>("select role from users where email = $1", [email]);
    check('sign-up with "role":"admin" never creates an admin', (res.status === 400 && !row) || (res.status === 200 && row?.role === "patient"), `${res.status} ${row?.role ?? "no account"}`);
  }

  // Password reset, on an account of its own (a reset signs out every session it has).
  {
    const R = new Visitor();
    const resetEmail = emailOf("reset");
    const signedUp = await R.post("/api/auth/sign-up/email", { name: `Check Reset ${run}`, email: resetEmail, password });
    const resetId = ((await signedUp.json()) as { user: { id: string } }).user.id;

    const known = await new Visitor().post("/api/auth/request-password-reset", { email: resetEmail });
    const unknown = await new Visitor().post("/api/auth/request-password-reset", { email: emailOf("nobody") });
    const [knownBody, unknownBody] = [await known.text(), await unknown.text()];
    check("reset: the same answer for a known and an unknown email", known.status === 200 && unknown.status === 200 && knownBody === unknownBody, `${known.status}/${unknown.status}`);
    const stored = await sql<{ identifier: string }>("select identifier from verifications where value = $1", [resetId]);
    check("reset: the link is stored hashed (no token in the database)", stored.length === 1 && !stored[0].identifier.startsWith("reset-password:"), `${stored.length} rows`);

    // Links with tokens we know: Better Auth stores base64url(SHA-256("reset-password:" + token)).
    const makeLink = async (minutes: number) => {
      const token = randomBytes(18).toString("base64url");
      const identifier = createHash("sha256").update(`reset-password:${token}`).digest("base64url");
      await sql("insert into verifications (identifier, value, expires_at) values ($1, $2, now() + make_interval(mins => $3))", [identifier, resetId, minutes]);
      return token;
    };
    const resetWith = async (token: string, newPassword: string) => (await new Visitor().post("/api/auth/reset-password", { token, newPassword })).status;
    const newPassword = randomBytes(12).toString("base64url");

    let status = await resetWith(await makeLink(-1), newPassword);
    check("reset: an expired link is refused", status === 400, `${status}`);
    status = await resetWith("not-a-real-token", newPassword);
    check("reset: an unknown token is refused", status === 400, `${status}`);
    const token = await makeLink(30);
    status = await resetWith(token, "short");
    check("reset: a password under the minimum is refused", status === 400, `${status}`);
    status = await resetWith(token, newPassword);
    check("reset: a valid link sets the new password", status === 200, `${status}`);
    status = await resetWith(token, `${newPassword}x`);
    check("reset: the link works only once", status === 400, `${status}`);

    const r = await page(R, "/account");
    check("reset: the account's existing sessions are signed out", r.status >= 300 && r.status < 400 && r.location?.startsWith("/sign-in") === true, `${r.status} ${r.location}`);
    const oldStatus = (await new Visitor().post("/api/auth/sign-in/email", { email: resetEmail, password })).status;
    const newStatus = (await new Visitor().post("/api/auth/sign-in/email", { email: resetEmail, password: newPassword })).status;
    check("reset: the old password stops working and the new one works", oldStatus === 401 && newStatus === 200, `old ${oldStatus}, new ${newStatus}`);
  }

  // Doctor invites (lib/auth/invite-token.ts): a long-lived reset token the reset endpoint accepts.
  {
    const inviteEmail = emailOf("invitee");
    const signedUp = await new Visitor().post("/api/auth/sign-up/email", { name: `Check Invitee ${run}`, email: inviteEmail, password });
    const inviteeId = ((await signedUp.json()) as { user: { id: string } }).user.id;
    const first = await withDb(DATABASE_URL, (db) => createInviteToken(db, inviteeId));
    const second = await withDb(DATABASE_URL, (db) => createInviteToken(db, inviteeId));
    const [stored] = await sql<{ rows: number; hours: number }>(
      "select count(*)::int as rows, extract(epoch from max(expires_at) - now()) / 3600 as hours from verifications where value = $1",
      [inviteeId],
    );
    const days = siteConfig.auth.inviteDays;
    check(
      `invite: one link at a time, lasting ${days} days`,
      stored?.rows === 1 && Math.abs(Number(stored.hours) - days * 24) < 0.1,
      `${stored?.rows} rows, ${Number(stored?.hours).toFixed(2)} h`,
    );
    const chosen = randomBytes(12).toString("base64url");
    const setWith = async (token: string) => (await new Visitor().post("/api/auth/reset-password", { token, newPassword: chosen })).status;
    let status = await setWith(first);
    check("invite: an earlier link stops working when a new one is sent", status === 400, `${status}`);
    status = await setWith(second);
    check("invite: the link sets the password", status === 200, `${status}`);
    status = (await new Visitor().post("/api/auth/sign-in/email", { email: inviteEmail, password: chosen })).status;
    check("invite: signing in with the chosen password works", status === 200, `${status}`);
    status = await setWith(second);
    check("invite: the link works only once", status === 400, `${status}`);
    const setPage = await page(new Visitor(), "/set-password");
    check("/set-password: 200, never cached", setPage.status === 200 && setPage.response.headers.get("cache-control")?.includes("no-store") === true, `${setPage.status}`);
  }

  // Sessions.
  {
    // Role change applies on the next request (no cookie cache).
    await sql("update users set role = 'doctor' where id = $1", [ids.B]);
    let r = await page(visitors.B, "/account/bookings");
    check("role change applies at once (B made a doctor → 403)", r.status === 403, `${r.status}`);
    await sql("update users set role = 'patient' where id = $1", [ids.B]);

    // Ban: the banned doctor's open session stops working.
    const res = await visitors.Admin.post("/api/auth/admin/ban-user", { userId: ids.Y, banReason: "auth check" });
    r = await page(visitors.Y, "/doctor/queue");
    check("ban: banned doctor's session is signed out", res.status === 200 && r.status >= 300 && r.status < 400 && r.location?.startsWith("/sign-in") === true, `${res.status} → ${r.status} ${r.location}`);

    // Idle timeout and absolute lifetime.
    await sql("update sessions set expires_at = now() - interval '1 minute' where user_id = $1", [ids.Z]);
    r = await page(visitors.Z, "/account");
    check("idle timeout: expired session is signed out", r.status >= 300 && r.status < 400, `${r.status} ${r.location}`);
    const hours = siteConfig.auth.absoluteLifetimeHours + 1;
    await sql(`update sessions set created_at = now() - interval '${hours} hours' where user_id = $1`, [ids.X]);
    r = await page(visitors.X, "/account");
    check(`absolute limit: session created ${hours} h ago is signed out`, r.status >= 300 && r.status < 400, `${r.status} ${r.location}`);

    // Sign-out: the old cookie stops working and its session row is gone.
    const before = new Map(visitors.A.cookies);
    const token = sessionToken(visitors.A);
    const out = await visitors.A.post("/api/auth/sign-out");
    const stale = new Visitor();
    stale.cookies = before;
    r = await page(stale, "/account");
    const [{ n }] = await sql<{ n: number }>("select count(*)::int as n from sessions where token = $1", [token]);
    check("sign-out: old cookie signed out, session row gone", Boolean(token) && out.status === 200 && r.status >= 300 && r.status < 400 && n === 0, `${out.status} → ${r.status}, ${n} rows`);

    // The daily job deletes sessions that expired over a day ago. (X's session is still in the
    // table: the absolute limit is enforced by our wrapper, which doesn't delete it.)
    await sql("update sessions set expires_at = now() - interval '2 days' where user_id = $1", [ids.X]);

    // A paid consultation two days ago that only the doctor joined: the job closes its call and
    // marks it missed.
    const past = await insertBooking(slugX, "A", "confirmed", 4, new Date(Math.floor(Date.now() / 60_000) * 60_000 - 2 * 86_400_000).toISOString());
    await sql(
      `insert into payments (booking_id, reference, amount_minor, currency, status, paid_at)
       select id, 'CHK-PAY-' || reference, fee_cents, currency, 'succeeded', now() from consultation_bookings where id = $1`,
      [past.id],
    );
    await sql(
      `insert into consultation_calls (booking_id, channel_name, doctor_joined_at, doctor_left_at)
       select id, md5(random()::text), starts_at - interval '2 minutes', ends_at from consultation_bookings where id = $1`,
      [past.id],
    );

    const result = await withDb(DATABASE_URL, (db) => runMaintenance(db, new Date()));
    const [{ left }] = await sql<{ left: number }>("select count(*)::int as left from sessions where user_id = $1", [ids.X]);
    check("daily job deletes long-expired sessions", left === 0 && result.expiredSessions >= 1, `deleted ${result.expiredSessions}, ${left} left`);
    const [closed] = await sql<{ status: string; ended_by: string | null }>(
      "select b.status, c.ended_by from consultation_bookings b join consultation_calls c on c.booking_id = b.id where b.id = $1",
      [past.id],
    );
    check("daily job: a call only the doctor joined is closed and the booking missed", closed?.status === "no_show" && closed.ended_by === "system", JSON.stringify(closed));
  }

  // Abuse protection.
  {
    const res = await new Visitor().post("/api/auth/sign-in/email", { email: emailOf("A"), password }, { origin: "https://evil.example" });
    check("sign-in from another origin is rejected", res.status === 403, `${res.status}`);

    // Last, because it blocks sign-in from this machine for a minute.
    const attacker = new Visitor();
    // Earlier sign-ins in this run count too, so the limit may be reached before attempt 11.
    const limit = siteConfig.auth.attemptsPerMinute;
    const statuses: number[] = [];
    for (let i = 0; i <= limit && !statuses.includes(429); i++) {
      statuses.push((await attacker.post("/api/auth/sign-in/email", { email: emailOf("B"), password: "wrong-password-123" })).status);
    }
    const refusedBefore = statuses.slice(0, -1).every((status) => status === 401);
    check(`sign-in is refused with 429 by attempt ${limit + 1} in a minute`, statuses.at(-1) === 429 && refusedBefore, statuses.join(","));
  }
} catch (error) {
  check("check ran to completion", false, error instanceof Error ? error.message : String(error));
} finally {
  // Remove everything this run created: calls, payments, bookings, profile links and accounts
  // (sessions cascade).
  try {
    const mine = "select id from consultation_bookings where reference like $1";
    const prefix = [`CHK-${run.slice(-5).toUpperCase()}%`];
    await sql(`delete from consultation_files where booking_id in (${mine})`, prefix);
    await sql(`delete from consultation_messages where booking_id in (${mine})`, prefix);
    await sql(`delete from consultation_notes where booking_id in (${mine})`, prefix);
    await sql(`delete from consultation_calls where booking_id in (${mine})`, prefix);
    await sql(`delete from payments where booking_id in (${mine})`, prefix);
    await sql("delete from consultation_bookings where reference like $1", prefix);
    await sql("update doctors set user_id = null where slug = any($1)", [linkedSlugs]);
    await sql("delete from verifications where value in (select id::text from users where email like $1)", [`check-${run}-%@example.test`]);
    await sql("delete from users where email like $1", [`check-${run}-%@example.test`]);
  } catch (error) {
    console.log(`\nCleanup failed (${(error as { code?: string }).code ?? "error"}): remove check-${run}-* users and CHK-${run.slice(-5).toUpperCase()}* bookings by hand.`);
  }
}

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exitCode = failures ? 1 : 0;
