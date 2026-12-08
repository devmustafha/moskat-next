-- The single site_settings row, with the details the site had in code until now
-- (lib/site-details.ts DEFAULT_SITE_DETAILS), so the site looks the same after this runs. Admins
-- change them at /admin/site.
INSERT INTO site_settings (
  id, name, tagline, description,
  phone, emergency_phone, public_emergency_phone, email,
  address_line1, address_line2, hours,
  travel_by_car, travel_by_bus, accessibility
) VALUES (
  1,
  'Moskat',
  'Hospital & online care',
  'Specialist hospital care in person and online, from a team that takes time to listen.',
  '+1 (555) 010-0123',
  '+1 (555) 010-0100',
  '911',
  'hello@moskat.example',
  '120 Riverside Avenue',
  'Springfield, ST 01234',
  '{
    "emergency": [{ "days": "Every day", "hours": "Open 24 hours" }],
    "outpatient": [
      { "days": "Monday – Friday", "hours": "8:00 am – 6:00 pm" },
      { "days": "Saturday", "hours": "9:00 am – 2:00 pm" },
      { "days": "Sunday", "hours": "Closed" }
    ],
    "online": [{ "days": "Every day", "hours": "7:00 am – 10:00 pm" }]
  }'::jsonb,
  'Free parking on site, with accessible bays beside every entrance.',
  'Routes 4, 12 and 27 stop outside the main entrance on Riverside Avenue.',
  'Step-free access, lifts and accessible toilets in every building. Wheelchairs at main reception.'
) ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
-- Website role (moskat_app, see 0002): every page reads the row; admins update it. No INSERT or
-- DELETE: the row always exists.
GRANT SELECT, UPDATE ON site_settings TO moskat_app;
