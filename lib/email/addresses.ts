/**
 * Reserved names (RFC 2606, RFC 6761) that can never receive mail, used by test accounts such as
 * the ones `npm run auth:check` creates (…@example.test). The mailer never sends to them, so they
 * can't hurt the sender's reputation; callers see a failed send, as for any undeliverable address.
 */
export function isReservedTestAddress(email: string) {
  const domain = email.split("@").pop()?.toLowerCase() ?? "";
  return /(^|\.)(test|example|invalid|localhost)$/.test(domain) || /^example\.(com|net|org)$/.test(domain);
}
