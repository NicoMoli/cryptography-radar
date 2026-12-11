import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { Client } from "eve/client";

// Separate mocked agent, no provider credentials, real Eve state + local Workflow World.
// All generated files remain ignored under work/. Never deploy this test agent.
const root = resolve(import.meta.dirname, "..");
const project = resolve(root, "work", `state-runtime-${Date.now()}`);
const cli = resolve(root, "node_modules/eve/bin/eve.js");
const serve = process.argv.includes("--serve");
const operatorToken = serve ? "local-fixture-access-only-not-production-123456" : randomBytes(24).toString("hex");
await mkdir(resolve(project, "agent/tools"), { recursive: true });
await mkdir(resolve(project, "agent/channels"), { recursive: true });
await cp(resolve(root, "public"), resolve(project, "public"), { recursive: true });
await writeFile(resolve(project, "package.json"), JSON.stringify({ name: "radar-durability-fixture", private: true, type: "module", dependencies: { eve: "1.10.0" } }));
await writeFile(resolve(project, "agent/instructions.md"), "Call probe exactly once per request. This is a synthetic test.");
await writeFile(resolve(project, "agent/channels/eve.ts"), `
import { eveChannel } from "eve/channels/eve";
import { none } from "eve/channels/auth";
// Test-only anonymous fixture: permit the test driver to inspect the operator-owned monitor.
export default eveChannel({ auth: none(), sessionAccess: () => true });
`);
await writeFile(resolve(project, "agent/channels/radar.ts"), 'export { default } from "../../../../agent/channels/radar.ts";');
await writeFile(resolve(project, "agent/tools/publish_report.ts"), 'export { default } from "../../../../agent/tools/publish_report.ts";');
await writeFile(resolve(project, "agent/agent.ts"), `
import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
export default defineAgent({ defaultTools: false, limits: { sessionTimeoutMs: false }, model: mockModel(
  ({ lastUserMessage, userMessageCount, toolResults }) => {
    const probes = toolResults.filter((result) => result.output && typeof result.output === "object" && "revision" in result.output);
    if (probes.length < userMessageCount) return { toolCalls: [{ name: "probe", input: { collect: lastUserMessage === "collect" || lastUserMessage.includes("collect_sources") } }] };
    if (lastUserMessage.includes("publish_report")) return { toolCalls: [{ name: "publish_report", input: probes.at(-1).output.reportDraft }] };
    return JSON.stringify(probes.at(-1)?.output);
  }
) });
`);
await writeFile(resolve(project, "agent/tools/probe.ts"), `
import { defineTool } from "eve/tools";
import { z } from "zod";
import { radarState } from "../../../../agent/lib/radar-state.ts";
import { beginCollection, commitCollection } from "../../../../src/radar/collection-types.ts";
import { collectSources } from "../../../../src/radar/collect.ts";
import { createReader } from "../../../../src/radar/http.ts";
import { createConfigurationSnapshot } from "../../../../src/radar/configuration.ts";
import { radarConfiguration } from "../../../../src/radar/projects.ts";
import { analysisEvidence } from "../../../../src/radar/reports.ts";
export default defineTool({ description: "Probe real workflow persistence with synthetic source evidence", inputSchema: z.object({ collect: z.boolean() }),
  async execute({ collect }, ctx) {
    if (collect) {
      const config = structuredClone(radarConfiguration);
      config.projects = [config.projects[0]];
      config.projects[0].sources = [config.projects[0].sources.find((source) => source.kind === "documentation")];
      const configuration = createConfigurationSnapshot(config);
      const operationId = ctx.session.turn.id;
      radarState.update((state) => beginCollection(state, { operationId, configuration, revision: state.revision, startedAt: new Date().toISOString() }));
      const reader = createReader(configuration.limits, undefined, async (url) => ({ url, status: 200, headers: { "content-type": "text/html" }, body: "<article><h1>Synthetic fixture</h1><p>A synthetic private execution technical document for the local workflow recovery test.</p></article>" }));
      const record = await collectSources(configuration, radarState.get().observations, operationId, { reader });
      radarState.update((state) => commitCollection(state, record));
    }
    const record = radarState.get().history[0];
    const evidence = record ? analysisEvidence(record)[0] : null;
    const reportDraft = evidence ? { operationId: record.operationId, findings: [{ projectId: evidence.projectId, title: "Private execution: fixture evidence", observation: "The synthetic document describes private execution.", implication: "Review the integration requirements before adopting an API.", relevance: "high", attribution: "agent-inference", citations: [{ evidenceId: evidence.evidenceId, quote: "A synthetic private execution technical document for the local workflow recovery test." }] }], questions: ["Which guarantees would a real integration require?"] } : null;
    return { revision: radarState.get().revision, operations: radarState.get().history.map((record) => record.operationId), observationCount: Object.keys(radarState.get().observations).length, reportDraft };
  }
});
`);

function launch(args) {
  const child = spawn(process.execPath, [cli, ...args], { cwd: project, env: { ...process.env, RADAR_OPERATOR_TOKEN: operatorToken }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (data) => { log += data; });
  child.stderr.on("data", (data) => { log += data; });
  return { child, log: () => log };
}
const build = launch(["build"]);
const [buildCode] = await once(build.child, "exit");
assert.equal(buildCode, 0, build.log().slice(-6000));
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
await new Promise((done) => socket.close(done));
const baseUrl = `http://127.0.0.1:${port}`;
let server;

async function start() {
  server = launch(["start", "--host", "127.0.0.1", "--port", String(port), "--no-schedules"]);
  await new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(new Error(server.log().slice(-4000))), 30_000);
    const ready = (data) => {
      if (String(data).includes("[START]")) { clearTimeout(timeout); done(); }
    };
    server.child.stdout.on("data", ready);
    server.child.once("exit", (code) => { clearTimeout(timeout); reject(new Error(`Server exit ${code}: ${server.log().slice(-4000)}`)); });
  });
}
async function stop() {
  if (server && server.child.exitCode === null) {
    const exited = once(server.child, "exit");
    server.child.kill("SIGINT");
    await exited;
  }
}

try {
  await start();
  const client = new Client({ baseUrl });
  await client.health();
  const { session, delivery } = await client.sessions.create({ message: "collect" });
  const first = await delivery.result({ signal: AbortSignal.timeout(30_000) });
  assert.equal(first.status, "completed", JSON.stringify(first));
  const before = JSON.parse(first.reply);
  assert.equal(before.revision, 1);
  assert.equal(before.observationCount, 1);
  const saved = session.state;
  await stop();
  await start();
  const resumed = new Client({ baseUrl }).sessions.attach(saved.sessionId, saved);
  const read = await resumed.send("read");
  const result = await read.result({ signal: AbortSignal.timeout(30_000) });
  assert.equal(result.status, "completed", JSON.stringify(result));
  assert.deepEqual(JSON.parse(result.reply), before);
  assert.equal((await fetch(`${baseUrl}/eve/v1/radar/session`)).status, 401);
  const headers = { authorization: `Bearer ${operatorToken}` };
  assert.equal((await fetch(`${baseUrl}/eve/v1/radar/collect`, { method: "POST", headers })).status, 400);
  const started = await fetch(`${baseUrl}/eve/v1/radar/collect`, { method: "POST", headers: { ...headers, "idempotency-key": "recovery-fixture" } });
  assert.equal(started.status, 202);
  const receipt = await started.json();
  assert.equal(typeof receipt.sessionId, "string");
  const monitor = client.sessions.attach(receipt.sessionId);
  const audit = await (await monitor.send("read", { turnPolicy: "queue" })).result({ signal: AbortSignal.timeout(30_000) });
  assert.equal(audit.status, "completed", JSON.stringify(audit));
  assert.equal(JSON.parse(audit.reply).revision, 1);
  const duplicate = await fetch(`${baseUrl}/eve/v1/radar/collect`, { method: "POST", headers: { ...headers, "idempotency-key": "recovery-fixture" } });
  assert.equal(duplicate.status, 202);
  const mapped = await (await fetch(`${baseUrl}/eve/v1/radar/session`, { headers })).json();
  assert.equal(mapped.sessionId, receipt.sessionId);
  const projection = await (await fetch(`${baseUrl}/eve/v1/radar/reports`, { headers })).json();
  assert.equal(projection.reports.length, 1, JSON.stringify(projection));
  assert.equal(projection.reports[0].author, "model");
  assert.equal(projection.reports[0].findings[0].citations[0].quote.includes("synthetic"), true);
  const download = await fetch(`${baseUrl}/eve/v1/radar/markdown?operationId=${encodeURIComponent(projection.reports[0].operationId)}`, { headers });
  assert.equal(download.status, 200);
  assert.match(await download.text(), /Private execution/);
  assert.equal((await fetch(`${baseUrl}/eve/v1/radar/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: operatorToken }) })).status, 403);
  const login = await fetch(`${baseUrl}/eve/v1/radar/login`, { method: "POST", headers: { "content-type": "application/json", origin: baseUrl }, body: JSON.stringify({ token: operatorToken }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(`${baseUrl}/eve/v1/radar/reports`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/eve/v1/radar/analyze`, { method: "POST", headers: { cookie, "idempotency-key": "csrf" } })).status, 401);
  assert.equal((await fetch(`${baseUrl}/radar/index.html`)).status, 200);
  await stop(); await start();
  const recovered = await (await fetch(`${baseUrl}/eve/v1/radar/reports`, { headers })).json();
  assert.deepEqual(recovered.reports, projection.reports);
  console.log("PASS: source observations and collection history survived an actual Eve server restart in the same session (mock model, no provider calls).");
  console.log("PASS: production Radar routes reject unauthorized/invalid requests and keep one monitoring session for repeated operation keys.");
  console.log("PASS: mocked model selected evidence, published a cited report, served it to the UI, downloaded Markdown and recovered the publication after restart. Cookie and CSRF checks passed.");
  if (serve) {
    console.log(`Fixture UI available at ${baseUrl}/radar/index.html (synthetic data; test-only access key in this script).`);
    await new Promise((done) => process.once("SIGINT", done));
  }
} finally {
  await stop();
}
