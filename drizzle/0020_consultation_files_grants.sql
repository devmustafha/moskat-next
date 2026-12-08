-- Website role (moskat_app, see 0002) access to consultation files: the booking's doctor and
-- patient upload and download them. DELETE is for an uploader removing their own file (a wrong
-- upload) while uploads are open; the app enforces both conditions (lib/consultation/file-queries.ts).
-- No UPDATE: a file is never changed once stored. Admin pages never query this table.
GRANT SELECT, INSERT, DELETE ON consultation_files TO moskat_app;
