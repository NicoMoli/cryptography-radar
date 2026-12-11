import { collectSources } from "../src/radar/collect.ts";
import { createConfigurationSnapshot } from "../src/radar/configuration.ts";
import { radarConfiguration } from "../src/radar/projects.ts";

// A read-only check. It does not create an Eve session or persist research state.
const record = await collectSources(createConfigurationSnapshot(radarConfiguration), {}, `smoke:${Date.now()}`);
console.log(JSON.stringify({
  outcome: record.outcome, requests: record.requests,
  sources: record.sources.map((source) => ({
    projectId: source.projectId, sourceId: source.sourceId, outcome: source.outcome,
    error: source.error, finalUrl: source.observation?.finalUrl,
    items: source.observation?.items.map((item) => ({ url: item.url, title: item.title, characters: item.text.length })),
  })),
}, null, 2));
if (record.sources.some(({ outcome }) => outcome === "failed")) process.exitCode = 1;
