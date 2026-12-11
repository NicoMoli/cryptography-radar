import assert from "node:assert/strict";
import test from "node:test";
import {
  assertKnownProject,
  createConfigurationSnapshot,
  isAllowedSourceUrl,
  sourceIdentity,
  validateConfiguration,
} from "../src/radar/configuration.ts";
import { radarConfiguration } from "../src/radar/projects.ts";

const fresh = () => structuredClone(radarConfiguration);

test("initial watchlist includes Aztec and Zama with six sources", () => {
  const snapshot = createConfigurationSnapshot(fresh());
  assert.deepEqual(snapshot.projects.map(({ id }) => id), ["aztec", "zama"]);
  assert.equal(snapshot.projects.flatMap(({ sources }) => sources).length, 6);
  assert.match(snapshot.hash, /^[a-f0-9]{64}$/);
});

test("a synthetic third project uses configuration without a fixed enum", () => {
  const config = fresh();
  const fixture = structuredClone(config.projects[0]);
  fixture.id = "fixture-privacy";
  fixture.name = "Synthetic privacy project";
  fixture.sources = [{
    ...fixture.sources[0],
    url: "https://example.org/research",
    allowedLocations: [{ host: "example.org", pathPrefix: "/research" }],
  }];
  config.projects.push(fixture);
  const snapshot = createConfigurationSnapshot(config);
  assert.equal(snapshot.projects.length, 3);
  assertKnownProject(snapshot, "fixture-privacy");
  assert.equal(snapshot.projects.find(({ id }) => id === fixture.id).sources.length, 1);
});

test("unknown model-supplied project IDs are rejected against the batch", () => {
  const snapshot = createConfigurationSnapshot(fresh());
  assert.throws(() => assertKnownProject(snapshot, "unconfigured"), /Unknown project/);
  assert.throws(() => assertKnownProject(snapshot, { id: "aztec" }), /Unknown project/);
});

test("project/source IDs must be unique and stable slugs", () => {
  const config = fresh();
  config.projects.push(structuredClone(config.projects[0]));
  assert.throws(() => validateConfiguration(config), /Duplicate project ID/);
  config.projects.pop();
  config.projects[0].sources.push(structuredClone(config.projects[0].sources[0]));
  assert.throws(() => validateConfiguration(config), /Duplicate source ID/);
  config.projects[0].sources.pop();
  config.projects[0].id = "Aztec unsafe id";
  assert.throws(() => validateConfiguration(config), /Invalid project ID/);
});

test("reject empty watchlists and enabled projects without enabled sources", () => {
  const config = fresh();
  config.projects.forEach((project) => { project.enabled = false; });
  assert.throws(() => validateConfiguration(config), /Enable at least one project/);
  config.projects[0].enabled = true;
  config.projects[0].sources.forEach((source) => { source.enabled = false; });
  assert.throws(() => validateConfiguration(config), /enable at least one source/);
});

test("reject budgets too small for initial checks and invalid positive limits", () => {
  const config = fresh();
  config.limits.maxRequests = 5;
  assert.throws(() => validateConfiguration(config), /Enabled sources.*exceed/);
  config.limits.maxRequests = 12;
  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    config.limits.maxResponseBytes = invalid;
    assert.throws(() => validateConfiguration(config), /positive integer/);
  }
});

test("reject timeout longer than deadline and excessive concurrency", () => {
  const config = fresh();
  config.limits.requestTimeoutMs = config.limits.deadlineMs + 1;
  assert.throws(() => validateConfiguration(config), /timeout exceeds/);
  config.limits.requestTimeoutMs = 15_000;
  config.limits.concurrency = 13;
  assert.throws(() => validateConfiguration(config), /Concurrency exceeds/);
});

test("allow exact host and path descendants without matching siblings", () => {
  const source = fresh().projects[0].sources[2];
  source.url = "https://github.com/AztecProtocol/aztec-packages/releases";
  assert.equal(isAllowedSourceUrl(source, `${source.url}/tag/v1.0`), true);
  for (const url of [
    "http://github.com/AztecProtocol/aztec-packages/releases",
    "https://github.com.evil.example/AztecProtocol/aztec-packages/releases",
    "https://github.com/another-owner/aztec-packages/releases",
    `${source.url}-other`,
    `${source.url}/../issues`,
    `${source.url}%2f..%2fissues`,
    `${source.url}#fragment`,
    source.url.replace("https://", "https://user:password@"),
    source.url.replace("github.com", "github.com:8443"),
    "file:///etc/passwd",
    "not a URL",
  ]) assert.equal(isAllowedSourceUrl(source, url), false, url);
});

test("reject mismatched URL policies and local/IP/wildcard host configuration", () => {
  const config = fresh();
  const source = config.projects[0].sources[0];
  source.url = "https://unapproved.example/";
  assert.throws(() => validateConfiguration(config), /outside its HTTPS allowlist/);
  for (const host of ["127.0.0.1", "localhost", "internal.local", "*.aztec.network"]) {
    source.allowedLocations = [{ host, pathPrefix: "/" }];
    assert.throws(() => validateConfiguration(config), /exact public DNS hostname/);
  }
});

test("reject unsupported extractors and malformed source settings", () => {
  for (const [field, value, expected] of [
    ["extraction", "invented", /unsupported extraction/],
    ["kind", "invented", /unsupported source kind/],
    ["extractionVersion", 0, /extraction version/],
    ["discoveryLimit", -1, /discovery limit/],
  ]) {
    const config = fresh();
    config.projects[0].sources[0][field] = value;
    assert.throws(() => validateConfiguration(config), expected);
  }
});

test("renaming/disabling projects leaves earlier snapshot metadata detached", () => {
  const config = fresh();
  const saved = createConfigurationSnapshot(config);
  const identity = saved.projects[0].sources[0].identity;
  config.projects[0].name = "New display name";
  config.projects[0].focus = "New description";
  const renamed = createConfigurationSnapshot(config);
  assert.notEqual(saved.hash, renamed.hash);
  assert.equal(renamed.projects[0].sources[0].identity, identity);
  config.projects[0].enabled = false;
  assert.deepEqual(createConfigurationSnapshot(config).projects.map(({ id }) => id), ["zama"]);
  assert.equal(saved.projects[0].name, "Aztec");
  assert.equal(saved.projects[0].sources[0].identity, identity);
});

test("source changes alter only that baseline identity", () => {
  const config = fresh();
  const original = createConfigurationSnapshot(config);
  config.projects[0].sources[0].extractionVersion++;
  const changed = createConfigurationSnapshot(config);
  const changedId = config.projects[0].sources[0].id;
  assert.notEqual(
    original.projects[0].sources.find(({ id }) => id === changedId).identity,
    changed.projects[0].sources.find(({ id }) => id === changedId).identity,
  );
  assert.equal(original.projects[1].sources[0].identity, changed.projects[1].sources[0].identity);
  const source = config.projects[1].sources[0];
  const identity = sourceIdentity("zama", source);
  source.url = "https://docs.zama.org/protocol";
  assert.notEqual(sourceIdentity("zama", source), identity);
});

test("disabled sources are absent and project-local source IDs do not collide", () => {
  const config = fresh();
  config.projects[0].sources[0].enabled = false;
  const snapshot = createConfigurationSnapshot(config);
  assert.equal(snapshot.projects[0].sources.length, 2);
  const left = config.projects[0].sources[1];
  const right = { ...left };
  assert.notEqual(sourceIdentity("aztec", left), sourceIdentity("zama", right));
});

test("project and source order do not change snapshot identity", () => {
  const config = fresh();
  const original = createConfigurationSnapshot(config);
  config.projects.reverse();
  config.projects.forEach((project) => { project.sources.reverse(); });
  assert.equal(createConfigurationSnapshot(config).hash, original.hash);
});
