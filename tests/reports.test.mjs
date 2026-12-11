import assert from "node:assert/strict";
import test from "node:test";
import { createConfigurationSnapshot } from "../src/radar/configuration.ts";
import { radarConfiguration } from "../src/radar/projects.ts";
import { collectSources } from "../src/radar/collect.ts";
import { createReader } from "../src/radar/http.ts";
import { beginCollection, commitCollection, emptyRadarState } from "../src/radar/collection-types.ts";
import { analysisEvidence, buildReport, reportMarkdown, saveReport } from "../src/radar/reports.ts";

const quote = "The protocol changes the private API from version 1 to version 2.";
async function fixture() {
  const config = structuredClone(radarConfiguration);
  config.projects = [{ ...config.projects[0], sources: [config.projects[0].sources[0]] }];
  const configuration = createConfigurationSnapshot(config);
  const record = await collectSources(configuration, {}, "fixture-operation", {
    reader: createReader(configuration.limits, undefined, async (url) => ({ url, status: 200, headers: { "content-type": "text/html" }, body: `<article><h1>Protocol documentation</h1><p>${quote}</p></article>` })),
  });
  const evidence = analysisEvidence(record)[0];
  const draft = {
    operationId: record.operationId,
    findings: [{ projectId: "aztec", title: "Review the private interface", observation: "The documentation describes an API update.", implication: "An existing integration may need review.", relevance: "high", attribution: "agent-inference", citations: [{ evidenceId: evidence.evidenceId, quote }] }],
    questions: ["Which integrations require migration?"],
  };
  const pending = beginCollection(emptyRadarState(), { operationId: record.operationId, revision: 0, configuration, startedAt: record.startedAt });
  return { record, draft, state: commitCollection(pending, record) };
}

test("publication derives citation URLs, dates, coverage and baseline labels from saved evidence", async () => {
  const { record, draft } = await fixture();
  const report = buildReport(record, draft);
  assert.equal(report.author, "model");
  assert.equal(report.findings[0].basis, "baseline");
  assert.equal(report.findings[0].citations[0].url, record.sources[0].observation.items[0].url);
  assert.equal(report.findings[0].citations[0].publishedAt, null);
  assert.deepEqual(report.coverage, { successful: 1, total: 1 });
});

test("unknown, cross-project and unsupported citations cannot publish", async () => {
  const { record, draft } = await fixture();
  for (const mutate of [
    (draft) => { draft.findings[0].citations[0].evidenceId = "invented"; },
    (draft) => { draft.findings[0].projectId = "zama"; },
    (draft) => { draft.findings[0].citations[0].quote = "A fabricated claim with no source support."; },
    (draft) => { draft.findings[0].citations = []; },
    (draft) => { draft.findings[0].citations[0].url = "https://invented.example/"; },
  ]) {
    const invalid = structuredClone(draft); mutate(invalid);
    assert.throws(() => buildReport(record, invalid));
  }
});

test("previous-only quotes are rejected; changed evidence windows support later edits", async () => {
  const { record, draft } = await fixture();
  record.sources[0].outcome = "changed";
  record.outcome = "changed";
  record.sources[0].changes = [{ url: record.sources[0].observation.items[0].url, kind: "edited", before: "Old behavior is no longer current.", after: "New behavior is explicitly documented in a later section." }];
  draft.findings[0].citations[0].quote = record.sources[0].changes[0].before;
  assert.throws(() => buildReport(record, draft), /current saved evidence/);
  draft.findings[0].citations[0].quote = record.sources[0].changes[0].after;
  assert.equal(buildReport(record, draft).findings[0].basis, "change");
});

test("unchanged and failed runs produce deterministic reports without invented findings", async () => {
  const { record, draft } = await fixture();
  for (const outcome of ["unchanged", "failed"]) {
    const saved = { ...structuredClone(record), outcome };
    if (outcome === "failed") saved.sources = [{ ...saved.sources[0], outcome: "failed", observation: null, error: "Source HTTP 503" }];
    assert.throws(() => buildReport(saved, draft), /cannot publish new findings/);
    const report = buildReport(saved, { operationId: saved.operationId, findings: [], questions: [] }, "system");
    assert.equal(report.findings.length, 0);
    assert.equal(report.author, "system");
    assert.equal(report.coverage.successful, outcome === "failed" ? 0 : 1);
  }
});

test("publication is idempotent and invalid analysis cannot modify saved collection evidence", async () => {
  const { state, draft } = await fixture();
  const before = JSON.stringify(state);
  const invalid = structuredClone(draft); invalid.findings[0].citations[0].quote = "Unsupported current claim.";
  assert.throws(() => saveReport(state, invalid));
  assert.equal(JSON.stringify(state), before);
  const saved = saveReport(state, draft);
  assert.equal(saved.reports.length, 1);
  assert.equal(saveReport(saved, draft), saved);
  assert.deepEqual(saved.observations, state.observations);
  assert.throws(() => saveReport(state, { ...draft, operationId: "unknown" }), /not found/);
});

test("collection updates retain published reports; Markdown preserves quotes and escapes raw HTML", async () => {
  const { state, draft, record } = await fixture();
  draft.findings[0].title = "<img src=x onerror=alert(1)>";
  const saved = saveReport(state, draft);
  const markdown = reportMarkdown(saved.reports[0]);
  assert.ok(markdown.includes(quote));
  assert.ok(markdown.includes("Initial baseline"));
  assert.ok(markdown.includes("\\<img"));
  assert.equal(markdown.includes("### <img"), false);
  const nextRecord = { ...record, operationId: "next" };
  const next = beginCollection(saved, { operationId: "next", configuration: record.configuration, revision: saved.revision, startedAt: record.startedAt });
  assert.deepEqual(commitCollection(next, nextRecord).reports, saved.reports);
});

test("English republication replaces a legacy report while preserving evidence and idempotency", async () => {
  const { state, draft } = await fixture();
  const saved = saveReport(state, draft);
  const legacy = structuredClone(saved);
  delete legacy.reports[0].language;
  legacy.reports[0].findings[0].title = "Legacy report awaiting English republication";
  const updated = saveReport(legacy, draft);
  assert.equal(updated.reports.length, 1);
  assert.equal(updated.reports[0].language, "en");
  assert.equal(updated.reports[0].findings[0].title, draft.findings[0].title);
  assert.deepEqual(updated.observations, legacy.observations);
  assert.deepEqual(updated.history, legacy.history);
  assert.equal(saveReport(updated, draft), updated);
  const markdown = reportMarkdown(updated.reports[0]);
  assert.ok(markdown.includes("Sources checked:"));
  assert.ok(markdown.includes("Open questions"));
  assert.ok(markdown.includes("AI-assisted analysis."));
});
