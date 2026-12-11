# Collection and native workflow persistence

Decision: Nico requested no application database. Eve 1.10.0 already checkpoints typed per-session state through its Workflow World.

## Storage contract

`radarState` holds one JSON-safe value: revision, pending operation, successful observations and ten recent collection audits.
The final pure transition validates source coverage and identities before it replaces the state.
It commits successful observations and the audit together. A failure throws before replacement.
Stale revisions fail. Duplicate completed operation IDs return the existing audit within the retained history.
Repeated tool calls in the same turn return that turn's result.

The intermediate pending operation is subject to Eve's step checkpoint boundary.
A process interruption before the tool finishes can replay its HTTP reads. No irreversible external side effect occurs during collection.
Completed state survives supported server restarts in the same session.
Independent sessions do not share this value. End/replacement/reset requires a fresh baseline.

The protected custom channel routes manual requests to one fixed conversation and queues turns.
It has a receive hook for future schedules with target `{ monitor: "default" }`.
There is no active schedule yet. Content-form schedules must not be used for shared monitoring state.

## Sources

| Project | Target | Evidence |
| --- | --- | --- |
| Aztec | PXE technical page | [Official documentation](https://docs.aztec.network/developers/docs/foundational-topics/pxe) |
| Aztec | Blog index and article permalinks | [Official blog](https://aztec.network/blog) |
| Aztec | Public releases | [Official repository](https://github.com/AztecProtocol/aztec-packages/releases) |
| Zama | FHE on blockchain overview, Markdown | [Official documentation](https://docs.zama.org/protocol/protocol/overview.md) |
| Zama | Blog index and `/post/` permalinks | [Official blog](https://www.zama.org/blog) |
| Zama | TFHE-rs public releases | [Official repository](https://github.com/zama-ai/tfhe-rs/releases) |

GitHub release requests use its documented unauthenticated public REST endpoint, with `per_page=3`.
Release tag, notes, prerelease flag and available publication date remain in the evidence.
See [GitHub's release API](https://docs.github.com/en/rest/releases/releases#list-releases).
An empty release list is valid and does not imply deletion of previously seen releases.

Article discovery follows index order. Featured or marketing posts can appear before newer technical posts.
The current collector records evidence without assigning technical relevance or claiming exhaustive chronological coverage.
The report phase must assess relevance and attribution. Do not describe all detected changes as substantive findings.

## Bounds and failure behavior

The default run permits twelve requests, two concurrent reads, fifteen seconds per request, 1 MiB per response and five minutes total.
Initial endpoints precede article discovery. Redirects and any retries count toward the same request limit.
One immediate transient-status retry is allowed. Nonzero `Retry-After` values defer the source instead of sleeping through the run.
Every redirect must match the configured source policy. DNS lookup checks all returned addresses and pins approved addresses to the actual connection.
Private, loopback, link-local, mapped-private and reserved IP ranges fail validation.
TLS hostname verification remains enabled. The collector executes no source code and sends no provider credentials to sources.

Oversized responses/text, missing main content, invalid release data and unsupported content types fail explicitly.
Failures preserve that source's previous observation. Partial coverage cannot imply no changes across unchecked sources.
Conditional 304 needs a matching baseline; otherwise the collector fetches once without conditional headers.
Blog indexes are fetched unconditionally so article-body edits remain detectable.
Seen URL hashes survive pagination/featured-list changes, up to a limit of 500 per source.

Only current full observations drive comparisons. Audits retain title/URL/date/hash metadata and bounded excerpts.
The change window starts near the first differing character, rather than always showing an unchanged opening paragraph.
Code fences preserve significant whitespace. Source dates remain null when the publisher provides no recognized date field.

## Verification on 2026-12-10

- 31 unit/fixture tests pass, including short/empty release notes, trailing-slash article permalinks, third-project configuration, conditional requests, unchanged/changed/failed sources, idempotence, rollback and limits.
- TypeScript strict checks pass.
- A live collection processed all six configured entries with ten HTTP reads.
- A separate Eve test agent with `mockModel` saved source observations, stopped, restarted and recovered the same session's revision/history.
- Discovery reports the three authored tools and both protected Radar routes with zero diagnostics.
- The production build completes. As before, no default local sandbox provider is available without Docker; collector tools do not use a sandbox.
- Vercel deployment recovery, real provider-model turns and the daily schedule remain unverified.

`npm audit` reports four moderate entries through Cheerio's selector dependencies (`css-what` and dependents).
The advisories concern attacker-supplied selectors or selector ASTs. This collector uses fixed application-owned selectors and exposes no selector input.
Do not use `npm audit fix --force` to downgrade Cheerio to an incompatible legacy major. Recheck patched dependency releases before deployment.

## Official Eve references

- [State](https://eve.dev/docs/concepts/state): `defineState`, checkpoint boundaries and per-session scope.
- [Custom channels](https://eve.dev/docs/channels/custom): stable addresses, receive hooks and queued messages.
- [Schedules](https://eve.dev/docs/schedules): handler schedules continue a channel conversation.
- [Workflow worlds](https://eve.dev/docs/guides/deployment/workflow-worlds): local durable storage and Vercel hosting behavior.

The installed documentation under `node_modules/eve/docs/` governs this implementation.

## Current report checkpoint — 2026-12-11

The collection verification above predates report implementation. The current agent exposes five tools, including report publication and recovery.
Reports are saved in the same state slot and served through a disposable projection of Eve session events.
The current suite has 42 passing tests. The restart fixture also publishes a cited English report, downloads Markdown, checks cookie authentication/CSRF and recovers the publication after restart.
A separate live GPT-5.5 run checked six sources and published five findings, verified in the dark-mode English dashboard.
The daily schedule and hosted Vercel recovery remain pending.
