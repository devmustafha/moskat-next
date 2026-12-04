/**
 * What /admin/doctors says after removing a doctor. Built from the doctor's name (from the
 * database) and counts parsed from the URL, never from text in the URL.
 */

export type RemovalCounts = {
  /** Upcoming bookings cancelled on the hospital's behalf. */
  cancelled: number;
  /** Of those, paid ones whose payment is now flagged "refund due". */
  refunds: number;
  /** Patients we couldn't email about their cancellation. */
  unemailed: number;
  /** Their sign-in account was blocked (false: no account, or it was already blocked). */
  blocked: boolean;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function removalNotice(name: string, { cancelled, refunds, unemailed, blocked }: RemovalCounts): { text: string; warning: boolean } {
  const parts = [`${name} has been removed from the site.`];
  if (cancelled === 0) parts.push("They had no upcoming bookings.");
  else {
    const emailed = cancelled - unemailed;
    parts.push(
      `${plural(cancelled, "upcoming booking was", "upcoming bookings were")} cancelled${emailed === cancelled ? " and the patients emailed" : ""}.`,
    );
    if (unemailed > 0) parts.push(`We couldn’t email ${plural(unemailed, "patient", "patients")}: please let them know (see Bookings).`);
    if (refunds > 0) {
      const which = refunds === 1 ? (cancelled === 1 ? "It was" : "1 of them was") : `${refunds} of them were`;
      parts.push(`${which} paid: refund ${refunds === 1 ? "it" : "them"} in the Paystack dashboard, then mark ${refunds === 1 ? "it" : "them"} refunded on Bookings.`);
    }
  }
  if (blocked) parts.push("Their account is blocked.");
  return { text: parts.join(" "), warning: unemailed > 0 || refunds > 0 };
}

/** Parses a non-negative count from the URL (anything else is 0). */
export function parseCount(value: string | undefined) {
  return value && /^\d{1,4}$/.test(value) ? Number(value) : 0;
}
