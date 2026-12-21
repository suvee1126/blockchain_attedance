# Smart Attendance — Supabase Auth preview

This is a **draft, not a production cutover**. It uses the existing Supabase project `lvpuwasdoexeajbrizqu` and a separate browser session storage key. The only new Data API table is `public.smart_attendance_memberships`. A private `smart_attendance` schema is reserved for attendance data. Existing Food Court and StudyMate tables, policies and Auth settings are unchanged.

## Preview features
- Native email/password sign-up, login, reset and sign-out with Supabase Auth.
- Verified-email user checks and server-controlled membership approval.
- Separate /admin, /teacher and /student routes; wrong-role routes redirect safely.
- Students and teachers may request access. They cannot update their own role or activation state.
- Demo remains available at /demo and uses fictional data.

## Before preview deployment
1. In the Supabase project Authentication > URL Configuration, ADD the actual preview and final app URLs (including /reset-password) to the allowed redirect list. Do not replace the existing Site URL or existing redirect list: other apps share this Auth project.
2. Check the shared project's email confirmation and email provider settings. Existing Auth users must verify their email and use their existing account credentials. Do not change shared settings without reviewing the other apps.
3. After the confirmed admin account exists, use the project SQL editor as a trusted administrator to enable its explicit membership. Replace the email only with the institution-approved administrator address.
   ```sql
   update public.smart_attendance_memberships m
   set active = true
   from auth.users u
   where m.user_id = u.id
     and lower(u.email) = 'suhas.hsn05@gmail.com'
     and u.email_confirmed_at is not null
     and m.role = 'admin';
   ```
   Approve student or teacher requests by matching the user's UUID and reviewing the requested role. Never authorize based on editable user metadata.
4. Confirm the membership API is reachable and test sign-up, email confirmation, login, reload, per-role route denial and sign-out.

The live legacy attendance dashboards, attendance records, face templates, QR check-in, and marks are deliberately not loaded in this preview. They still require a separate role-scoped migration and secure server API checks. Do not merge or deploy to production until those features are migrated and end-to-end tested. Existing app data is not moved or deleted. The project URL and browser-safe publishable key can be overridden using VITE_ATTENDANCE_SUPABASE_URL and VITE_ATTENDANCE_SUPABASE_PUBLISHABLE_KEY. Never use a service-role key in the frontend.

Run route-guard unit tests: `node --test tests/attendanceRole.test.mjs`.
