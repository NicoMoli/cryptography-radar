# Cryptography Radar

Official-source research for a configurable list of privacy projects. Initial projects: Aztec and Zama.

## Current state

Eve 1.10.0 is installed. The agent has Cryptography Radar instructions and a read-only `read_watchlist` tool.
The repository also contains the specification, a configurable TypeScript watchlist, validation and tests.
Live collection, saved research reports, the database, dashboard and schedule remain pending.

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
Its only authored capability is `read_watchlist`. Ask it: `Show the configured privacy projects and their research limits.`
It must not claim to perform research or save reports yet.

The generated model remains `openai/gpt-6-luna-fast` through AI Gateway.
Configure credentials through Eve's supported login or Vercel OIDC flow, or set `AI_GATEWAY_API_KEY` in the local environment.
Do not commit credentials. The health check, tests and tool-unit check do not make paid model calls.
No real model turn was verified during this setup.

To run the built server on localhost:

```sh
npm start -- --port 3210
curl --fail http://127.0.0.1:3210/eve/v1/health
```

Stop the server with Ctrl+C. The health route confirms server readiness, not model access or research capability.
The default sandbox build reports no local provider when Docker is unavailable.
Current tools do not use the sandbox. Select and verify a provider before adding sandbox-dependent features.
Production browser access remains denied by the generated placeholder authentication policy.

## Configure projects

Edit `src/radar/projects.ts`. This application module is independent of Eve.
The agent validates it during discovery and exposes a detached snapshot through `read_watchlist`.
The future dashboard and research tools must reuse the same module.

Each project defines a stable ID, name, enabled flag, focus, tags and official sources.
Each source defines a stable local ID, HTTPS URL, exact host/path allowlist, kind, extraction strategy and discovery limit.
The extraction strategy names describe future collectors. This setup does not implement those collectors.

To add a project:

1. Verify its first-party documentation, blog or repository.
2. Add its configuration entry with unique IDs and precise URL rules.
3. Add representative extraction fixtures when the collector exists.
4. Check that enabled source counts fit the global request budget.
5. Run the local checks.

Keep stable IDs when display names change. Disable entries without deleting historical reports.
The configuration module provides detached run snapshots and separate source identities for future persistence.
Tests use a synthetic third project. They make no network requests and do not add a real supported project.

Source URLs currently come from the specification. Aztec's large migration page needs a bounded section.
Zama's documentation homepage is a discovery seed, not a final technical target.
The TFHE-rs release source and all extractors need live checks before the first research run.
Static URL validation does not replace DNS checks and redirect validation in the future fetcher.

## Next steps

1. Use Node 26 and configure model access for a real test turn.
2. Verify the source targets and choose the supported frontend integration.
3. Implement the transactional store, collection and cited-report pipeline from the specification.
4. Add the minimal dashboard and daily schedule.

PostgreSQL is the specified default for hosted storage. No database or paid service exists yet.
Copy `.env.example` to `.env` only when actual configuration is available.
GitHub publication and deployment remain pending. No remote repository or commit exists yet.

Read `node_modules/eve/docs/README.md`, its API index and installed changelog before modifying Eve integrations.
The existing-project initializer did not create `AGENTS.md` in this repository. Do not rerun initialization to recover it.

See [the MVP specification](CRYPTOGRAPHY_RADAR_MVP.md) and [setup notes](docs/SETUP.md).
