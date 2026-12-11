import { createHash } from "node:crypto";
import { load } from "cheerio";
import { z } from "zod";
import { isAllowedSourceUrl } from "./configuration.ts";
import type { SourceItem } from "./collection-types.ts";
import type { HttpResult } from "./http.ts";
import type { SourceDefinition } from "./projects.ts";

export const normalizeText = (text: string) => text.replace(/\r\n?/g, "\n").split(/(```[\s\S]*?```)/g).map((part) =>
  part.startsWith("```") ? part : part.replace(/[\t \u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n"),
).join("").trim();
export const textHash = (text: string) => createHash("sha256").update(normalizeText(text)).digest("hex");

function item(url: string, title: string, text: string, publishedAt: string | null, minimumLength = 40): SourceItem {
  const normalized = normalizeText(text);
  if (normalized.length < minimumLength) throw new Error("Source main content is empty or too short");
  if (normalized.length > 32_000) throw new Error("Source extracted content exceeds 32000 characters");
  return { url, title: normalizeText(title), text: normalized, hash: textHash(normalized), publishedAt };
}

export function extractArticle(response: HttpResult): SourceItem {
  const type = response.headers["content-type"] ?? "";
  if (/text\/(markdown|plain)/i.test(type)) {
    const title = response.body.match(/^#\s+(.+)$/m)?.[1] ?? "Technical documentation";
    // Ignore GitBook's appended agent-interface boilerplate; it is not protocol content.
    const content = response.body.split(/^# Agent Instructions\s*$/m)[0] ?? response.body;
    return item(response.url, title, content, null);
  }
  if (!/text\/html/i.test(type)) throw new Error("Unsupported article content type");
  const $ = load(response.body);
  const title = $("h1").first().text() || $("title").text();
  const publishedAt = $("meta[property='article:published_time']").attr("content") ?? $("time[datetime]").first().attr("datetime") ?? null;
  $("script, style, nav, header, footer, aside, form, [role=navigation], .table-of-contents, .theme-doc-toc-mobile").remove();
  const main = $("article, main, [role=main], .blog-post-content, .blog-content, .w-richtext").first();
  if (!main.length) throw new Error("Source has no supported main-content container");
  main.find("pre").each((_index, element) => {
    $(element).replaceWith($("<div>").text(`\n\`\`\`\n${$(element).text()}\n\`\`\`\n`));
  });
  main.find("p, h1, h2, h3, h4, li, pre, blockquote, tr").append("\n");
  return item(response.url, title, main.text(), publishedAt);
}

export function discoverArticles(response: HttpResult, source: SourceDefinition): string[] {
  if (!/text\/html/i.test(response.headers["content-type"] ?? "")) throw new Error("Unsupported blog index content type");
  const $ = load(response.body);
  $("nav, header, footer, aside, script, style").remove();
  const urls: string[] = [];
  $("a[href]").each((_index, element) => {
    const href = $(element).attr("href");
    if (!href) return;
    let url: URL;
    try { url = new URL(href, response.url); } catch { return; }
    url.hash = "";
    url.search = "";
    const indexPath = new URL(response.url).pathname.replace(/\/$/, "");
    const articlePrefix = source.articlePathPrefix ?? indexPath;
    if (!url.pathname.startsWith(`${articlePrefix}/`) || url.pathname.replace(/\/$/, "") === indexPath || !isAllowedSourceUrl(source, url.href)) return;
    // Blogs publish article paths beneath the configured /blog prefix; exclude taxonomies/pagination.
    const suffix = url.pathname.slice(articlePrefix.length).replace(/^\//, "").replace(/\/$/, "");
    if (!suffix || suffix.includes("/") || /^(page|category|tag|research|engineering|vision|community|noir|aztec-network)$/i.test(suffix)) return;
    if (!urls.includes(url.href)) urls.push(url.href);
  });
  if (!urls.length) throw new Error("Source blog index contains no allowed article links");
  return urls.slice(0, source.discoveryLimit);
}

const releaseSchema = z.object({
  html_url: z.url(), tag_name: z.string().trim().min(1), name: z.string().nullable(), body: z.string().nullable(),
  published_at: z.string().nullable(), draft: z.boolean(), prerelease: z.boolean(),
});

export function extractReleases(response: HttpResult, source: SourceDefinition): SourceItem[] {
  if (!/application\/json/i.test(response.headers["content-type"] ?? "")) throw new Error("Unsupported release content type");
  const releases = z.array(releaseSchema).max(10).parse(JSON.parse(response.body));
  return releases.filter((release) => !release.draft).slice(0, 3).map((release) => {
    if (!isAllowedSourceUrl(source, release.html_url)) throw new Error("Release citation is outside repository allowlist");
    const title = release.name || release.tag_name;
    // Structured release metadata establishes validity; publisher notes may be short or absent.
    return item(release.html_url, title, `${release.tag_name}\nPrerelease: ${release.prerelease}\n${release.body ?? "No release notes supplied by publisher."}`, release.published_at, 1);
  });
}
