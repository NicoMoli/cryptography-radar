import { lookup } from "node:dns/promises";
import { request } from "node:https";
import ipaddr from "ipaddr.js";
import { isAllowedSourceUrl } from "./configuration.ts";
import type { RadarConfiguration, SourceDefinition } from "./projects.ts";

export type HttpResult = { url: string; status: number; headers: Record<string, string>; body: string };
export type ReadResponse = (url: string, headers: Record<string, string>, signal: AbortSignal, maxBytes: number) => Promise<HttpResult>;

export function isPublicAddress(address: string): boolean {
  try { return ipaddr.process(address).range() === "unicast"; } catch { return false; }
}

/** Resolve and pin a public address in the connection lookup: no validation/use DNS gap. */
export const readResponse: ReadResponse = (url, headers, signal, maxBytes) => new Promise((resolve, reject) => {
  const req = request(url, {
    headers: { "user-agent": "CryptographyRadar/0.1 (official-source research)", "accept-encoding": "identity", ...headers },
    signal,
    lookup(hostname, options, callback) {
      lookup(hostname, { all: true }).then((addresses) => {
        const first = addresses[0];
        if (!first || addresses.some(({ address }) => !isPublicAddress(address))) {
          callback(new Error("Source resolved to a non-public address"), "", 4);
        } else {
          if (options.all) callback(null, addresses);
          else callback(null, first.address, first.family);
        }
      }, () => callback(new Error("Source DNS lookup failed"), "", 4));
    },
  }, (response) => {
    const status = response.statusCode ?? 0;
    const responseHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(response.headers)) {
      if (typeof value === "string") responseHeaders[key] = value;
    }
    if (status !== 200) {
      resolve({ url, status, headers: responseHeaders, body: "" });
      response.destroy();
      return;
    }
    if (responseHeaders["content-encoding"] && responseHeaders["content-encoding"] !== "identity") {
      response.destroy(); reject(new Error("Unsupported source content encoding")); return;
    }
    const parts: Buffer[] = [];
    let bytes = 0;
    response.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxBytes) response.destroy(new Error("Source response exceeds byte limit"));
      else parts.push(chunk);
    });
    response.on("end", () => resolve({ url, status, headers: responseHeaders, body: Buffer.concat(parts).toString("utf8") }));
    response.on("error", reject);
  });
  req.on("error", reject);
  req.end();
});

export function createReader(
  limits: RadarConfiguration["limits"], signal: AbortSignal = new AbortController().signal,
  transport: ReadResponse = readResponse,
) {
  let requests = 0;
  const deadline = AbortSignal.timeout(limits.deadlineMs);
  return {
    get requests() { return requests; },
    async read(source: SourceDefinition, url: string, headers: Record<string, string> = {}): Promise<HttpResult> {
      let current = url;
      let transientRetry = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        if (!isAllowedSourceUrl(source, current)) throw new Error("Source URL or redirect is outside the allowlist");
        if (requests >= limits.maxRequests) throw new Error("HTTP request budget exhausted");
        requests++;
        const response = await transport(current, headers, AbortSignal.any([signal, deadline, AbortSignal.timeout(limits.requestTimeoutMs)]), limits.maxResponseBytes);
        if (Buffer.byteLength(response.body, "utf8") > limits.maxResponseBytes) throw new Error("Source response exceeds byte limit");
        if (response.status >= 300 && response.status < 400 && response.status !== 304) {
          const location = response.headers.location;
          if (!location) throw new Error("Source redirect has no location");
          current = new URL(location, current).href;
          continue;
        }
        if ([429, 502, 503, 504].includes(response.status) && !transientRetry) {
          // Retry once only when the publisher requests no delay. Longer waits are deferred.
          const retryAfter = response.headers["retry-after"];
          if (retryAfter && retryAfter !== "0") throw new Error(`Source HTTP ${response.status}; retry deferred`);
          transientRetry = true;
          continue;
        }
        return response;
      }
      throw new Error("Source redirect/retry limit exceeded");
    },
  };
}
export type SourceReader = ReturnType<typeof createReader>;
