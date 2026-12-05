-- Website role (moskat_app, see 0002) access for admins to add doctor profiles and edit the
-- details doctors can't change themselves. The web address (slug), photo, time zone and the
-- consultation length stay out of reach: the slug never changes once a profile exists.
-- Fee, is_active, user_id and updated_at were granted in 0005; bio, qualifications, languages,
-- interests and years_experience in 0007. Never DELETE: bookings point at profiles.
GRANT INSERT ON doctors TO moskat_app;--> statement-breakpoint
GRANT UPDATE (name, specialty, department_id) ON doctors TO moskat_app;--> statement-breakpoint
-- The id is an identity column; its sequence is used on insert.
DO $$
BEGIN
  EXECUTE format('GRANT USAGE ON SEQUENCE %s TO moskat_app', pg_get_serial_sequence('doctors', 'id'));
END
$$;
