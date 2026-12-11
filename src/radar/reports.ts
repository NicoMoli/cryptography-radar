import { z } from "zod";
import type { CollectionRecord, RadarState } from "./collection-types.ts";

export const reportDraftSchema = z.object({
  operationId: z.string().min(1).max(256),
  findings: z.array(z.object({
    projectId: z.string().min(1).max(80),
    title: z.string().trim().min(1).max(140),
    observation: z.string().trim().min(1).max(700),
    implication: z.string().trim().min(1).max(900),
    relevance: z.enum(["high", "medium", "low"]),
    attribution: z.enum(["publisher-claim", "agent-inference"]),
    citations: z.array(z.object({
      evidenceId: z.string().min(1).max(256), quote: z.string().trim().min(10).max(500),
    }).strict()).min(1).max(3),
  }).strict()).max(6),
  questions: z.array(z.string().trim().min(1).max(500)).max(6),
}).strict();

const citationSchema = z.object({
  evidenceId: z.string(), url: z.url(), title: z.string(), quote: z.string(),
  retrievedAt: z.string(), publishedAt: z.string().nullable(),
});
export const publishedReportSchema = z.object({
  operationId: z.string(), generatedAt: z.string(), collectedAt: z.string(),
  outcome: z.enum(["baseline", "changed", "unchanged", "partial", "failed"]),
  author: z.enum(["model", "system"]),
  // Reports saved before the English-only contract have no language marker.
  language: z.literal("en").optional(),
  projects: z.array(z.object({ id: z.string(), name: z.string(), focus: z.string() })),
  coverage: z.object({ successful: z.number(), total: z.number() }),
  findings: z.array(reportDraftSchema.shape.findings.element.omit({ citations: true }).extend({ citations: z.array(citationSchema), basis: z.enum(["baseline", "change", "context"]) })),
  questions: z.array(z.string()),
  errors: z.array(z.object({ projectId: z.string(), sourceId: z.string(), message: z.string() })),
  sources: z.array(citationSchema.omit({ quote: true })),
});
export type PublishedReport = z.infer<typeof publishedReportSchema>;

export function analysisEvidence(record: CollectionRecord) {
  return record.sources.flatMap((source) => (source.observation?.items ?? []).map((item, index) => {
    const change = source.changes.find(({ url }) => url === item.url);
    return {
      evidenceId: `${source.projectId}/${source.sourceId}/${index}`,
      projectId: source.projectId, sourceId: source.sourceId, sourceOutcome: source.outcome,
      url: item.url, title: item.title, currentText: item.text,
      changedText: change?.after ?? "", previousText: change?.before ?? "",
      publishedAt: item.publishedAt, retrievedAt: source.observation?.retrievedAt ?? record.completedAt,
    };
  }));
}

export function buildReport(record: CollectionRecord, input: unknown, author: "model" | "system" = "model"): PublishedReport {
  const draft = reportDraftSchema.parse(input);
  if (draft.operationId !== record.operationId) throw new Error("Report operation does not match the saved collection");
  if (draft.findings.length > record.configuration.limits.maxFindings) throw new Error("Report exceeds the configured finding limit");
  if (["unchanged", "failed"].includes(record.outcome) && draft.findings.length) throw new Error("This collection cannot publish new findings");
  const evidence = analysisEvidence(record);
  const findings = draft.findings.map((finding) => ({
    ...finding,
    basis: finding.citations.some((citation) => evidence.find(({ evidenceId }) => evidenceId === citation.evidenceId)?.changedText) ? "change" : finding.citations.some((citation) => evidence.find(({ evidenceId }) => evidenceId === citation.evidenceId)?.sourceOutcome === "baseline") ? "baseline" : "context",
    citations: finding.citations.map((citation) => {
      const source = evidence.find(({ evidenceId }) => evidenceId === citation.evidenceId);
      if (!source || source.projectId !== finding.projectId) throw new Error("Unknown or misattributed report evidence");
      if (!source.currentText.includes(citation.quote) && !source.changedText.includes(citation.quote)) {
        throw new Error("Citation quote must exactly match current saved evidence");
      }
      return {
        evidenceId: source.evidenceId, url: source.url, title: source.title, quote: citation.quote,
        retrievedAt: source.retrievedAt, publishedAt: source.publishedAt,
      };
    }),
  }));
  return publishedReportSchema.parse({
    operationId: record.operationId, generatedAt: new Date().toISOString(), collectedAt: record.completedAt,
    outcome: record.outcome, author, language: "en",
    projects: record.configuration.projects.map(({ id, name, focus }) => ({ id, name, focus })),
    coverage: { total: record.sources.length, successful: record.sources.filter(({ outcome }) => outcome !== "failed").length },
    findings, questions: draft.questions,
    errors: record.sources.filter(({ outcome }) => outcome === "failed").map((source) => ({ projectId: source.projectId, sourceId: source.sourceId, message: source.error ?? "Source unavailable" })),
    sources: evidence.map(({ evidenceId, url, title, publishedAt, retrievedAt }) => ({ evidenceId, url, title, publishedAt, retrievedAt })),
  });
}

export function saveReport(state: RadarState, input: unknown, author: "model" | "system" = "model"): RadarState {
  const draft = reportDraftSchema.parse(input);
  if ((state.reports ?? []).some(({ operationId, language }) => operationId === draft.operationId && language === "en")) return state;
  const record = state.history.find(({ operationId }) => operationId === draft.operationId);
  if (!record) throw new Error("Saved collection not found; collect sources before publishing");
  const report = buildReport(record, draft, author);
  const reports = [report, ...(state.reports ?? []).filter(({ operationId }) => operationId !== draft.operationId)].slice(0, 10);
  const next = { ...state, reports };
  if (Buffer.byteLength(JSON.stringify(next), "utf8") > 1_048_576) throw new Error("Monitoring state exceeds 1 MiB; report was not published");
  return next;
}

const escapeMarkdown = (value: string) => value.replace(/([\\`*_[\]<>#])/g, "\\$1");
export function reportMarkdown(report: PublishedReport): string {
  const lines = ["# Cryptography Radar", "", `Date: ${report.collectedAt}`, `Status: ${report.outcome}`, `Sources checked: ${report.coverage.successful}/${report.coverage.total}`, ""];
  if (report.outcome === "baseline") lines.push("Initial baseline: this does not imply newly published news.", "");
  for (const project of report.projects) {
    lines.push(`## ${escapeMarkdown(project.name)}`, "");
    const findings = report.findings.filter(({ projectId }) => projectId === project.id);
    if (!findings.length) lines.push("No findings selected from the sources checked.", "");
    for (const finding of findings) {
      lines.push(`### ${escapeMarkdown(finding.title)}`, "", escapeMarkdown(finding.observation), "", `Implication: ${escapeMarkdown(finding.implication)}`, `Attribution: ${finding.attribution}`, "");
      for (const citation of finding.citations) lines.push(`- [${escapeMarkdown(citation.title)}](${citation.url.replace(/\(/g, "%28").replace(/\)/g, "%29")})`, `  > ${escapeMarkdown(citation.quote).replace(/\n/g, "\n  > ")}`);
      lines.push("");
    }
  }
  if (report.questions.length) lines.push("## Open questions", "", ...report.questions.map((question) => `- ${escapeMarkdown(question)}`), "");
  if (report.errors.length) lines.push("## Incomplete coverage", "", ...report.errors.map((error) => `- ${escapeMarkdown(`${error.projectId}/${error.sourceId}: ${error.message}`)}`), "");
  lines.push("AI-assisted analysis. Citations verify provenance; they do not independently prove that the interpretation is correct.", "");
  return lines.join("\n");
}
