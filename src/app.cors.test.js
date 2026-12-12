import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.ACCESS_TOKEN_SECRET ??= "test-access";
process.env.REFRESH_TOKEN_SECRET ??= "test-refresh";
process.env.CLIENT_URL = "http://localhost:5173/"; // trailing slash on purpose
process.env.APP_URL = "http://localhost:3000";

const { default: app } = await import("./app.js");
let server, port;

before(() => new Promise((resolve) => { server = app.listen(0, () => { port = server.address().port; resolve(); }); }));
after(() => server.close());

// A preflight never reaches a controller, so this tests CORS only (no database needed).
const preflight = (origin, host = `localhost:${port}`) =>
  new Promise((resolve) => {
    const req = http.request({
      host: "127.0.0.1", port, method: "OPTIONS", path: "/api/auth/change-password",
      headers: { Host: host, Origin: origin, "Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": "content-type" },
    }, (res) => { res.resume(); resolve({ status: res.statusCode, allow: res.headers["access-control-allow-origin"], creds: res.headers["access-control-allow-credentials"] }); });
    req.end();
  });

test("the React app (CLIENT_URL, even with a trailing slash) is allowed with credentials", async () => {
  const r = await preflight("http://localhost:5173");
  assert.equal(r.status, 204);
  assert.equal(r.allow, "http://localhost:5173");
  assert.equal(r.creds, "true");
});

test("the backend's own pages (reset/forgot password) are allowed", async () => {
  assert.equal((await preflight(`http://localhost:${port}`)).status, 204);          // same host
  assert.equal((await preflight("http://localhost:3000")).status, 204);             // APP_URL
  assert.equal((await preflight("http://192.168.1.5:4000", "192.168.1.5:4000")).status, 204); // opened by LAN address
});

test("an unknown website is rejected", async () => {
  const r = await preflight("http://evil.example");
  assert.equal(r.status, 403);
  assert.equal(r.allow, undefined);
});
