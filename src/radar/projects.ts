export type SourceKind = "documentation" | "blog" | "releases";
export type ExtractionStrategy = "article" | "article-index" | "release-index";

export type SourceDefinition = {
  id: string;
  enabled: boolean;
  url: string;
  allowedLocations: { host: string; pathPrefix: string }[];
  kind: SourceKind;
  extraction: ExtractionStrategy;
  extractionVersion: number;
  discoveryLimit: number;
  articlePathPrefix?: string;
};

export type ProjectDefinition = {
  id: string;
  name: string;
  enabled: boolean;
  focus: string;
  tags: string[];
  sources: SourceDefinition[];
};

export type RadarConfiguration = {
  projects: ProjectDefinition[];
  limits: {
    maxRequests: number;
    concurrency: number;
    requestTimeoutMs: number;
    maxResponseBytes: number;
    deadlineMs: number;
    maxFindings: number;
  };
};

// Seed definitions from the specification. Live extraction still needs verification.
// Keep this module independent of Eve so tools, schedules and the UI can share it.
export const radarConfiguration: RadarConfiguration = {
  limits: {
    maxRequests: 12,
    concurrency: 2,
    requestTimeoutMs: 15_000,
    maxResponseBytes: 1_048_576,
    deadlineMs: 300_000,
    maxFindings: 6,
  },
  projects: [
    {
      id: "aztec",
      name: "Aztec",
      enabled: true,
      focus: "Private execution and zero-knowledge proofs",
      tags: ["privacy", "zk"],
      sources: [
        {
          id: "pxe-documentation",
          enabled: true,
          url: "https://docs.aztec.network/developers/docs/foundational-topics/pxe",
          allowedLocations: [
            { host: "docs.aztec.network", pathPrefix: "/developers/docs/foundational-topics/pxe" },
          ],
          kind: "documentation",
          extraction: "article",
          extractionVersion: 1,
          discoveryLimit: 0,
        },
        {
          id: "blog",
          enabled: true,
          url: "https://aztec.network/blog",
          allowedLocations: [{ host: "aztec.network", pathPrefix: "/blog" }],
          kind: "blog",
          extraction: "article-index",
          extractionVersion: 1,
          discoveryLimit: 2,
          articlePathPrefix: "/blog",
        },
        {
          id: "releases",
          enabled: true,
          url: "https://api.github.com/repos/AztecProtocol/aztec-packages/releases?per_page=3",
          allowedLocations: [
            { host: "github.com", pathPrefix: "/AztecProtocol/aztec-packages/releases" },
            { host: "api.github.com", pathPrefix: "/repos/AztecProtocol/aztec-packages/releases" },
          ],
          kind: "releases",
          extraction: "release-index",
          extractionVersion: 1,
          discoveryLimit: 0,
        },
      ],
    },
    {
      id: "zama",
      name: "Zama",
      enabled: true,
      focus: "Confidential computation with fully homomorphic encryption",
      tags: ["privacy", "fhe"],
      sources: [
        {
          id: "documentation",
          enabled: true,
          url: "https://docs.zama.org/protocol/protocol/overview.md",
          allowedLocations: [{ host: "docs.zama.org", pathPrefix: "/protocol/protocol/overview.md" }],
          kind: "documentation",
          extraction: "article",
          extractionVersion: 1,
          discoveryLimit: 0,
        },
        {
          id: "blog",
          enabled: true,
          url: "https://www.zama.org/blog",
          allowedLocations: [
            { host: "www.zama.org", pathPrefix: "/blog" },
            { host: "www.zama.org", pathPrefix: "/post" },
          ],
          kind: "blog",
          extraction: "article-index",
          extractionVersion: 1,
          discoveryLimit: 2,
          articlePathPrefix: "/post",
        },
        {
          id: "releases",
          enabled: true,
          url: "https://api.github.com/repos/zama-ai/tfhe-rs/releases?per_page=3",
          allowedLocations: [
            { host: "github.com", pathPrefix: "/zama-ai/tfhe-rs/releases" },
            { host: "api.github.com", pathPrefix: "/repos/zama-ai/tfhe-rs/releases" },
          ],
          kind: "releases",
          extraction: "release-index",
          extractionVersion: 1,
          discoveryLimit: 0,
        },
      ],
    },
  ],
};
