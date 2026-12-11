import type { ConfigurationSnapshot } from "./configuration.ts";
import { sourceKey, type CollectionRecord, type Observation, type Observations, type SourceItem, type SourceResult } from "./collection-types.ts";
import { discoverArticles, extractArticle, extractReleases } from "./extract.ts";
import { createReader, type HttpResult, type SourceReader } from "./http.ts";

type ConfiguredSource = ConfigurationSnapshot["projects"][number]["sources"][number];

function requireSuccess(response: HttpResult): void {
  if (response.status !== 200) throw new Error(`Source HTTP ${response.status}`);
}

function compare(previous: Observation | undefined, observation: Observation): Pick<SourceResult, "outcome" | "changes"> {
  if (!previous || previous.identity !== observation.identity) return { outcome: "baseline", changes: [] };
  const changes: SourceResult["changes"] = [];
  for (const item of observation.items) {
    const oldHash = previous.seen[item.url];
    if (oldHash !== item.hash) {
      const before = previous.items.find(({ url }) => url === item.url)?.text ?? "";
      let prefix = 0;
      while (prefix < Math.min(before.length, item.text.length) && before[prefix] === item.text[prefix]) prefix++;
      const start = Math.max(0, prefix - 200);
      changes.push({
        url: item.url, kind: oldHash ? "edited" : "newly-observed",
        before: before.slice(start, start + 2_000), after: item.text.slice(start, start + 2_000),
      });
    }
  }
  return { outcome: changes.length ? "changed" : "unchanged", changes };
}

async function finishSource(
  reader: SourceReader, source: ConfiguredSource, initial: HttpResult,
  previous: Observation | undefined, now: string,
): Promise<Observation> {
  const reusable = previous?.identity === source.identity ? previous : undefined;
  if (initial.status === 304) {
    if (reusable) return { ...reusable, retrievedAt: now, status: 304 };
    initial = await reader.read(source, source.url);
  }
  requireSuccess(initial);
  let items: SourceItem[];
  if (source.extraction === "article") items = [extractArticle(initial)];
  else if (source.extraction === "release-index") items = extractReleases(initial, source);
  else {
    const urls = discoverArticles(initial, source);
    items = [];
    // Sequential within a source; global source workers bound concurrent reads.
    for (const url of urls) {
      const article = await reader.read(source, url);
      requireSuccess(article);
      items.push(extractArticle(article));
    }
  }
  const seen = { ...(reusable?.seen ?? {}) };
  for (const item of items) seen[item.url] = item.hash;
  if (Object.keys(seen).length > 500) throw new Error("Seen-item limit reached; source needs explicit retention review");
  return {
    identity: source.identity, requestedUrl: source.url, finalUrl: initial.url,
    retrievedAt: now, status: 200, etag: initial.headers.etag ?? null,
    lastModified: initial.headers["last-modified"] ?? null, items, seen,
  };
}

async function mapLimited<T, R>(values: T[], concurrency: number, task: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(values.length, concurrency) }, async () => {
    for (;;) {
      const index = cursor++;
      const value = values[index];
      if (value === undefined) return;
      results[index] = await task(value);
    }
  }));
  return results;
}

export async function collectSources(
  configuration: ConfigurationSnapshot, observations: Observations, operationId: string,
  options: { reader?: SourceReader; startedAt?: string; signal?: AbortSignal } = {},
): Promise<CollectionRecord> {
  const startedAt = options.startedAt ?? new Date().toISOString();
  const reader = options.reader ?? createReader(configuration.limits, options.signal);
  const entries = configuration.projects.flatMap((project) => project.sources.map((source) => ({ projectId: project.id, source })));
  // Check configured endpoints before spending the remaining budget on article discovery.
  const initial = await mapLimited(entries, configuration.limits.concurrency, async ({ projectId, source }) => {
    const previous = observations[sourceKey(projectId, source.id)];
    const headers: Record<string, string> = { accept: source.kind === "releases" ? "application/vnd.github+json" : source.kind === "blog" ? "text/html" : "text/html, text/markdown, text/plain" };
    if (source.extraction !== "article-index" && previous?.identity === source.identity) {
      if (previous.etag) headers["if-none-match"] = previous.etag;
      if (previous.lastModified) headers["if-modified-since"] = previous.lastModified;
    }
    try { return { response: await reader.read(source, source.url, headers), error: null }; }
    catch (error) { return { response: null, error: error instanceof Error ? error.message : "Source read failed" }; }
  });
  const sources = await mapLimited(entries.map((entry, index) => ({ ...entry, initial: initial[index] })), configuration.limits.concurrency, async ({ projectId, source, initial }): Promise<SourceResult> => {
    try {
      if (!initial?.response) throw new Error(initial?.error ?? "Source was not checked");
      const previous = observations[sourceKey(projectId, source.id)];
      const observation = await finishSource(reader, source, initial.response, previous, new Date().toISOString());
      return { projectId, sourceId: source.id, observation, error: null, ...compare(previous, observation) };
    } catch (error) {
      return { projectId, sourceId: source.id, outcome: "failed", observation: null, changes: [], error: error instanceof Error ? error.message : "Source extraction failed" };
    }
  });
  const failures = sources.filter(({ outcome }) => outcome === "failed").length;
  const outcome = failures === sources.length ? "failed" : failures ? "partial" : sources.some((source) => source.outcome === "changed") ? "changed" : sources.some((source) => source.outcome === "baseline") ? "baseline" : "unchanged";
  return { operationId, configuration, startedAt, completedAt: new Date().toISOString(), outcome, sources, requests: reader.requests };
}
