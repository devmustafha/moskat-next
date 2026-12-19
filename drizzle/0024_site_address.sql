-- The hospital's real address in place of the placeholder seeded by 0023. Only replaces the
-- placeholder, so an address an admin has already entered at /admin/site is kept.
UPDATE site_settings
SET address_line1 = 'Imam Salihu Lane, Off Abdulazeez Attah Road.',
    address_line2 = 'Opposite Adabata Junction, Baboko, Ilorin. Kwara State, Nigeria.',
    updated_at = now()
WHERE id = 1
  AND address_line1 = '120 Riverside Avenue'
  AND address_line2 = 'Springfield, ST 01234';
