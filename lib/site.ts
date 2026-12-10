/**
 * Site settings that live in code: booking, call and sign-in rules, the email sender and
 * navigation. The hospital's name, contact details, address, opening hours and travel information
 * are edited by admins at /admin/site: read them with `getSiteDetails()` (lib/site-details-queries.ts).
 */
export const siteConfig = {
  /** Better Auth's internal app name; never shown to visitors (they see the name from /admin/site). */
  appName: "Moskat",
  locale: "en-NG",
  /** Paystack charges in NGN; every amount is integer kobo (minor units). */
  currency: "NGN",
  /** Hospital time zone: the default for doctors' weekly hours and for displaying times. */
  timeZone: "Africa/Lagos",

  booking: {
    /**
     * Every consultation's length, for every doctor. The database requires the same value
     * (doctors_minutes_check, migration 0013): change both together, in a new migration.
     */
    consultationMinutes: 30,
    /** Earliest bookable slot, in minutes from now. */
    leadTimeMinutes: 5,
    /** How far ahead patients can book, in days. */
    horizonDays: 28,
    /** Patients can cancel online until this many hours before the start. */
    cancelUntilHours: 2,
    /** Patient details are cleared this many days after the appointment (or cancellation). */
    piiRetentionDays: 90,
    /** Booking attempts per minute per visitor (IP address). */
    attemptsPerMinute: 5,
    /** An unpaid booking holds its slot this long while the patient pays; then the slot is released. */
    paymentHoldMinutes: 30,
    /** What patients are told about refunds of cancelled paid bookings. */
    refundBusinessDays: 10,
  },

  /** Video calls (Agora). Tokens are only issued inside this window around the appointment. */
  consultation: {
    /** The call opens this long before the start. */
    joinOpensMinutesBefore: 10,
    /** A first join is refused this long after the start (someone who joined can still reconnect). */
    lateJoinMinutesAfterStart: 30,
    /** Hard stop: no token, renewal or reconnect after the scheduled end plus this. */
    graceMinutesAfterEnd: 15,
    /** Lifetime of each Agora token (and its privileges); the call renews it before it expires. */
    tokenTtlSeconds: 600,
    /** Token requests (joins and renewals) per minute per signed-in user. */
    tokenRequestsPerMinute: 10,
    /** Attendance reports, status checks and "end" requests per minute per signed-in user. */
    callRequestsPerMinute: 30,
    /** How often the call screen checks whether the consultation has ended (and has started). */
    statusPollSeconds: 20,
    /** Chat requests (polls and sends) per minute per signed-in user; a separate allowance from the above. */
    chatRequestsPerMinute: 60,
    /** How often the call screen fetches new chat messages. */
    chatPollSeconds: 3,
    /** File uploads, downloads (each thumbnail counts) and deletes per minute per signed-in user. */
    fileRequestsPerMinute: 120,
    /** The doctor can write and edit a consultation's summary until this long after its scheduled end. */
    noteEditDays: 7,
  },

  auth: {
    /** Signed out after this long without activity (Better Auth `session.expiresIn`). */
    idleTimeoutHours: 2,
    /** Signed out this long after signing in, however active (checked in lib/auth/session.ts). */
    absoluteLifetimeHours: 12,
    /** How often an active session's expiry is pushed back (`session.updateAge`). */
    refreshMinutes: 15,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    /** Sign-in, sign-up, password-change and password-reset attempts per minute per visitor (IP address). */
    attemptsPerMinute: 10,
    /** A password reset link works once, for this long. */
    passwordResetMinutes: 30,
    /**
     * Reset emails per account per hour. Further requests get the same answer but send nothing,
     * so nobody can flood someone's inbox from many addresses.
     */
    passwordResetEmailsPerHour: 3,
    /** A doctor's invite link (set your password) works once, for this long. */
    inviteDays: 3,
  },

  email: {
    /** Sender for booking emails. Must be on a domain verified in Resend (lib/email/resend.ts). */
    from: { name: "Moskat bookings", email: "bookings@moskat.example" },
  },

  /** Where every "Book an online consultation" call to action points: patients choose a doctor first. */
  bookingHref: "/doctors",

  /** Main navigation (header). The logo links home. */
  nav: [
    { label: "About", href: "/about" },
    { label: "Departments", href: "/departments" },
    { label: "Doctors", href: "/doctors" },
    { label: "Pricing", href: "/pricing" },
    { label: "Contact", href: "/contact" },
  ],

  /** Secondary links, shown in the footer alongside the main navigation. */
  patientNav: [
    { label: "Book an online consultation", href: "/doctors" },
    { label: "Frequently asked questions", href: "/faq" },
    { label: "Health articles", href: "/articles" },
    { label: "Opening hours", href: "/contact#hours" },
    { label: "Booking privacy notice", href: "/privacy" },
  ],
} as const;
