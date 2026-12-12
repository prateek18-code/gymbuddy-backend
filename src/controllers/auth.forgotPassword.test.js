import { test, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

process.env.ACCESS_TOKEN_SECRET ??= "test-access";
process.env.REFRESH_TOKEN_SECRET ??= "test-refresh";
process.env.API_URL = "https://api.test";
Object.assign(process.env, {
  EMAILJS_SERVICE_ID: "service_test",
  EMAILJS_TEMPLATE_ID: "template_test",
  EMAILJS_PUBLIC_KEY: "public_test",
  EMAILJS_PRIVATE_KEY: "private_test",
});

const { forgotPassword } = await import("./auth.controller.js");
const { default: User } = await import("../models/user.model.js");
const { default: hashToken } = await import("../utils/hashToken.js");

const GENERIC = "If your account exists, a reset link will be sent to your email.";
const realFetch = globalThis.fetch;
let fetchCalls, updateCalls, saved;

const makeUser = (extra = {}) => ({
  _id: "u1",
  name: "Riya",
  email: "riya@example.com",
  passwordResetTokenHash: undefined,
  passwordResetExpiresAt: undefined,
  save: async function () { saved.push({ hash: this.passwordResetTokenHash, expires: this.passwordResetExpiresAt }); },
  ...extra,
});

const stubUser = (user) => mock.method(User, "findOne", () => ({ select: async () => user }));
const stubFetch = (status) => {
  globalThis.fetch = async (url, options) => { fetchCalls.push(JSON.parse(options.body)); return new Response("x", { status }); };
};

// asyncHandler doesn't return its promise, so wait for the response (or next(err)) instead
const run = (email) => new Promise((resolve, reject) => {
  const res = { statusCode: null, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; resolve(this); return this; } };
  forgotPassword({ body: { email } }, res, (err) => (err ? reject(err) : resolve(res)));
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 50)); // let the background send finish

beforeEach(() => { fetchCalls = []; updateCalls = []; saved = []; mock.method(User, "updateOne", async (...a) => { updateCalls.push(a); return {}; }); mock.method(console, "error", () => {}); });
afterEach(() => { mock.restoreAll(); globalThis.fetch = realFetch; });

test("unknown email gets the generic answer and nothing is sent", async () => {
  stubUser(null); stubFetch(200);
  const res = await run("nobody@example.com");
  await settle();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, GENERIC);
  assert.equal(fetchCalls.length, 0);
});

test("existing user: stores only a hash, expires in 15 min, emails the raw token", async () => {
  const user = makeUser();
  stubUser(user); stubFetch(200);
  const before = Date.now();
  const res = await run("riya@example.com");
  await settle();

  assert.equal(res.body.message, GENERIC);
  assert.equal(saved.length, 1);
  const minutes = (saved[0].expires.getTime() - before) / 60000;
  assert.ok(minutes > 14.9 && minutes <= 15.01, `expiry was ${minutes} min`);

  assert.equal(fetchCalls.length, 1);
  const link = fetchCalls[0].template_params.reset_link;
  const rawToken = link.split("/").pop();
  assert.match(link, /^https:\/\/api\.test\/api\/auth\/reset-password\/[0-9a-f]{64}$/);
  assert.equal(saved[0].hash, hashToken(rawToken));
  assert.notEqual(saved[0].hash, rawToken); // the database never holds the raw token
  assert.equal(updateCalls.length, 0);
});

test("EmailJS failure: still the generic answer, and the unused token is cleared", async () => {
  stubUser(makeUser()); stubFetch(403);
  const res = await run("riya@example.com");
  await settle();

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, GENERIC);
  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0][1], { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } });
  assert.equal(updateCalls[0][0].passwordResetTokenHash, saved[0].hash); // only OUR token is removed
});

test("a link issued less than a minute ago is not re-sent", async () => {
  stubUser(makeUser({ passwordResetExpiresAt: new Date(Date.now() + 14.5 * 60 * 1000) })); stubFetch(200);
  const res = await run("riya@example.com");
  await settle();

  assert.equal(res.body.message, GENERIC);
  assert.equal(saved.length, 0);
  assert.equal(fetchCalls.length, 0);
});

test("an older link can be replaced by a new request", async () => {
  stubUser(makeUser({ passwordResetExpiresAt: new Date(Date.now() + 5 * 60 * 1000) })); stubFetch(200);
  await run("riya@example.com");
  await settle();
  assert.equal(saved.length, 1);
  assert.equal(fetchCalls.length, 1);
});

test("rejects a missing email", async () => {
  stubUser(null);
  await assert.rejects(() => run("   "), /valid email/);
});
