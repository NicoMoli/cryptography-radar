# Initial setup — 2026-12-10

## Inspection

- Repository: `/Users/nicolas/src/cryptography-radar`.
- Git branch: `main`, no initial commit or remote.
- Initial content: `.git/` and `CRYPTOGRAPHY_RADAR_MVP.md`.
- No applicable parent `AGENTS.md` files were present.
- Node.js: 25.8.1. npm: 11.11.0.
- No Eve installation, generated instructions, database, frontend or model integration was present.

## Initial decisions

Use npm and native Node tests for the independent configuration module.
Keep the domain code in `src/radar/` until Eve supplies its scaffold.
Do not create `agent/`, a server, model configuration or a replacement Eve runtime by hand.
Do not install a different framework to bypass the Eve setup requirement.

The watchlist starts with Aztec and Zama. It has six source definitions and a twelve-request budget.
Validation checks project/source IDs, source policies, enabled entries and limits.
Detached snapshots preserve metadata for future reports. Source identities exclude display names.
These functions do not save data or prove end-to-end research behavior.

The future hosted store remains PostgreSQL unless the official scaffold supplies a suitable existing integration.
No provider is selected or provisioned. Source extraction and live source verification remain pending.

## Initial installation blocker (resolved)

The Eve initializer could not reach npm: `getaddrinfo ENOTFOUND registry.npmjs.org`.
Automatic approval rejected a request to run the download outside the current restrictions.
Nico then installed Eve manually. The package is now available locally.

The existing-project initializer supplied `agent/agent.ts`, `agent/instructions.md`, `agent/channels/eve.ts` and dependencies.
It did not create `AGENTS.md`, `tsconfig.json` or application scripts in this repository.
The configuration pass added strict TypeScript settings and the missing npm scripts without rerunning the initializer.

## Eve configuration and verification

- Eve: 1.10.0, pinned exactly. Installed docs and changelog were read.
- TypeScript: 7.0.2. Node types: 26.6.12.
- Target Node: 26.x, preserved from the generated package, with `.node-version` added.
- Verification runtime: Node 25.8.1. Node 26 verification remains pending.
- Generated model preserved: `openai/gpt-6-luna-fast`, reasoning `high`.
- Optional default tools disabled. Development script disables bundled development extensions.
- `read_watchlist` uses installed `defineTool` and Zod APIs. It returns configuration and explicit capability flags.
- Generated localDev/Vercel OIDC/placeholder channel authentication remains unchanged.

Results on 2026-12-10:

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 15 tests pass |
| `npm run radar:config` | Two enabled projects, six sources, twelve-request budget |
| `npm run agent:info` | Ready, zero errors/warnings, only `read_watchlist`, no schedules |
| `npm run build` | Pass, `.output/` generated |
| Built-server health on localhost:3210 | HTTP success, `ok: true`, `status: ready` |

The discovery command needed network access to AI Gateway model metadata.
The build reported no default local sandbox provider because Docker was unavailable.
The current authored tool does not request a sandbox. Sandbox-dependent operation is not verified.
The local server was stopped after the health check. No paid model turn, live research or deployment occurred.

The installed Next.js integration supports an app beside the agent and server-side calls through `eve/client`.
Choose the smallest frontend layout at the frontend phase. No frontend packages were added during this setup.

## Progress

- Complete: standalone repository and specification copy, ignore rules, package metadata and local configuration checks.
- Complete: initial typed watchlist, validation, snapshots and synthetic third-project configuration tests.
- Complete: Eve installation review, compiler checks, read-only watchlist tool, discovery, local build and server health.
- Pending: Node 26/model-turn verification, final source targets and extraction fixtures.
- Pending: persistence, research tools, frontend, schedule, GitHub upload and deployment.

The original specification remains the full product contract.
This setup only implements the configuration portion of Phase 0a.
AC14 and AC15 still require collector, persistence, report and frontend integration tests.
