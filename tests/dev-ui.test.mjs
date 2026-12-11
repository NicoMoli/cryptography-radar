import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createPreviewServer } from "../scripts/dev-ui.mjs";

test("local UI serves only its assets and preserves authentication and origin protection", async (t) => {
  const api = createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    res.writeHead(200, { "content-type": "application/json", "set-cookie": "radar_session=fixture; HttpOnly; Path=/eve/v1/radar" });
    res.end(JSON.stringify({ path: req.url, origin: req.headers.origin, authorization: req.headers.authorization, cookie: req.headers.cookie, body }));
  });
  api.listen(0, "127.0.0.1"); await once(api, "listening");
  const preview = createPreviewServer(api.address().port);
  preview.listen(0, "127.0.0.1"); await once(preview, "listening");
  t.after(async () => { for (const server of [preview, api]) { const closed = once(server, "close"); server.close(); server.closeAllConnections(); await closed; } });
  const origin = `http://127.0.0.1:${preview.address().port}`;
  assert.match(await (await fetch(`${origin}/radar/index.html`)).text(), /lang="en"/);
  assert.equal((await fetch(`${origin}/.env`)).status, 404);
  assert.equal((await fetch(`${origin}/eve/v1/dev/schedules/weekly-research`)).status, 404);
  const response = await fetch(`${origin}/eve/v1/radar/login`, { method: "POST", headers: { origin, authorization: "Bearer fixture", cookie: "radar_session=fixture" }, body: "fixture-body" });
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  const forwarded = await response.json();
  assert.equal(forwarded.origin, `http://127.0.0.1:${api.address().port}`);
  assert.equal(forwarded.authorization, "Bearer fixture");
  assert.equal(forwarded.cookie, "radar_session=fixture");
  assert.equal(forwarded.body, "fixture-body");
  assert.equal((await fetch(`${origin}/eve/v1/radar/login`, { method: "POST", headers: { origin: "https://untrusted.example" } })).status, 403);
});
