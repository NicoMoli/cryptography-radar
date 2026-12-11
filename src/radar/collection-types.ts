import { z } from "zod";
import type { ConfigurationSnapshot } from "./configuration.ts";
import type { PublishedReport } from "./reports.ts";

export const itemSchema = z.object({
  url: z.url(), title: z.string(), text: z.string().max(32_000), hash: z.string(),
  publishedAt: z.string().nullable(),
});
export const observationSchema = z.object({
  identity: z.string(), requestedUrl: z.url(), finalUrl: z.url(),
  retrievedAt: z.iso.datetime(), status: z.number(),
  etag: z.string().nullable(), lastModified: z.string().nullable(),
  items: z.array(itemSchema).max(500),
  seen: z.record(z.string(), z.string()).refine((seen) => Object.keys(seen).length <= 500, "Seen-item limit exceeded"),
});
export type Observation = z.infer<typeof observationSchema>;
export type SourceItem = z.infer<typeof itemSchema>;
export type Observations = Record<string, Observation>;

export type SourceResult = {
  projectId: string; sourceId: string;
  outcome: "baseline" | "changed" | "unchanged" | "failed";
  error: string | null;
  observation: Observation | null;
  changes: { url: string; kind: "newly-observed" | "edited"; before: string; after: string }[];
};
export type CollectionRecord = {
  operationId: string; configuration: ConfigurationSnapshot;
  startedAt: string; completedAt: string;
  outcome: "baseline" | "changed" | "unchanged" | "partial" | "failed";
  requests: number; sources: SourceResult[];
};
export type PendingCollection = {
  operationId: string; revision: number; configuration: ConfigurationSnapshot; startedAt: string;
};
export type RadarState = {
  revision: number; observations: Observations;
  pending: PendingCollection | null; history: CollectionRecord[];
  lastRequestId: string | null;
  reports?: PublishedReport[];
  reportAttempts?: Record<string, { turnId: string; count: number }>;
};
export const emptyRadarState = (): RadarState => ({ revision: 0, observations: {}, pending: null, history: [], lastRequestId: null });
export const sourceKey = (projectId: string, sourceId: string) => `${projectId}/${sourceId}`;

export function beginCollection(state: RadarState, pending: PendingCollection): RadarState {
  if (state.history.some((record) => record.operationId === pending.operationId)) return state;
  if (state.pending) {
    if (state.pending.operationId !== pending.operationId) throw new Error("Another collection is pending; resume it before starting a new one");
    return state;
  }
  if (pending.revision !== state.revision) throw new Error("Stale collection revision");
  return { ...state, pending: structuredClone(pending) };
}

export function commitCollection(state: RadarState, record: CollectionRecord): RadarState {
  if (state.history.some((saved) => saved.operationId === record.operationId)) return state;
  if (!state.pending || state.pending.operationId !== record.operationId || state.pending.revision !== state.revision) {
    throw new Error("Stale collection: recompare against the latest observations");
  }
  if (record.configuration.hash !== state.pending.configuration.hash) throw new Error("Collection configuration mismatch");
  const expected = state.pending.configuration.projects.flatMap((project) => project.sources.map((source) => sourceKey(project.id, source.id)));
  const received = record.sources.map((source) => sourceKey(source.projectId, source.sourceId));
  if (received.length !== expected.length || new Set(received).size !== received.length || received.some((key) => !expected.includes(key))) {
    throw new Error("Collection source coverage mismatch");
  }
  const observations = { ...state.observations };
  for (const result of record.sources) {
    if (result.outcome !== "failed") {
      const observation = observationSchema.parse(result.observation);
      const project = record.configuration.projects.find(({ id }) => id === result.projectId);
      const source = project?.sources.find(({ id }) => id === result.sourceId);
      if (!source || source.identity !== observation.identity) throw new Error("Source identity mismatch");
      observations[sourceKey(result.projectId, result.sourceId)] = structuredClone(observation);
    }
  }
  const next = {
    revision: state.revision + 1, observations, pending: null,
    lastRequestId: state.lastRequestId,
    reports: state.reports ?? [],
    reportAttempts: Object.fromEntries(Object.entries(state.reportAttempts ?? {}).filter(([id]) => id === record.operationId || state.history.slice(0, 9).some((entry) => entry.operationId === id))),
    // Full last-good text lives once in observations. History keeps explicit audit excerpts.
    history: [{ ...structuredClone(record), sources: record.sources.map((source) => ({
      ...structuredClone(source), observation: source.observation ? {
        ...structuredClone(source.observation),
        seen: {},
        items: source.observation.items.map((item) => ({ ...item, text: item.text.slice(0, 2_000) })),
      } : null,
    })) }, ...state.history].slice(0, 10),
  };
  if (Buffer.byteLength(JSON.stringify(next), "utf8") > 1_048_576) throw new Error("Monitoring state exceeds 1 MiB; explicit retention review required");
  return next;
}
