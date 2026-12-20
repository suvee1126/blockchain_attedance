# SummitAttend local demo

Use Node 24, run `npm ci` and `npm run demo`, then open http://127.0.0.1:4180/ in Chrome. The demo uses browser storage and fictional data. Use a separate browser profile. Never enter real personal information or reuse a password. Closing a private browsing session clears its data.

Select Teacher and click Fill teacher demo login, then Sign In. Start a session for Section A, save the QR image and open student sign-in in a second tab in the same browser profile. Select Student, fill the sample login and sign in. Open Instant Verification, scan or upload the QR image. Check the teacher roster, close the session and view Audit Report as Admin. Camera permission is optional for image uploads.

The sample accounts use teacher1 through teacher5, student1 through student10, or admin at @example.test with the shared demo password Summit@123. Students rotate through A, B and C starting at A. New student and teacher accounts can use fictional email addresses without OTP. The default production build retains its verification flow.

The demo has no shared database, external messaging, face verification, live GPS or blockchain writes. One browser profile holds all tabs. Session and login state can be lost on refresh. The frontend route guard does not replace server-side authorization. Review the original client-side account data, fallback passwords and server access policies before publishing.
