# Password reset emails with EmailJS

Nodemailer is gone. The backend now sends the reset email through the EmailJS REST API
(`src/services/emailjs.service.js`). Everything else about password reset is unchanged.

## 1. EmailJS dashboard (about 5 minutes)

1. Create an account at emailjs.com and **Email Services > Add New Service** (Gmail works). Note the **Service ID**.
2. **Email Templates > Create New Template**
   - **To Email:** `{{to_email}}`
   - **Subject:** `Reset your {{app_name}} password`
   - **Content:** paste `docs/emailjs-reset-template.html` (Code editor). Note the **Template ID**.
3. **Account > General:** copy the **Public Key**.
4. **Account > Security:** turn ON **"Allow EmailJS API for non-browser applications"**, then copy the **Private Key**
   (called "Access Token" / "Private Key"). Without this switch every server call fails with 403.

## 2. Backend `.env`

```
EMAILJS_SERVICE_ID=service_xxxxxxx
EMAILJS_TEMPLATE_ID=template_xxxxxxx
EMAILJS_PUBLIC_KEY=xxxxxxxxxxxxxxxx
EMAILJS_PRIVATE_KEY=xxxxxxxxxxxxxxxx
```

Remove the old `EMAIL_USER` and `EMAIL_PASS`. These four keys must exist **only** in the backend. Do not create `VITE_EMAILJS_*`
variables: anything starting with `VITE_` is bundled into the website for everyone to read.

## 3. How a reset works now

```
POST /api/auth/forgot-password  { email }          (3 requests / hour / IP)
  -> always answers 200 with the same message (no account enumeration)
  -> unknown email: stop
  -> link issued in the last 60 s: stop (stops inbox flooding and quota burn)
  -> random 32-byte token, only its SHA-256 hash is stored, expires in 15 min
  -> EmailJS sends the link in the background (10 s timeout, one retry on 5xx/network error)
  -> if delivery fails: the unused token is deleted and the error is logged (no secrets in the log)

GET  /api/auth/reset-password/:token   -> reset form
POST /api/auth/reset-password/:token   (5 / 15 min / IP)
  -> token is cleared, every session is revoked, live sockets are disconnected
```

## 4. Things to know

- Free EmailJS plan: about 200 emails per month and roughly 1 request per second. Reset emails are the only mail the app sends.
- If EmailJS is down or misconfigured the user still sees the normal "if your account exists" message (otherwise the
  endpoint would reveal which emails have accounts). Watch the server log for `Password reset email failed:`.
- In development, with no EmailJS keys, the reset link is printed in the console so you can still test the flow.
  This never happens when `NODE_ENV=production`.
- Tests: `npm test` (mocks EmailJS, no real emails are sent).

## 5. If the email does not arrive

The forgot-password API always answers "if your account exists..." (so nobody can find out who has an account), which also hides
delivery problems from the screen. Find the real reason in one of two ways:

1. Run a real test from the backend folder (sends one email using your `.env`, prints the exact EmailJS answer and what to fix):

   ```
   npm run check:email -- you@gmail.com
   ```

2. Watch the server console while someone requests a reset. A failure prints `Password reset email failed: ...` with EmailJS's own message.

Common causes: "Allow EmailJS API for non-browser applications" is off (403), a wrong key or ID, the template's To Email field is empty
(use `{{to_email}}` or `{{email}}`), or the monthly free limit is used up.

The backend sends these variable names, so your template can use any of them:
`to_email` / `email` / `user_email`, `to_name` / `name` / `user_name`, `reset_link` / `link` / `reset_url` / `url`, `expires_in`, `app_name`.

## 6. Google login checks

```
npm run check:google
```

It prints the exact redirect URI to register in Google Cloud Console, checks your `.env`, and tests the client ID and secret against Google.
When a login fails, the server console now shows Google's real reason and what to change, not just "Failed to obtain access token".
