-- Website role (moskat_app, see 0002) access to in-call chat: the booking's doctor and patient add
-- messages and read them. No UPDATE or DELETE: a message can't be changed or removed once sent,
-- and it is part of the patient's medical record. Admin pages never query this table.
GRANT SELECT, INSERT ON consultation_messages TO moskat_app;
