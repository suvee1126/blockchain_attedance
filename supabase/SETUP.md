# Smart Attendance setup

Use the single attendance migration in this directory's migrations folder on the empty smart-attendance project. Run it once in Supabase SQL Editor. Do not run the legacy root supabase_schema.sql, which gives public access to sensitive data. The new migration creates the catalog, student and teacher accounts linked to Auth, private face enrollment, sessions, attendance, grading, and access policies. Only the catalog and a single test message are public.

1. In Authentication URL Configuration, allow the production app URL for confirmation and reset links. Keep email confirmation enabled for real accounts. The app uses Supabase Auth and never needs a secret key in Vite.
2. Run npm ci and npm run dev in this branch. Open /connection-check to read the test message. The public todos table can be removed after checking if the diagnostic route is retired.
3. Register a teacher, then confirm the email. In Table Editor open teachers and set is_verified to true only after confirming the identity. By default the teacher has Section A and CS801. For an approval-only admin account, create a separate user in Supabase Authentication, then copy that user's UUID into a new row in admins. Never grant this to an untrusted account.
4. Register a student with a unique USN in Section A. Sign in and enroll a face with consent. Use two devices to open a teacher session and scan the QR as the student. End the session and check attendance_records.
5. Test with consenting test users first. Face comparison runs in the browser. Server checks include enrollment, class, time, duplicate prevention and distance from submitted coordinates. The server cannot attest to device GPS or face match. Enrollment is self-service. A school should verify student identities, define biometric retention and deletion procedures, and add trusted verification before using this for official attendance.

The hosted schema is separate from GitHub deployments. No existing data is imported. Production always uses Supabase Auth. Old /demo links return to the live login. Sample accounts are only available with the separate local npm run demo command.
