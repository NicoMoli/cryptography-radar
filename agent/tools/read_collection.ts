import { defineTool } from "eve/tools";
import { z } from "zod";
import { radarState } from "../lib/radar-state.ts";

export default defineTool({
  description: "List summaries of the last ten collection audits, or read one full audit by operation ID. Evidence is excerpted and changes are candidates, not validated research reports.",
  inputSchema: z.object({ operationId: z.string().max(256).optional() }).strict(),
  execute({ operationId }) {
    const state = radarState.get();
    return {
      revision: state.revision, pendingOperationId: state.pending?.operationId ?? null,
      records: operationId ? state.history.filter((record) => record.operationId === operationId) : state.history.map((record) => ({
        operationId: record.operationId, startedAt: record.startedAt, completedAt: record.completedAt,
        outcome: record.outcome, projects: record.configuration.projects.map(({ id, name }) => ({ id, name })),
        checked: record.sources.filter(({ outcome }) => outcome !== "failed").length,
        failed: record.sources.filter(({ outcome }) => outcome === "failed").length,
      })),
      evidenceTextLimit: 2_000,
    };
  },
});
