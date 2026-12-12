// Usage:  npm run check:google
// Checks your Google login settings and tests the client ID + secret against Google, without needing a browser.
import "dotenv/config";

const env = (k) => process.env[k] ?? "";
const id = env("GOOGLE_CLIENT_ID");
const secret = env("GOOGLE_CLIENT_SECRET");
const apiUrl = (env("API_URL") || env("APP_URL") || `http://localhost:${env("PORT") || 5000}`).replace(/\/+$/, "");
const redirectUri = env("GOOGLE_CALLBACK_URL") || `${apiUrl}/api/auth/google/callback`;
const clientUrl = env("CLIENT_URL") || "http://localhost:5173";

let problems = 0;
const bad = (msg) => { problems++; console.log(`  [x] ${msg}`); };
const ok = (msg) => console.log(`  [ok] ${msg}`);

console.log("Google login settings\n");

if (!id) bad("GOOGLE_CLIENT_ID is missing in .env"); else ok("GOOGLE_CLIENT_ID is set");
if (!secret) bad("GOOGLE_CLIENT_SECRET is missing in .env"); else ok("GOOGLE_CLIENT_SECRET is set");
if (id && !id.endsWith(".apps.googleusercontent.com")) bad("GOOGLE_CLIENT_ID should end with .apps.googleusercontent.com");
if (/^["'\s]|["'\s]$/.test(id) || /^["'\s]|["'\s]$/.test(secret)) bad("GOOGLE_CLIENT_ID / SECRET has a quote or a space around it. Remove it.");
if (!process.env.CLIENT_URL) bad(`CLIENT_URL is not set (using ${clientUrl}). It must be the exact address of your frontend.`);
if (process.env.NODE_ENV === "production" && redirectUri.startsWith("http://") && !redirectUri.includes("localhost")) {
  bad("NODE_ENV is production but the redirect URI is http://. Cookies are 'secure' in production, so use https.");
}

console.log(`\nIn Google Cloud Console > Credentials > your OAuth client > Authorized redirect URIs, this EXACT line must exist:\n\n    ${redirectUri}\n`);
console.log(`After a successful login the browser is sent to:  ${clientUrl}/auth/callback\n`);

if (id && secret) {
  // Asking Google to swap a fake code for a token tells us if the ID and secret are right:
  //   invalid_client = wrong ID or secret.   invalid_grant = ID and secret are fine (the fake code is what failed).
  try {
    const response = await fetch(env("GOOGLE_TOKEN_URL") || "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: "check", client_id: id, client_secret: secret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => ({}));

    if (body.error === "invalid_client") bad("Google says the client ID or secret is wrong (invalid_client). Copy both again from Google Cloud Console.");
    else if (body.error === "invalid_grant") ok("Google accepted the client ID and secret.");
    else if (body.error === "unauthorized_client") bad("Google says this client is not allowed to use this flow. Create the client as type 'Web application'.");
    else bad(`Unexpected answer from Google: ${response.status} ${JSON.stringify(body).slice(0, 200)}`);
  } catch (error) {
    bad(`Could not reach Google (${error.message}). Check your internet, VPN or firewall.`);
  }
}

console.log(problems ? `\n${problems} problem(s) found. Fix them, restart the server and try again.` : "\nEverything looks right. If login still fails, see the 'Google auth error' line in the server console.");
console.log("Also check: the Google OAuth consent screen is set up, and while it is in 'Testing' your Gmail is listed under Test users.");
process.exit(problems ? 1 : 0);
