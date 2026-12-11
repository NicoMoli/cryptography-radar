import { createServer, request } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const assets = new Map([
  ["/radar/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/radar/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/radar/app.js", ["app.js", "text/javascript; charset=utf-8"]],
]);
const routes = new Set(["auth", "login", "logout", "analyze", "collect", "reports", "markdown", "session"].map((name) => `/eve/v1/radar/${name}`));
const publicRoot = new URL("../public/radar/", import.meta.url);

// Development only: static files and the Radar API share an origin in the browser.
export function createPreviewServer(apiPort = 2000) {
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) throw new Error("Invalid RADAR_API_PORT");
  const upstreamOrigin = `http://127.0.0.1:${apiPort}`;
  const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const finish = (status, message) => { res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }); res.end(message); };
    if (req.headers.host !== new URL(origin).host) return finish(403, "Host not allowed");
    const url = new URL(req.url, origin);
    if (routes.has(url.pathname)) {
      if (req.headers.origin && req.headers.origin !== origin) return finish(403, "Origin not allowed");
      const headers = { ...req.headers, host: new URL(upstreamOrigin).host };
      if (headers.origin === origin) headers.origin = upstreamOrigin;
      const upstream = request(new URL(url.pathname + url.search, upstreamOrigin), { method: req.method, headers }, (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      });
      upstream.setTimeout(30_000, () => upstream.destroy(new Error("Eve request timed out")));
      upstream.on("error", () => {
        if (!res.headersSent) finish(502, "Eve is unavailable. Start npm run dev and check RADAR_API_PORT.");
        else res.destroy();
      });
      req.on("aborted", () => upstream.destroy());
      res.on("close", () => { if (!res.writableEnded) upstream.destroy(); });
      req.pipe(upstream);
      return;
    }
    if (url.pathname === "/" && req.method === "GET") { res.writeHead(302, { location: "/radar/index.html" }); res.end(); return; }
    const asset = assets.get(url.pathname);
    if (!asset || !["GET", "HEAD"].includes(req.method)) return finish(404, "Not found");
    try {
      const body = await readFile(new URL(asset[0], publicRoot));
      res.writeHead(200, { "content-type": asset[1], "cache-control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch { finish(500, "Unable to read UI asset"); }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.RADAR_UI_PORT ?? 3210);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid RADAR_UI_PORT");
  const apiPort = Number(process.env.RADAR_API_PORT ?? 2000);
  const server = createPreviewServer(apiPort);
  server.on("error", (error) => { console.error(`UI preview failed: ${error.message}`); process.exitCode = 1; });
  server.listen(port, "127.0.0.1", () => console.log(`Radar UI: http://127.0.0.1:${port}/radar/index.html\nEve API: http://127.0.0.1:${apiPort} (start npm run dev separately)`));
}
