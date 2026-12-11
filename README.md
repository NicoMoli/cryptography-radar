# Cryptography Radar

A configurable research radar for privacy technology. It collects official documentation, blog articles and public releases, detects content changes, and produces technical reports with verifiable citations.

The application uses TypeScript and Eve. Reports and interface text are in English, and the dashboard uses dark mode.

YouTube video demo:
https://youtu.be/0QdVHggQHfM

## Features

- Configure the project watchlist and official source policies in one place.
- Compare collected content against saved observations.
- Select technical findings with an LLM and explain their developer implications.
- Validate exact quotations against saved evidence and resolve citation URLs from the collection.
- Browse recent reports, inspect citations and download Markdown.
- Store observations and reports in Eve workflow state without an application database.

An initial collection establishes a baseline; it does not imply that the observed material is newly published. Citation validation establishes provenance, but does not independently prove that an interpretation is correct.

## Requirements

Use Node.js 26 and npm. Install the locked dependencies:

```sh
npm ci
```

Copy `.env.example` to a local `.env` and supply your own configuration. Set `RADAR_OPERATOR_TOKEN` to a cryptographically random value of at least 24 characters. Never commit environment files or credentials.

Configure model access through Eve's supported local login or environment credentials. Local login credentials are not deployment credentials.

## Local development

Start Eve in one terminal:

```sh
npm run dev
```

Start the dashboard in another terminal:

```sh
npm run dev:ui
```

Open `http://127.0.0.1:3210/radar/index.html` and enter your operator token.

The UI development server binds to loopback and forwards only the application's API routes to the local Eve server. Override its ports with `RADAR_UI_PORT` and `RADAR_API_PORT` in your shell.

For a built local server with automatic tasks disabled:

```sh
npm run build
npm start -- --port 3210 --no-schedules
```

The built Eve host serves the dashboard directly. A successful health response confirms server readiness, not model access.

## Configure sources

Edit `src/radar/projects.ts` to configure enabled projects and sources. Each source defines a stable ID, HTTPS URL, exact host/path allowlist, extraction strategy and discovery limit.

When adding a source:

1. Verify that it is an official publisher source.
2. Use unique IDs and precise URL rules.
3. Add representative extraction fixtures.
4. Check that enabled sources fit the configured request budget.
5. Run the local checks.

Keep stable IDs when display names change. The collector supports HTML and Markdown articles, bounded blog discovery and GitHub release JSON. Blog discovery follows publisher index order and does not guarantee exhaustive or chronological coverage.

HTTP reads enforce allowlists, redirect validation, public DNS addresses, response-size limits, timeouts and concurrency bounds. Failed sources retain their last-good observations and appear as incomplete coverage.

## Reports and state

The model selects findings from collected evidence and publishes them through a validation tool. Source content is treated as untrusted data. Unsupported or misattributed quotations cannot be published.

The dashboard reads a projection of Eve session events. Saved reports and observations belong to the monitoring session; independent sessions do not share their state. Ending or replacing a session requires a fresh baseline.

`eve dev` keeps sessions in memory. For local restart recovery, use the built server and preserve its workflow data. Hosted persistence depends on the configured workflow backend.

Retention and collection limits are explicit. Exceeding a state limit produces an error instead of silently discarding comparison history. The application is a single-operator MVP; it does not provide individual user accounts or separate reader and operator roles.

## Access control

The dashboard requires the operator token configured by the administrator. A successful login creates a signed HttpOnly session cookie. Cookie-authenticated actions require a matching origin; scripts can use Bearer authentication.

The operator token grants access to reports and model-backed analysis. Reading saved reports does not call the model. Starting an analysis requires model access and may incur provider charges.

The custom application API enforces its own authentication. The generated Eve channel retains separate access controls.

## Deployment

Follow the official Eve deployment documentation for your chosen host. Provision credentials through the hosting environment or a secret manager.

For Vercel, link your own project with `eve link`. The string model configuration uses project OIDC for AI Gateway access. Configure the operator token as a protected server environment variable.

`.vercelignore` excludes local environment files, private specifications and generated runtime data from source uploads. Do not rely on Git ignore rules to control deployment uploads.

Review any automatic execution configuration before deploying. Hosted execution and recovery should be verified in the target environment.

## Checks

```sh
npm test
npm run typecheck
npm run radar:config
npm run agent:info
npm run build
npm run test:durability
```

Unit tests use fixtures. The durability check builds a separate mock-model agent and verifies state recovery, publication and authentication without calling a paid model. It needs permission to listen on localhost.

`npm run radar:smoke` reads live official sources without persisting state or calling a model.

Read the installed Eve documentation before changing framework integrations. Additional technical notes are in [collection documentation](docs/COLLECTION.md).
