const api = "/eve/v1/radar";
const el = (id) => document.getElementById(id);
const outcomes = { baseline: "Initial baseline", changed: "Changes detected", unchanged: "No changes", partial: "Partial coverage", failed: "Sources unavailable" };
const relevance = { high: "High relevance", medium: "Medium relevance", low: "Low relevance" };
let reports = [], selected = null, busy = false, polling = null, startedAt = 0;
let pending = null;
try { pending = JSON.parse(localStorage.getItem("radar-pending") || "null"); } catch { localStorage.removeItem("radar-pending"); }
function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
const date = (value) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const showError = (message) => { el("error").textContent = message || ""; el("error").hidden = !message; };
async function request(path, options = {}) {
  const response = await fetch(`${api}${path}`, { credentials: "same-origin", cache: "no-store", ...options });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) { el("access").hidden = false; el("dashboard").hidden = true; stopPolling(); }
  if (!response.ok) throw new Error(result.error || "Unable to connect to the radar.");
  return result;
}
function stopPolling() { clearTimeout(polling); polling = null; }
function clearPending() { pending = null; localStorage.removeItem("radar-pending"); }
function renderHistory() {
  const history = el("history"); history.replaceChildren();
  if (!reports.length) history.append(node("p", "No reports published yet.", "muted"));
  for (const report of reports) {
    const button = node("button", outcomes[report.outcome], "history-item");
    button.type = "button"; button.setAttribute("aria-current", String(report.operationId === selected));
    button.append(node("span", date(report.collectedAt)));
    button.addEventListener("click", () => { selected = report.operationId; renderHistory(); renderReport(); });
    history.append(button);
  }
}
function renderReport() {
  const report = reports.find(({ operationId }) => operationId === selected);
  if (!report) return;
  const container = el("report"); container.replaceChildren();
  const header = node("div", undefined, "panel report-header");
  const row = node("div", undefined, "report-title-row");
  const heading = node("div"); heading.append(node("p", "TECHNICAL BRIEFING", "eyebrow"), node("h2", outcomes[report.outcome]), node("div", date(report.collectedAt), "report-metadata"));
  const download = node("a", "Download Markdown ↓", "download"); download.href = `${api}/markdown?operationId=${encodeURIComponent(report.operationId)}`;
  row.append(heading, download); header.append(row);
  const coverage = node("div", undefined, "coverage");
  coverage.append(node("span", `${report.coverage.successful}/${report.coverage.total} sources checked`, "badge"), node("span", `${report.findings.length} selected findings`, "badge"));
  header.append(coverage);
  const notice = report.outcome === "baseline" ? "This initial report describes observed material. It does not imply that the material was recently published." : report.outcome === "failed" ? "Insufficient evidence was retrieved. Valid baselines from earlier runs have been preserved." : report.outcome === "unchanged" ? "No changes were detected in the sources checked. No new content analysis was generated." : "AI-assisted analysis. Review the citations before making a technical decision.";
  header.append(node("p", notice, "notice")); container.append(header);
  for (const project of report.projects) {
    const projectHeading = node("div", undefined, "project-heading"); projectHeading.append(node("h2", project.name), node("p", project.focus)); container.append(projectHeading);
    const findings = report.findings.filter(({ projectId }) => projectId === project.id);
    if (!findings.length) { const empty = node("div", undefined, "panel quiet-panel"); empty.append(node("p", "No findings selected from the sources checked.")); container.append(empty); }
    for (const finding of findings) {
      const card = node("article", undefined, "panel finding");
      const badges = node("div", undefined, "finding-top");
      badges.append(node("span", relevance[finding.relevance], "badge"), node("span", finding.basis === "change" ? "Change detected" : finding.basis === "baseline" ? "Initial baseline" : "Context", "badge"), node("span", finding.attribution === "agent-inference" ? "Model inference" : "Publisher claim", "badge"));
      card.append(badges, node("h3", finding.title), node("p", finding.observation));
      const implication = node("div", undefined, "implication"); implication.append(node("strong", "Why it matters"), node("p", finding.implication)); card.append(implication);
      const citations = node("div", undefined, "citations");
      for (const citation of finding.citations) {
        const citationNode = node("div", undefined, "citation");
        const link = node("a", `${citation.title} ↗`); link.href = citation.url; link.target = "_blank"; link.rel = "noopener noreferrer";
        const details = node("details"); details.append(node("summary", "View evidence"), node("blockquote", citation.quote));
        citationNode.append(link, node("small", `Retrieved: ${date(citation.retrievedAt)}`), details); citations.append(citationNode);
      }
      card.append(citations); container.append(card);
    }
  }
  if (report.questions.length) {
    const questions = node("section", undefined, "panel quiet-panel"); questions.append(node("h2", "Questions to explore"));
    const list = node("ul"); report.questions.forEach((question) => list.append(node("li", question))); questions.append(list); container.append(questions);
  }
  if (report.errors.length) {
    const errors = node("section", undefined, "panel quiet-panel"); errors.append(node("h2", "Incomplete coverage"));
    const list = node("ul"); report.errors.forEach((error) => list.append(node("li", `${error.projectId} · ${error.sourceId}: ${error.message}`))); errors.append(list); container.append(errors);
  }
  const sources = node("details", undefined, "panel quiet-panel"); sources.append(node("summary", `Sources from this run (${report.sources.length})`));
  const list = node("ul"); report.sources.forEach((source) => { const item = node("li"), link = node("a", source.title); link.href = source.url; link.target = "_blank"; link.rel = "noopener noreferrer"; item.append(link); list.append(item); }); sources.append(list); container.append(sources);
}
async function refresh() {
  try {
    const data = await request(`/reports${pending?.deliveryId ? `?deliveryId=${encodeURIComponent(pending.deliveryId)}` : ""}`);
    if (pending?.sessionId && data.sessionId !== pending.sessionId) {
      clearPending(); showError("The monitoring session has changed. The next run will establish a new baseline.");
    }
    const previousLatest = reports[0]?.operationId;
    reports = data.reports;
    if (!selected || !reports.some((report) => report.operationId === selected) || (pending && reports[0]?.operationId !== previousLatest)) selected = reports[0]?.operationId ?? null;
    el("project-list").replaceChildren(...data.projects.map((project) => node("span", project.name, "project-chip")));
    if (pending && data.request?.settled) {
      if (data.request.outcome === "failed" || data.request.outcome === "refused") showError(data.error || "This run could not complete the report.");
      else if (data.request.outcome !== "ignored" && !data.request.published) showError("The run ended without a published report. Its evidence has been saved for a retry.");
      clearPending();
    }
    busy = data.busy || Boolean(pending?.deliveryId);
    el("run-button").disabled = busy;
    el("run-button").textContent = busy ? "Analyzing…" : "Analyze sources ↗";
    el("status").textContent = busy ? "Collecting evidence and preparing the analysis. The latest report remains available." : reports.length ? `Last checked: ${date(reports[0].collectedAt)}` : "Ready for your first analysis.";
    if (data.error) showError(data.error);
    renderHistory(); renderReport();
    if (busy) {
      if (!startedAt) startedAt = Date.now();
      if (Date.now() - startedAt > 10 * 60 * 1000) {
        showError("This run is taking longer than expected. Reload to check its status again."); stopPolling(); return;
      }
      polling = setTimeout(refresh, 2000);
    } else { startedAt = 0; stopPolling(); }
  } catch (error) {
    showError(error.message);
    if (pending && !el("dashboard").hidden) polling = setTimeout(refresh, 5000);
  }
}
el("login-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true;
  try {
    await request("/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: el("access-key").value }) });
    el("access-key").value = ""; el("access").hidden = true; el("dashboard").hidden = false; await refresh();
  } catch (error) { el("login-message").textContent = error.message; } finally { button.disabled = false; }
});
el("run-button").addEventListener("click", async () => {
  showError(null); el("run-button").disabled = true;
  const key = pending?.key ?? crypto.randomUUID();
  pending = { key, deliveryId: null }; localStorage.setItem("radar-pending", JSON.stringify(pending));
  try {
    const result = await request("/analyze", { method: "POST", headers: { "idempotency-key": key } });
    pending = { key, deliveryId: result.deliveryId, sessionId: result.sessionId }; localStorage.setItem("radar-pending", JSON.stringify(pending));
    startedAt = Date.now(); stopPolling(); await refresh();
  } catch (error) {
    // Keep the key after an ambiguous network outcome so a retry cannot create duplicate work.
    showError(`${error.message} Use the same button to retry.`); el("run-button").disabled = false;
  }
});
el("logout-button").addEventListener("click", async () => {
  try { await request("/logout", { method: "POST" }); stopPolling(); el("dashboard").hidden = true; el("access").hidden = false; } catch (error) { showError(error.message); }
});
(async () => {
  try {
    const auth = await request("/auth");
    el("dashboard").hidden = !auth.authenticated; el("access").hidden = auth.authenticated;
    if (auth.authenticated) await refresh();
    else if (!auth.configured) el("login-message").textContent = "The radar needs an access key configured on the server.";
  } catch (error) { el("access").hidden = false; el("login-message").textContent = error.message; }
})();
