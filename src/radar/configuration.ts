import { createHash } from "node:crypto";
import type { RadarConfiguration, SourceDefinition } from "./projects.ts";

const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const strategies = new Set(["article", "article-index", "release-index"]);
const kinds = new Set(["documentation", "blog", "releases"]);

function requireValue(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Static URL policy only. A future fetcher must also check DNS and every redirect. */
export function isAllowedSourceUrl(source: SourceDefinition, value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (
    url.protocol !== "https:" || url.username || url.password ||
    url.port || url.hash || /%2f|%5c/i.test(url.pathname)
  ) return false;

  return source.allowedLocations.some(({ host, pathPrefix }) =>
    url.hostname === host && (
      pathPrefix === "/" || url.pathname === pathPrefix ||
      url.pathname.startsWith(`${pathPrefix.replace(/\/$/, "")}/`)
    ),
  );
}

/** Validate trusted, code-authored configuration before any run starts. */
export function validateConfiguration(config: RadarConfiguration): void {
  for (const [name, value] of Object.entries(config.limits)) {
    requireValue(Number.isSafeInteger(value) && value > 0, `limits.${name} must be a positive integer`);
  }
  requireValue(config.limits.concurrency <= config.limits.maxRequests, "Concurrency exceeds request budget");
  requireValue(config.limits.requestTimeoutMs <= config.limits.deadlineMs, "Request timeout exceeds run deadline");
  const projectIds = new Set<string>();
  let enabledProjects = 0;
  let enabledSources = 0;

  for (const project of config.projects) {
    requireValue(idPattern.test(project.id), `Invalid project ID: ${project.id}`);
    requireValue(!projectIds.has(project.id), `Duplicate project ID: ${project.id}`);
    projectIds.add(project.id);
    requireValue(typeof project.enabled === "boolean", `${project.id}: enabled must be boolean`);
    requireValue(Boolean(project.name.trim()) && Boolean(project.focus.trim()), `${project.id}: name and focus are required`);
    requireValue(project.tags.every((tag) => Boolean(tag.trim())), `${project.id}: empty technology tag`);
    const sourceIds = new Set<string>();
    let projectSources = 0;

    for (const source of project.sources) {
      const label = `${project.id}/${source.id}`;
      requireValue(idPattern.test(source.id), `Invalid source ID: ${label}`);
      requireValue(!sourceIds.has(source.id), `Duplicate source ID: ${label}`);
      sourceIds.add(source.id);
      requireValue(typeof source.enabled === "boolean", `${label}: enabled must be boolean`);
      requireValue(kinds.has(source.kind), `${label}: unsupported source kind`);
      requireValue(strategies.has(source.extraction), `${label}: unsupported extraction strategy`);
      requireValue(Number.isSafeInteger(source.extractionVersion) && source.extractionVersion > 0, `${label}: invalid extraction version`);
      requireValue(Number.isSafeInteger(source.discoveryLimit) && source.discoveryLimit >= 0, `${label}: invalid discovery limit`);
      requireValue(source.extraction !== "article-index" || source.discoveryLimit > 0, `${label}: blog discovery requires a positive limit`);
      requireValue(source.allowedLocations.length > 0, `${label}: an allowlist is required`);
      for (const { host, pathPrefix } of source.allowedLocations) {
        requireValue(
          /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) &&
          !host.endsWith(".localhost") && !host.endsWith(".local") && !host.endsWith(".internal"),
          `${label}: use an exact public DNS hostname`,
        );
        requireValue(
          pathPrefix.startsWith("/") && !/[?#%\\]/.test(pathPrefix) &&
          !pathPrefix.split("/").some((part) => part === "." || part === ".."),
          `${label}: invalid allowed path prefix`,
        );
      }
      requireValue(isAllowedSourceUrl(source, source.url), `${label}: source URL is outside its HTTPS allowlist`);
      if (source.articlePathPrefix !== undefined) {
        requireValue(source.articlePathPrefix.startsWith("/") && !/[?#%\\]/.test(source.articlePathPrefix), `${label}: invalid article path prefix`);
        requireValue(isAllowedSourceUrl(source, new URL(`${source.articlePathPrefix}/example`, source.url).href), `${label}: article prefix is outside the allowlist`);
      }
      if (source.enabled) projectSources++;
    }
    if (project.enabled) {
      enabledProjects++;
      requireValue(projectSources > 0, `${project.id}: enable at least one source`);
      enabledSources += projectSources;
    }
  }
  requireValue(enabledProjects > 0, "Enable at least one project");
  requireValue(enabledSources <= config.limits.maxRequests, `Enabled sources (${enabledSources}) exceed request budget (${config.limits.maxRequests})`);
}

/** Identity for one source baseline. Display-name changes do not reset it. */
export function sourceIdentity(projectId: string, source: SourceDefinition): string {
  return sha256({
    projectId,
    sourceId: source.id,
    url: source.url,
    kind: source.kind,
    extraction: source.extraction,
    extractionVersion: source.extractionVersion,
    articlePathPrefix: source.articlePathPrefix ?? null,
  });
}

/** Detached JSON-safe metadata to save with a future research batch/report. */
export function createConfigurationSnapshot(config: RadarConfiguration) {
  validateConfiguration(config);
  const projects = config.projects.filter((project) => project.enabled).map((project) => ({
    ...structuredClone(project),
    sources: project.sources.filter((source) => source.enabled).map((source) => ({
      ...structuredClone(source),
      identity: sourceIdentity(project.id, source),
    })).sort((left, right) => left.id.localeCompare(right.id)),
  })).sort((left, right) => left.id.localeCompare(right.id));
  const payload = { projects, limits: { ...config.limits } };
  return { ...payload, hash: sha256(payload) };
}

export type ConfigurationSnapshot = ReturnType<typeof createConfigurationSnapshot>;

export function assertKnownProject(snapshot: ConfigurationSnapshot, projectId: unknown): asserts projectId is string {
  requireValue(typeof projectId === "string" && snapshot.projects.some((project) => project.id === projectId), "Unknown project ID in batch");
}
