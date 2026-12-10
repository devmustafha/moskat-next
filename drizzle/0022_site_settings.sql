CREATE TABLE "site_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"tagline" text NOT NULL,
	"description" text NOT NULL,
	"phone" text NOT NULL,
	"emergency_phone" text NOT NULL,
	"public_emergency_phone" text NOT NULL,
	"email" text NOT NULL,
	"address_line1" text NOT NULL,
	"address_line2" text DEFAULT '' NOT NULL,
	"hours" jsonb NOT NULL,
	"travel_by_car" text NOT NULL,
	"travel_by_bus" text NOT NULL,
	"accessibility" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "site_settings_single_row_check" CHECK ("site_settings"."id" = 1),
	CONSTRAINT "site_settings_name_check" CHECK (char_length("site_settings"."name") between 1 and 60),
	CONSTRAINT "site_settings_tagline_check" CHECK (char_length("site_settings"."tagline") between 1 and 80),
	CONSTRAINT "site_settings_description_check" CHECK (char_length("site_settings"."description") between 1 and 200),
	CONSTRAINT "site_settings_phones_check" CHECK (char_length(phone) between 3 and 30 and char_length(emergency_phone) between 3 and 30 and char_length(public_emergency_phone) between 3 and 30),
	CONSTRAINT "site_settings_email_check" CHECK (char_length("site_settings"."email") between 3 and 254),
	CONSTRAINT "site_settings_address_check" CHECK (char_length("site_settings"."address_line1") between 1 and 120 and char_length("site_settings"."address_line2") <= 120),
	CONSTRAINT "site_settings_hours_check" CHECK (jsonb_typeof("site_settings"."hours") = 'object'),
	CONSTRAINT "site_settings_travel_check" CHECK (char_length(travel_by_car) between 1 and 300 and char_length(travel_by_bus) between 1 and 300 and char_length(accessibility) between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;