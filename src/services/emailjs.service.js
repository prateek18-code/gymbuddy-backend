import "dotenv/config";

// Sends transactional email through EmailJS's REST API (replaces Nodemailer).
//
// All four values live ONLY in the backend .env. Never put them in a frontend (VITE_*) variable:
//   EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY
//
// EmailJS dashboard: Account > Security > turn on "Allow EmailJS API for non-browser applications",
// otherwise server-side calls are rejected with 403.

const ENDPOINT = "https://api.emailjs.com/api/v1.0/email/send";
const REQUIRED_ENV = [
  "EMAILJS_SERVICE_ID",
  "EMAILJS_TEMPLATE_ID",
  "EMAILJS_PUBLIC_KEY",
  "EMAILJS_PRIVATE_KEY",
];

const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1_100; // EmailJS allows about one request per second

export class EmailDeliveryError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "EmailDeliveryError";
    this.status = status;
  }
}

export const getMissingEmailConfig = () => REQUIRED_ENV.filter((key) => !process.env[key]);

const missingAtStartup = getMissingEmailConfig();
if (missingAtStartup.length) {
  console.warn(
    `EmailJS is not configured (missing: ${missingAtStartup.join(", ")}). Password reset emails will not be sent.`,
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const post = async (payload) => {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  // EmailJS answers with plain text such as "OK" or "The Public Key is invalid"
  const text = await response.text().catch(() => "");

  return { ok: response.ok, status: response.status, text: text.slice(0, 200) };
};

/**
 * Sends the "reset your password" email. Throws EmailDeliveryError when it could not be delivered.
 * The template in the EmailJS dashboard must use these variables:
 *   {{to_email}} (To Email field), {{to_name}}, {{reset_link}}, {{expires_in}}, {{app_name}}
 */
export const sendPasswordResetEmail = async ({ to, name, resetUrl, expiresInMinutes = 15 }) => {
  const missing = getMissingEmailConfig();

  if (missing.length) {
    throw new EmailDeliveryError(`EmailJS is not configured (missing: ${missing.join(", ")})`);
  }

  const payload = {
    service_id: process.env.EMAILJS_SERVICE_ID,
    template_id: process.env.EMAILJS_TEMPLATE_ID,
    user_id: process.env.EMAILJS_PUBLIC_KEY,
    accessToken: process.env.EMAILJS_PRIVATE_KEY,
    // EmailJS ignores params a template does not use, so the usual alias names are all sent.
    // That way the template works whichever of these names it was built with, and a template whose
    // "To Email" field is {{email}} instead of {{to_email}} does not fail with "recipients address is empty".
    template_params: {
      to_email: to,
      email: to,
      user_email: to,
      to_name: name,
      name,
      user_name: name,
      reset_link: resetUrl,
      link: resetUrl,
      reset_url: resetUrl,
      url: resetUrl,
      expires_in: `${expiresInMinutes} minutes`,
      app_name: "GymBuddy",
    },
  };

  let lastError;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await post(payload);

      if (result.ok) return { success: true };

      // 4xx means a configuration, quota or rate-limit problem. Retrying will not fix it.
      if (result.status < 500) {
        throw new EmailDeliveryError(`EmailJS rejected the request (${result.status}): ${result.text}`, result.status);
      }

      lastError = new EmailDeliveryError(`EmailJS server error (${result.status})`, result.status);
    } catch (error) {
      if (error instanceof EmailDeliveryError && error.status && error.status < 500) throw error;

      // network failure or timeout
      lastError = error instanceof EmailDeliveryError
        ? error
        : new EmailDeliveryError(`EmailJS request failed: ${error.name === "TimeoutError" ? "timed out" : error.message}`);
    }

    if (attempt < 2) await sleep(RETRY_DELAY_MS);
  }

  throw lastError;
};
