---
title: "Console sign-in gets a second step"
summary: "After GitHub, Discord or Google, the admin console can now ask for an authenticator code, a passkey or a backup code. Any one passes."
date: 2026-12-26
slug: console-sign-in-step
keywords:
  - admin console
  - sign-in
  - two-factor
  - passkeys
  - security
---

Until now, signing in to the admin console went through GitHub, Discord or Google, and the console relied on those accounts' own security. It can now ask for its own second step.

Set it up on the console's **Security** page, under "Sign-in step":

- **Authenticator app.** Open the setup link on your phone, or type the key into any time-based authenticator app, then confirm a code.
- **Passkeys.** Add one for each phone, laptop or security key. Pressing the button is the only thing that asks the device.
- **Backup codes.** Ten single-use codes are made with the first app or passkey. They're shown once, and you can replace them at any time.

Once any of these is added, every sign-in stops at a "One more step" page until one of them passes. Until then, sign-in works as before. Every change on the panel needs a sign-in from the last 15 minutes, and the audit log records each change without the key or the codes.

How it's protected:

- The keys are sealed in the creator Worker's storage, never in the console, and a code can't be used twice.
- Five wrong tries end the pending sign-in, and the step expires after ten minutes.
- If every factor is lost, setting `ADMIN_MFA_OFF` to `true` on the creator Worker in the Cloudflare dashboard turns the step off until you can set it up again.

**Verification:** new tests check the authenticator codes against the RFC 6238 test vectors, and a passkey registers and signs in with a real P-256 key. A wrong site, challenge, signature or counter is refused, and backup codes work once each. Further tests run the whole sign-in: enrol, sign in again, stop at the step, then a code, a backup code, five wrong tries and the dashboard switch. The creator Worker's tests (525), the console's built-page tests (109) and its unit tests pass.
