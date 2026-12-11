# Cryptography Radar

Official-source research for a configurable list of privacy projects. Initial projects: Aztec and Zama.

## Current state

Eve 1.10.0 runs the agent with a configurable Aztec/Zama watchlist.
The collector reads official documentation, blog articles and public GitHub releases.
It saves source observations, hashes, candidate changes and the last ten collection audits in Eve session state.
There is **no application database**. The monitoring workflow owns the state.
Cited technical reports and a minimal English-only, dark-mode dashboard are implemented.
Weekly research is configured for Mondays at 09:00 America/Argentina/Cordoba (UTC-3, 12:00 UTC). Vercel deployment remains pending.

## Local checks

Use Node.js 26 and npm. `.node-version` and `package.json` select Node 26.
Install the locked dependencies with `npm ci` in an environment with npm access.

Run the local checks:

```sh
npm test
npm run radar:config
npm run typecheck
npm run agent:info
npm run build
npm run test:durability
```

Node runs the tests through native TypeScript type removal. `typecheck` runs the separate TypeScript compiler.
`agent:info` verifies Eve discovery. On first use, it can require access to the AI Gateway model catalog.
`build` creates local server output in `.output/`. It does not deploy the project.

## Run the agent locally

Start the development terminal UI:

```sh
npm run dev
```

The script disables bundled development extensions. The agent also disables optional default tools.
Its tools are `read_watchlist`, `collect_sources`, `read_collection`, `publish_report` and `read_reports`.
A TUI conversation can test them, but each new conversation has independent state.
Use the protected Radar channel below for the shared monitor.
Collection audits are evidence records, not validated technical findings.

The current model is `openai/gpt-5.5` through AI Gateway, with medium reasoning.
Configure credentials through Eve's supported login or Vercel OIDC flow, or set `AI_GATEWAY_API_KEY` in the local environment.
Do not commit credentials. The health check, unit tests, durability fixture and source smoke check make no paid model calls.
A live GPT-5.5 turn consulted all six sources and published five findings, verified in the UI and Markdown download.
The durability test separately uses Eve's mock model and verifies publication, cookie authentication, CSRF protection and restart recovery.

To run the built server on localhost:

```sh
npm start -- --port 3210
curl --fail http://127.0.0.1:3210/eve/v1/health
```

Stop the server with Ctrl+C. The health route confirms server readiness, not model access or research capability.
The default sandbox build reports no local provider when Docker is unavailable.
Current tools do not use the sandbox. Select and verify a provider before adding sandbox-dependent features.
The generated Eve channel retains its placeholder production authentication policy.
The custom Radar API has its own operator authentication, described below.

## Reports and dashboard

The agent selects up to six technical findings from saved collection evidence and publishes them through `publish_report`.
Each finding includes an observation, developer implication, attribution and exact evidence quotations.
The publication tool derives citation URLs and dates from the trusted collection and rejects unsupported quotations.
Provenance validation does not prove that an interpretation logically follows from a quotation; review the evidence before acting.
Unchanged or entirely failed collections publish deterministic reports without a further analysis step.
An initial baseline describes observed material and is not presented as newly detected news.
If analysis fails, the next run resumes the unreported saved collection before fetching new sources.

Reports and application copy are English-only. Legacy reports without the English language marker are withheld from the read projection and eligible for regeneration from retained evidence.
The last ten reports are saved alongside observations in the same session-owned state, subject to its 1 MiB limit.
The UI reconstructs a disposable read projection from session events; `read_reports` can restore it from saved reports after conversation-history clearing.

The frontend is plain HTML, CSS and JavaScript under `public/radar/`, with no extra frontend framework.
It provides operator login, enabled projects, manual analysis, progress, history, findings, expandable citations and Markdown downloads.
After building and starting the server, open `http://127.0.0.1:3210/radar/index.html`.
For development, run `npm run dev` in one terminal and `npm run dev:ui` in another, then open `http://127.0.0.1:3210/radar/index.html`.
The development UI server binds to loopback and proxies only Radar endpoints to Eve on port 2000. It checks host/origin and forwards authentication without injecting credentials.
Set `RADAR_UI_PORT` and `RADAR_API_PORT` in the shell to override these ports. This helper is for local development only; the built Eve host serves static files directly.
The single-monitor session and its authentication protect the research workflow; this is not a multi-user product.

## Configure projects

Edit `src/radar/projects.ts`. This application module is independent of Eve.
The agent validates it during discovery and snapshots it at collection start.
The dashboard must reuse the same project metadata.

Each project defines a stable ID, name, enabled flag, focus, tags and official sources.
Each source defines a stable local ID, HTTPS URL, exact host/path allowlist, kind, extraction strategy and discovery limit.
The collector implements article, article-index and release-index strategies. Blog discovery follows publisher index order and reads at most two allowed articles. It does not promise chronological ordering or technical relevance for featured posts.

To add a project:

1. Verify its first-party documentation, blog or repository.
2. Add its configuration entry with unique IDs and precise URL rules.
3. Add representative extraction fixtures.
4. Check that enabled source counts fit the global request budget.
5. Run the local checks.

Keep stable IDs when display names change. Disable entries without deleting historical reports.
The configuration module provides detached run snapshots and separate source identities for future persistence.
Tests use a synthetic third project. They make no network requests and do not add a real supported project.

The initial sources are Aztec PXE documentation, Aztec blog/releases, Zama protocol overview, Zama blog and TFHE-rs releases.
A live smoke check on 2026-12-10 processed all six source entries in ten HTTP reads.
The HTTP reader permits configured HTTPS hosts/paths only, validates every redirect and pins validated public DNS addresses.
It limits requests, time, response bytes and concurrency. No GitHub token is needed for public releases.

## Native workflow state

`agent/lib/radar-state.ts` declares a named `defineState` slot.
`collect_sources` uses a turn-derived operation key and one final state update for the audit and successful observations.
Failed sources retain their last-good baselines. Incomplete runs report partial coverage.
Eve checkpoints state at step boundaries. An interruption inside the collection tool can replay safe reads before its final checkpoint.
This is not a guarantee that an intermediate state update already exists on durable storage.

The Radar channel queues messages at the stable `privacy-watchlist-v1` conversation address.
The handler-form `weekly-research` schedule sends to that channel with target `{ monitor: "default" }`, app identity and queued delivery.
Do not use a content-only schedule: that creates independent sessions with fresh state.
Idle session expiry is disabled. Ending/replacing the monitoring session, an incompatible Eve upgrade or deletion of its workflow data can reset its baselines.
This MVP does not recover application state across unrelated sessions.

For local recovery, use `eve build` and `eve start`, and preserve `.eve/.workflow-data`.
`eve dev` keeps sessions in memory and cannot prove restart durability.
The durability test builds a separate mocked fixture agent under ignored `work/`, restarts its server and verifies saved collection history.
It never deploys the fixture or changes the production model. Stop the fixture before deleting its work directory.
Hosted recovery on Vercel still needs deployment verification.

Retention limits: ten audits, 500 seen item URLs per source, 32000 characters per current item, and 1 MiB total serialized monitoring state.
An exceeded limit produces an explicit failure rather than silently truncating comparisons or forgetting seen URLs.
Historical text and change windows are excerpts of at most 2000 characters. Their hashes identify full normalized content, not the excerpts.
No source snippet or appended agent instruction is executed.

## Weekly research

`agent/schedules/weekly-research.ts` defines `0 9 * * 1` in `America/Argentina/Cordoba`: Mondays at 09:00 UTC-3 (12:00 UTC).
The handler reuses the existing Radar monitor so each run compares against its previous observations.
`eve dev` never fires the cadence. To dispatch a one-off development test, POST to `/eve/v1/dev/schedules/weekly-research` on the Eve server; this makes a real model call.
The built `eve start` process runs the schedule while it is alive; Vercel will manage the cadence after deployment.
Do not run an extra local built server alongside production unless a second independent monitor is intended. Use `npm start -- --no-schedules` for a manual-only local built server.

## Protected monitoring API

Configure `RADAR_OPERATOR_TOKEN` with a server-side random value of at least 24 characters.
Copy `.env.example` to a local `.env` and supply actual values. Never expose the token in a browser bundle or public repository.
The dashboard uses these endpoints. Missing/invalid credentials receive HTTP 401.
Browser login exchanges the operator key for an eight-hour signed HttpOnly cookie; mutating cookie-authenticated requests require a matching origin.
The key is not stored in browser local storage. Bearer authentication remains available for scripts.
The custom endpoints are application code, not invented built-in Eve APIs.

With the same token exported in your terminal, start a manual collection:

```sh
curl -X POST http://127.0.0.1:3210/eve/v1/radar/collect \
  -H "Authorization: Bearer $RADAR_OPERATOR_TOKEN" \
  -H "Idempotency-Key: manual-001"
```

A successful request returns HTTP 202 and an Eve delivery receipt. It starts a real model turn and needs model credentials.
Retry an ambiguous request with the same key. Use a new key for a new collection.
Eve remembers a bounded set of delivery keys in the session, not an unlimited global deduplication ledger.
`GET /eve/v1/radar/session` with the same authorization returns the current monitoring session ID without a model call.
Reading its stream uses Eve's session access controls. The generated production browser placeholder policy remains closed.

## Verification commands

- `npm run typecheck` and `npm test`: local compiler and fixture checks.
- `npm run radar:config`: validates the current watchlist.
- `npm run radar:smoke`: reads live official sources without state changes or model calls. A source failure exits nonzero.
- `npm run test:durability`: starts local fixture servers and checks real Eve recovery plus protected route behavior. It needs permission to listen on localhost.
- `npm run agent:info` and `npm run build`: discovery and build.

## Next steps

1. Review and merge the runtime configuration PR.
2. Deploy to Vercel.
3. Verify scheduled execution and hosted recovery with a real model.

Changes after the initial commit remain local until explicitly committed and pushed.
The product specification is a local, untracked file at Nico's request.

Read `node_modules/eve/docs/README.md`, its API index and installed changelog before modifying Eve integrations.
The existing-project initializer did not create `AGENTS.md` in this repository. Do not rerun initialization to recover it.

See [collection design and verification](docs/COLLECTION.md) and [initial setup notes](docs/SETUP.md).

## Vercel project preparation

The local checkout is linked through `eve link` to `cryptography-radar` in the `nicomolis-projects` team. The ignored `.vercel/project.json` contains the local link; no deployment has been made.
The operator token is configured as a protected Secret in the Vercel Production and Preview environments. Its value is never committed. The current Gateway model uses project OIDC on Vercel; local `/login` credentials are not deployment credentials.
The project uses Node 26, `npm ci` and `npm run build`. All 44 tests, TypeScript and the Vercel production build passed with Node 26.15.0. The generated Build Output includes the Radar API, static UI and `eve.weekly-research` schedule at Monday 09:00 UTC-3.
`.vercelignore` explicitly excludes environment files, the local specification and generated workflow/build data from source uploads. Git ignore rules alone do not control Vercel CLI uploads.
The Git repository is not yet connected for automatic deployments. No deployment has been made; hosted schedule/recovery checks remain pending.
