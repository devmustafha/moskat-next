-- Website role (moskat_app, see 0002) access to consultation summaries: the booking's doctor
-- writes one and edits it for a while; the doctor and the patient read it. Never delete: it is
-- the patient's medical record. Admin pages never query this table.
GRANT SELECT, INSERT, UPDATE ON consultation_notes TO moskat_app;
