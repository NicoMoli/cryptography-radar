import { defineChannel, GET, POST, type RouteHandlerArgs } from "eve/channels";
import { z } from "zod";
import { authorized, boundedJson, configuredOperatorToken, operatorCookie, sameOrigin, validOperatorToken } from "../../src/radar/operator-auth.ts";
import { reportMarkdown } from "../../src/radar/reports.ts";
import { radarConfiguration } from "../../src/radar/projects.ts";
import { reportView } from "../lib/report-view.ts";

const address = "privacy-watchlist-v1";
const prompt = "Call collect_sources for the enabled official projects. If analysisRequired is true, inspect its saved evidence, select at most six technically relevant findings, write all titles, observations, developer implications and questions exclusively in English, and call publish_report with the operationId, findings and questions. Cite exact quotes and evidence IDs; never supply invented URLs. Prioritize meaningful API, architecture, privacy and security changes over marketing. Distinguish publisher claims from agent inference. Baseline material is orientation, not new news. Skip unsupported claims and put uncertainty in questions. If analysisRequired is false, the system already published the no-change/failure report. One repair attempt is allowed after invalid citation validation. Publication is inside this app only.";
const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(data, { status, headers: { "cache-control": "no-store", ...extra } });

async function startRun(request: Request, from: RouteHandlerArgs["from"]) {
  if (!authorized(request, true)) return json({ error: "Unauthorized access" }, 401);
  const key = request.headers.get("idempotency-key");
  if (!key || !/^[A-Za-z0-9:_-]{1,128}$/.test(key)) return json({ error: "Provide a stable Idempotency-Key (1-128 letters, digits, colon, underscore or hyphen)" }, 400);
  const delivery = await from(address).send(prompt, {
    auth: { authenticator: "radar-token", principalId: "operator", principalType: "user", attributes: {} },
    idempotencyKey: `manual:${key}`, turnPolicy: "queue",
  });
  return json(delivery, 202);
}

export default defineChannel({
  turnPolicy: "queue",
  async receive({ target, message: _message, ...send }, { from }) {
    z.object({ monitor: z.literal("default") }).strict().parse(target);
    return await from(address).send(prompt, { ...send, turnPolicy: "queue" });
  },
  routes: [
    GET("/eve/v1/radar/auth", async (request) => json({ authenticated: authorized(request), configured: configuredOperatorToken() !== null })),
    POST("/eve/v1/radar/login", async (request) => {
      if (!sameOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      try {
        const { token } = z.object({ token: z.string().min(24).max(512) }).strict().parse(await boundedJson(request));
        if (!validOperatorToken(token)) return json({ error: "Invalid access key" }, 401);
        return json({ authenticated: true }, 200, { "set-cookie": operatorCookie(request) });
      } catch { return json({ error: "Unable to validate the access key" }, 400); }
    }),
    POST("/eve/v1/radar/logout", async (request) => {
      if (!sameOrigin(request)) return json({ error: "Origin not allowed" }, 403);
      return json({ authenticated: false }, 200, { "set-cookie": operatorCookie(request, true) });
    }),
    POST("/eve/v1/radar/analyze", (request, { from }) => startRun(request, from)),
    POST("/eve/v1/radar/collect", (request, { from }) => startRun(request, from)),
    GET("/eve/v1/radar/session", async (request, { resolveSession }) => {
      if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
      const session = await resolveSession(address);
      return Response.json({ sessionId: session?.id ?? null, scope: "single-monitoring-session" });
    }),
    GET("/eve/v1/radar/reports", async (request, { resolveSession }) => {
      if (!authorized(request)) return json({ error: "Unauthorized access" }, 401);
      const requestId = new URL(request.url).searchParams.get("deliveryId");
      if (requestId && requestId.length > 256) return json({ error: "Invalid delivery ID" }, 400);
      const projects = radarConfiguration.projects.filter(({ enabled }) => enabled).map(({ id, name, focus }) => ({ id, name, focus }));
      const session = await resolveSession(address);
      if (!session) return json({ projects, sessionId: null, busy: false, reports: [], request: null, error: null });
      try { return json({ projects, ...await reportView(session, requestId) }); }
      catch { return json({ error: "Unable to retrieve session history" }, 503); }
    }),
    GET("/eve/v1/radar/markdown", async (request, { resolveSession }) => {
      if (!authorized(request)) return json({ error: "Unauthorized access" }, 401);
      const id = new URL(request.url).searchParams.get("operationId");
      const session = await resolveSession(address);
      if (!session || !id) return json({ error: "Report not found" }, 404);
      const report = (await reportView(session, null)).reports.find(({ operationId }) => operationId === id);
      if (!report) return json({ error: "Report not found" }, 404);
      return new Response(reportMarkdown(report), { headers: {
        "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store",
        "content-disposition": `attachment; filename="cryptography-radar-${report.collectedAt.slice(0, 10)}.md"`,
      } });
    }),
  ],
});
