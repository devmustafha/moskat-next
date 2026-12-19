-- The travel details (by car, by bus, accessibility) become optional: an empty one is left off the
-- contact page, and with all three empty the "Getting here" section is hidden.
ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_travel_check";--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_travel_check" CHECK (char_length(travel_by_car) <= 300 and char_length(travel_by_bus) <= 300 and char_length(accessibility) <= 300);--> statement-breakpoint
-- Clear the placeholder travel text seeded by 0023. Admins can add real text at /admin/site.
UPDATE site_settings SET travel_by_car = '', travel_by_bus = '', accessibility = '', updated_at = now() WHERE id = 1;
