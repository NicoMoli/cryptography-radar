import assert from "node:assert/strict";
import test from "node:test";
import { authorized, boundedJson, operatorCookie, validOperatorToken } from "../src/radar/operator-auth.ts";

const token = "test-operator-token-not-for-production-123456";
const previous = process.env.RADAR_OPERATOR_TOKEN;
test.before(() => { process.env.RADAR_OPERATOR_TOKEN = token; });
test.after(() => { if (previous === undefined) delete process.env.RADAR_OPERATOR_TOKEN; else process.env.RADAR_OPERATOR_TOKEN = previous; });

test("operator token supports existing server-to-server bearer access", () => {
  assert.equal(validOperatorToken(token), true);
  assert.equal(validOperatorToken("wrong"), false);
  assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/reports")), false);
  assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/analyze", { method: "POST", headers: { authorization: `Bearer ${token}` } }), true), true);
});

test("browser cookie is signed, HttpOnly, scoped, secure on HTTPS and excludes the operator secret", () => {
  const cookie = operatorCookie(new Request("https://radar.example/eve/v1/radar/login"));
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /; Secure/);
  assert.match(cookie, /Path=\/eve\/v1\/radar/);
  assert.equal(cookie.includes(token), false);
  const pair = cookie.split(";")[0];
  assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/reports", { headers: { cookie: pair } })), true);
  assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/reports", { headers: { cookie: `${pair}tampered` } })), false);
});

test("cookie-authenticated actions require same-origin protection", () => {
  const pair = operatorCookie(new Request("https://radar.example/eve/v1/radar/login")).split(";")[0];
  for (const origin of [undefined, "https://attacker.example"]) {
    const headers = { cookie: pair }; if (origin) headers.origin = origin;
    assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/analyze", { method: "POST", headers }), true), false);
  }
  assert.equal(authorized(new Request("https://radar.example/eve/v1/radar/analyze", { method: "POST", headers: { cookie: pair, origin: "https://radar.example" } }), true), true);
  assert.match(operatorCookie(new Request("https://radar.example/"), true), /Max-Age=0/);
});

test("login JSON rejects oversized bodies before parsing", async () => {
  assert.deepEqual(await boundedJson(new Request("https://radar.example/", { method: "POST", body: JSON.stringify({ token }) })), { token });
  await assert.rejects(boundedJson(new Request("https://radar.example/", { method: "POST", body: "x".repeat(4097) })), /too large/);
});
