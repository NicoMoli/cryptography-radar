import { defineTool } from "eve/tools";
import { radarState } from "../lib/radar-state.ts";
import { reportDraftSchema, saveReport } from "../../src/radar/reports.ts";

export default defineTool({
  description: "Publish a concise English-only technical report inside this application. Select relevant findings, explain their implications, and cite exact quotes with evidence IDs from collect_sources. No external posting occurs. Validation checks provenance, not logical entailment. One correction attempt is allowed after an invalid draft.",
  inputSchema: reportDraftSchema,
  endsTurn: true,
  execute(input, ctx) {
    const existing = (radarState.get().reports ?? []).find(({ operationId, language }) => operationId === input.operationId && language === "en");
    if (existing) return existing;
    if (!radarState.get().history.some(({ operationId }) => operationId === input.operationId)) throw new Error("Saved collection not found");
    const previous = radarState.get().reportAttempts?.[input.operationId];
    const attempts = previous?.turnId === ctx.session.turn.id ? previous.count : 0;
    if (attempts >= 2) throw new Error("Report validation failed twice. Stop and report the error; do not invent a successful publication.");
    radarState.update((state) => ({ ...state, reportAttempts: { ...state.reportAttempts, [input.operationId]: { turnId: ctx.session.turn.id, count: attempts + 1 } } }));
    radarState.update((state) => saveReport(state, input));
    return radarState.get().reports?.find(({ operationId, language }) => operationId === input.operationId && language === "en");
  },
});
