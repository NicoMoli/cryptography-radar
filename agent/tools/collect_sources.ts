import { defineTool } from "eve/tools";
import { z } from "zod";
import { radarState } from "../lib/radar-state.ts";
import { beginCollection, commitCollection } from "../../src/radar/collection-types.ts";
import { createConfigurationSnapshot } from "../../src/radar/configuration.ts";
import { radarConfiguration } from "../../src/radar/projects.ts";
import { analysisEvidence, saveReport } from "../../src/radar/reports.ts";
import type { CollectionRecord, RadarState } from "../../src/radar/collection-types.ts";

function analysisInput(record: CollectionRecord | undefined, state: RadarState) {
  if (!record) throw new Error("Saved collection not found");
  const report = state.reports?.find(({ operationId, language }) => operationId === record.operationId && language === "en") ?? null;
  return {
    operationId: record.operationId, outcome: record.outcome,
    projects: record.configuration.projects.map(({ id, name, focus }) => ({ id, name, focus })),
    evidence: report ? [] : analysisEvidence(record),
    sourceErrors: record.sources.filter(({ outcome }) => outcome === "failed").map(({ projectId, sourceId, error }) => ({ projectId, sourceId, error })),
    analysisRequired: report === null, report,
  };
}

export default defineTool({
  description: "Collect bounded official sources and save a deterministic collection audit and baselines in this monitoring session. Changes are candidates, not validated research findings. Repeated calls in one turn reuse the collection.",
  inputSchema: z.object({}).strict(),
  async execute(_input, ctx) {
    const operationId = `${ctx.session.id}:${ctx.session.turn.id}`;
    if (radarState.get().lastRequestId === operationId) return analysisInput(radarState.get().history[0], radarState.get());
    const existing = radarState.get().history.find((record) => record.operationId === operationId);
    if (existing) return analysisInput(existing, radarState.get());
    // A failed analysis must not turn its already-collected changes into an empty next-run report.
    const unreported = radarState.get().history.find((record) =>
      !["unchanged", "failed"].includes(record.outcome) && !(radarState.get().reports ?? []).some((report) => report.operationId === record.operationId && report.language === "en"),
    );
    if (unreported && !radarState.get().pending) return analysisInput(unreported, radarState.get());
    radarState.update((state) => beginCollection(state, state.pending ?? {
      operationId, revision: state.revision,
      configuration: createConfigurationSnapshot(radarConfiguration), startedAt: new Date().toISOString(),
    }));
    const pending = radarState.get().pending;
    if (!pending) throw new Error("No pending collection");
    const { collectSources } = await import("../../src/radar/collect.ts");
    const record = await collectSources(pending.configuration, radarState.get().observations, pending.operationId, {
      startedAt: pending.startedAt, signal: ctx.abortSignal,
    });
    ctx.abortSignal.throwIfAborted();
    radarState.update((state) => {
      const committed = { ...commitCollection(state, record), lastRequestId: operationId };
      return ["unchanged", "failed"].includes(record.outcome)
        ? saveReport(committed, { operationId: record.operationId, findings: [], questions: [] }, "system")
        : committed;
    });
    return analysisInput(radarState.get().history[0], radarState.get());
  },
  endsTurn: (output) => !output.analysisRequired,
});
