// Usage:  npm run check:email -- you@gmail.com
// Sends one real test email through EmailJS using the keys in .env and explains any failure.
import "dotenv/config";
import { EmailDeliveryError, getMissingEmailConfig, sendPasswordResetEmail } from "../src/services/emailjs.service.js";

const to = process.argv[2];

if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
  console.log("Give the address that should receive the test email:\n  npm run check:email -- you@gmail.com");
  process.exit(1);
}

const missing = getMissingEmailConfig();
if (missing.length) {
  console.log(`These are missing from your .env: ${missing.join(", ")}`);
  console.log("They must be in the BACKEND .env (not the frontend). Restart nothing yet, just add them and run this again.");
  process.exit(1);
}

const apiUrl = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}`;
console.log(`Sending a test email to ${to} ...`);

try {
  await sendPasswordResetEmail({ to, name: "Test User", resetUrl: `${apiUrl}/api/auth/reset-password/TEST-TOKEN` });
  console.log("\nOK: EmailJS accepted the email. Check the inbox AND the spam folder.");
  console.log("Nothing arrived? Open EmailJS > Email History to see what happened, and make sure your Email Service (Gmail) is still connected.");
} catch (error) {
  const text = `${error.status ?? ""} ${error.message}`.toLowerCase();
  console.log(`\nFAILED: ${error.message}\n`);

  const hints = [
    [/non-browser|403/, "Turn ON  EmailJS > Account > Security > \"Allow EmailJS API for non-browser applications\", then try again."],
    [/private key|access ?token/, "EMAILJS_PRIVATE_KEY is wrong. Copy it from EmailJS > Account > API keys (the PRIVATE key, not the public one)."],
    [/public key|user_id|user id/, "EMAILJS_PUBLIC_KEY is wrong. Copy it from EmailJS > Account > General."],
    [/service/, "EMAILJS_SERVICE_ID is wrong, or the service was deleted. Copy it from EmailJS > Email Services (starts with service_)."],
    [/template/, "EMAILJS_TEMPLATE_ID is wrong. Copy it from EmailJS > Email Templates (starts with template_)."],
    [/recipient|address|422/, "The template's \"To Email\" field is empty or uses a variable we don't send. Set it to {{to_email}} (or {{email}}) in the EmailJS template."],
    [/429|limit|quota|rate/, "EmailJS rate or monthly limit reached (free plan is about 200 emails a month, 1 request per second). Wait and try again."],
    [/timed out|fetch failed|enotfound|network/, "This computer could not reach api.emailjs.com. Check your internet, VPN or firewall."],
  ];

  const hint = hints.find(([pattern]) => pattern.test(text));
  console.log(hint ? `What to do: ${hint[1]}` : "What to do: read the message above; it comes straight from EmailJS.");
  process.exit(error instanceof EmailDeliveryError ? 1 : 2);
}
