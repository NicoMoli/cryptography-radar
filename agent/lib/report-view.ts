import { activeTurn, calls, deliveries, delivery, emptySessionView, failure, foldEvents, position, type SessionView } from "eve/events";
import { publishedReportSchema, type PublishedReport } from "../../src/radar/reports.ts";
import type { SessionReader } from "eve/sessions";

// Disposable read projection, not persistence. On restart it folds the durable event stream again.
let cached: { sessionId: string; view: SessionView; reading: Promise<void> | null } | null = null;

export async function reportView(session: SessionReader, requestId: string | null) {
  if (!cached || cached.sessionId !== session.id) cached = { sessionId: session.id, view: emptySessionView(), reading: null };
  const entry = cached;
  if (!entry.reading) {
    entry.reading = (async () => {
      for await (const event of session.stream({ startIndex: position(entry.view), follow: false, signal: AbortSignal.timeout(15_000) })) {
        entry.view = foldEvents(entry.view, [event]);
      }
    })().finally(() => { entry.reading = null; });
  }
  await entry.reading;
  const found = new Map<string, PublishedReport>();
  for (const call of calls(entry.view, { kind: "tool" })) {
    if (call.state !== "completed" || !["publish_report", "read_reports", "collect_sources"].includes(call.name)) continue;
    const output = call.output;
    const candidates = call.name === "read_reports" && Array.isArray(output) ? output : [call.name === "collect_sources" && output && typeof output === "object" && "report" in output ? output.report : output];
    for (const candidate of candidates) {
      const parsed = publishedReportSchema.safeParse(candidate);
      if (parsed.success && parsed.data.language === "en") found.set(parsed.data.operationId, parsed.data);
    }
  }
  const current = activeTurn(entry.view);
  const requested = requestId ? delivery(entry.view, requestId) : undefined;
  const latest = deliveries(entry.view).at(-1);
  const failed = failure(entry.view, requested?.turnId ?? latest?.turnId);
  const publishedForRequest = requested?.turnId !== undefined && calls(entry.view, { kind: "tool", turnId: requested.turnId }).some((call) => {
    if (call.state !== "completed") return false;
    if (call.name === "publish_report") return publishedReportSchema.safeParse(call.output).data?.language === "en";
    return call.name === "collect_sources" && call.output !== null && typeof call.output === "object" && "report" in call.output && publishedReportSchema.safeParse(call.output.report).data?.language === "en";
  });
  return {
    sessionId: session.id,
    busy: current !== undefined,
    reports: [...found.values()].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)).slice(0, 10),
    request: requested ? { deliveryId: requested.deliveryId, settled: requested.outcome !== undefined, outcome: requested.outcome, published: publishedForRequest } : null,
    error: failed ? "This run could not be completed. Check the connection and model access before retrying." : null,
  };
}
