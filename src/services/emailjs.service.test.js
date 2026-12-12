import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const ENV = {
  EMAILJS_SERVICE_ID: "service_test",
  EMAILJS_TEMPLATE_ID: "template_test",
  EMAILJS_PUBLIC_KEY: "public_test",
  EMAILJS_PRIVATE_KEY: "private_test",
};

const realFetch = globalThis.fetch;
let calls;

const mockFetch = (...responses) => {
  calls = [];
  let i = 0;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    const next = responses[Math.min(i++, responses.length - 1)];
    if (next instanceof Error) throw next;
    return new Response(next.text ?? "OK", { status: next.status });
  };
};

const load = async () => import(`./emailjs.service.js?${Math.random()}`);
const args = { to: "user@example.com", name: "Riya", resetUrl: "https://api.test/reset/abc" };

beforeEach(() => Object.assign(process.env, ENV));
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.keys(ENV).forEach((k) => delete process.env[k]);
});

test("sends the template params and keys EmailJS expects", async () => {
  mockFetch({ status: 200 });
  const { sendPasswordResetEmail } = await load();

  const result = await sendPasswordResetEmail(args);

  assert.deepEqual(result, { success: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.emailjs.com/api/v1.0/email/send");
  assert.equal(calls[0].body.service_id, "service_test");
  assert.equal(calls[0].body.template_id, "template_test");
  assert.equal(calls[0].body.user_id, "public_test");
  assert.equal(calls[0].body.accessToken, "private_test");
  const params = calls[0].body.template_params;
  assert.equal(params.to_email, "user@example.com");
  assert.equal(params.to_name, "Riya");
  assert.equal(params.reset_link, "https://api.test/reset/abc");
  assert.equal(params.expires_in, "15 minutes");
  assert.equal(params.app_name, "GymBuddy");
  // aliases for templates built with other variable names
  assert.equal(params.email, "user@example.com");
  assert.equal(params.name, "Riya");
  assert.equal(params.link, "https://api.test/reset/abc");
});

test("throws without calling EmailJS when it is not configured", async () => {
  delete process.env.EMAILJS_PRIVATE_KEY;
  mockFetch({ status: 200 });
  const { sendPasswordResetEmail, EmailDeliveryError } = await load();

  await assert.rejects(() => sendPasswordResetEmail(args), (e) => e instanceof EmailDeliveryError && /EMAILJS_PRIVATE_KEY/.test(e.message));
  assert.equal(calls.length, 0);
});

test("does not retry 4xx errors (bad keys, quota, rate limit)", async () => {
  mockFetch({ status: 403, text: "API calls are disabled for non-browser applications" });
  const { sendPasswordResetEmail } = await load();

  await assert.rejects(() => sendPasswordResetEmail(args), (e) => e.status === 403 && /disabled/.test(e.message));
  assert.equal(calls.length, 1);
});

test("retries once after a 5xx and succeeds", async () => {
  mockFetch({ status: 502 }, { status: 200 });
  const { sendPasswordResetEmail } = await load();

  assert.deepEqual(await sendPasswordResetEmail(args), { success: true });
  assert.equal(calls.length, 2);
});

test("gives up after two failed attempts on network errors", async () => {
  mockFetch(new Error("socket hang up"));
  const { sendPasswordResetEmail } = await load();

  await assert.rejects(() => sendPasswordResetEmail(args), /EmailJS request failed/);
  assert.equal(calls.length, 2);
});

test("error messages never contain the private key", async () => {
  mockFetch({ status: 400, text: "bad request" });
  const { sendPasswordResetEmail } = await load();

  await assert.rejects(() => sendPasswordResetEmail(args), (e) => !e.message.includes("private_test") && !e.message.includes("public_test"));
});
