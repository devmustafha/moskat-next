-- The hospital's real phone numbers in place of the placeholders seeded by 0023: the main line
-- (also the 24-hour emergency line) and Nigeria's national emergency number. Each one is only
-- replaced while it still holds its placeholder, so numbers entered at /admin/site are kept.
UPDATE site_settings
SET phone = CASE WHEN phone = '+1 (555) 010-0123' THEN '+234 813 404 3300' ELSE phone END,
    emergency_phone = CASE WHEN emergency_phone = '+1 (555) 010-0100' THEN '+234 813 404 3300' ELSE emergency_phone END,
    public_emergency_phone = CASE WHEN public_emergency_phone = '911' THEN '112' ELSE public_emergency_phone END,
    updated_at = now()
WHERE id = 1
  AND (phone = '+1 (555) 010-0123' OR emergency_phone = '+1 (555) 010-0100' OR public_emergency_phone = '911');
