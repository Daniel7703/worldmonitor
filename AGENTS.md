# AGENTS.md

Agent entry point for WorldMonitor. Read this first, then follow links for depth.

## What This Project Is

Real-time global intelligence dashboard. TypeScript SPA (Vite + Preact) with 155 top-level TypeScript component files, 80+ Vercel Edge API endpoint entries, a Tauri desktop app with Node.js sidecar, and a Railway relay service. Aggregates geopolitics, military, finance, climate, cyber, maritime, and aviation data across 35 freshness-tracked source groups.

## Repository Map

```
.
├── src/                    # Browser SPA (TypeScript, class-based components)
│   ├── app/                # App orchestration (data-loader, refresh-scheduler, panel-layout)
│   ├── components/         # 155 top-level TypeScript component files
│   ├── config/             # Variant configs, panel/layer definitions, market symbols
│   ├── services/           # Business logic (185 service modules and domain directories)
│   ├── types/              # TypeScript type definitions
│   ├── utils/              # Shared utilities (circuit-breaker, theme, URL state, DOM)
│   ├── workers/            # Web Workers (analysis, ML/ONNX, vector DB)
│   ├── generated/          # Proto-generated client/server stubs (DO NOT EDIT)
│   ├── locales/            # i18n translation files
│   └── App.ts              # Main application entry
├── api/                    # Vercel Edge Functions (plain JS, self-contained)
│   ├── _*.js               # Shared helpers (CORS, rate-limit, API key, relay)
│   ├── health.js           # Health check endpoint
│   ├── bootstrap.js        # Bulk data hydration endpoint
│   └── <domain>/           # Domain-specific endpoints (aviation/, climate/, etc.)
├── server/                 # Server-side shared code (used by Edge Functions)
│   ├── _shared/            # Redis, rate-limit, LLM, caching, response headers
│   ├── gateway.ts          # Domain gateway factory (CORS, auth, cache tiers)
│   ├── router.ts           # Route matching
│   └── worldmonitor/       # Domain handlers (mirrors proto service structure)
├── proto/                  # Protobuf definitions (sebuf framework)
│   ├── buf.yaml            # Buf configuration
│   └── worldmonitor/       # Service definitions with HTTP annotations
├── shared/                 # Cross-platform data (JSON configs for markets, RSS domains)
├── scripts/                # 282 entries: seed scripts, build helpers, enforcement scripts
├── src-tauri/              # Tauri desktop shell (Rust + Node.js sidecar)
│   └── sidecar/            # Node.js sidecar API server (reuses api/*.js handlers cross-runtime)
├── convex/                 # Convex BaaS (auth, payments, user prefs, crons) — second backend
├── consumer-prices-core/   # Standalone Fastify service (CPI data, own package.json/Dockerfile)
├── pro-test/               # Separate Vite sub-project (Pro variant, own index.html)
├── tests/                  # Unit/integration tests (node:test runner, 612 files)
├── e2e/                    # Playwright E2E specs + golden screenshot baselines
├── docs/                   # Mintlify documentation site
├── docker/                 # Docker builds (5 Dockerfiles for different Railway services)
├── deploy/                 # Deployment configs (nginx, brotli proxy)
├── workers/                # Cloudflare Worker (api-cors-preflight)
└── blog-site/              # Static blog (built into public/blog/)
```

## How to Run

```bash
npm ci                   # Deterministic install (also runs blog-site postinstall)
npm run dev              # Start Vite dev server (full variant)
npm run dev:tech         # Start tech-only variant
npm run dev:energy       # Start energy-security variant
npm run typecheck        # tsc --noEmit (strict mode)
npm run typecheck:api    # Typecheck API layer separately
npm run test:data        # Run unit/integration tests
npm run test:sidecar     # Run sidecar + API handler tests
npm run test:e2e         # Run all Playwright E2E tests
make generate            # Regenerate proto stubs + per-service & unified OpenAPI specs (requires buf + sebuf v0.11.1 plugins)
npm run worktree:bootstrap          # Fresh worktree: link local env files + npm ci with tmp cache
npm run worktree:bootstrap:test-only # Fresh docs/test worktree: same, but npm ci --ignore-scripts
npm run worktree:env                # Link ignored local env files only
```

## Fresh Worktree Bootstrap

Worktrees usually start without ignored local state. When creating or entering one:

1. Start from `origin/main` or the requested base, not a dirty local branch.
2. Run `npm run worktree:bootstrap` before typecheck/tests. The helper links ignored `.env.local` / `.env` from the main worktree when Git can infer it, and installs deps with `npm ci --cache /tmp/worldmonitor-npm-cache`.
3. If only docs/test tooling is needed and native postinstall work is unnecessary, use `npm run worktree:bootstrap:test-only`.
4. If live credentials are unavailable, do not fabricate secrets. Run the non-credentialed checks you can and report the credential gate explicitly.

Env rules:

- Link only `.env.local` and `.env`. Never copy or link `.env.vercel-backup` or `.env.vercel-export`; the pre-push guard blocks those files even as symlinks.
- Override env source discovery with `WM_ENV_SOURCE=/path/to/worldmonitor npm run worktree:env` when the main worktree cannot be inferred.
- `.env*` files are ignored local state. Do not add, print, or summarize secret values.

Validation hygiene:

- Prefer `npm ci` over `npm install` in fresh worktrees. Use `npm_config_cache=/tmp/worldmonitor-npm-cache` for `npx` or install commands if cache ownership errors appear.
- After bootstrap or pre-push, run `git status --short`. If dependency bootstrap changed lockfiles you did not intend to edit, remove those incidental changes before finalizing.
- After install, prefer local tools such as `./node_modules/.bin/tsx --test ...` for focused TypeScript tests when `npx` is flaky.

## Architecture Rules

### Dependency Direction

```
types -> config -> services -> components -> app -> App.ts
```

- `types/` has zero internal imports
- `config/` imports only from `types/`
- `services/` imports from `types/` and `config/`
- `components/` imports from all above
- `app/` orchestrates components and services

### API Layer Constraints

- `api/*.js` are Vercel Edge Functions: **self-contained JS only**
- They CANNOT import from `../src/` or `../server/` (different runtime)
- Only same-directory `_*.js` helpers and npm packages
- Enforced by `tests/edge-functions.test.mjs` and pre-push hook esbuild check

### Server Layer

- `server/` code is bundled INTO Edge Functions at deploy time via gateway
- `server/_shared/` contains Redis client, rate limiting, LLM helpers
- `server/worldmonitor/<domain>/` has RPC handlers matching proto services
- All handlers use `cachedFetchJson()` for Redis caching with stampede protection

### Proto Contract Flow

```
proto/ definitions -> buf generate -> src/generated/{client,server}/ -> handlers wire up
```

- GET fields need `(sebuf.http.query)` annotation
- `repeated string` fields need `parseStringArray()` in handler
- `int64` maps to `string` in TypeScript
- CI checks proto freshness via `.github/workflows/proto-check.yml`
- Pinned sebuf v0.11.1 via `make generate` (PATH override prevents stale Homebrew versions)

### Architectural Deviations (Non-Standard)

**No JSX**: Zero `.tsx` files. All 155+ components are `.ts` using a custom `h()` DOM builder from `src/utils/dom-utils.ts`. Preact is listed as a dependency but used only for signals/reactivity, not JSX rendering. The `tsconfig.json` has no `jsx` setting.

**Class-based components**: 99+ panels extend `Panel` base class (`src/components/Panel.ts`, 1276 lines). No functional components, no hooks, no `src/hooks/` directory. State managed via class fields and service-layer subscriptions.

**Dual backend**: Vercel Edge Functions (`api/` + `server/`) for data fetching/caching AND Convex (`convex/`) for auth, payments, user prefs, crons. Two separate backend systems.

**Sidecar cross-runtime reuse**: The Node.js sidecar (`src-tauri/sidecar/local-api-server.mjs`) dynamically imports the same `api/*.js` Vercel Edge Function handlers. Monkey-patches `globalThis.fetch` with IPv4-first custom implementation (government APIs have broken IPv6).

**Keychain-to-env-var bridge**: Rust reads OS keychain (macOS Keychain / Windows Credential Manager) via `keyring` crate, injects 29 supported secrets as env vars to the Node.js sidecar process.

**5 HTML entry points**: `index.html`, `embed.html`, `settings.html`, `live-channels.html`, `mcp-grant.html` — each with its own `*-main.ts` entry.

**Biome (not ESLint)**: `biome.json` at root. No `.eslintrc` files exist.

**3 sub-projects**: `pro-test/` (separate Vite app), `consumer-prices-core/` (standalone Fastify service), `blog-site/` (static blog). None use npm workspaces.

**Plain CSS**: 12 CSS files in `src/styles/`. No CSS Modules, no Tailwind, no CSS-in-JS.

## Variant System

The app ships multiple variants with different panel/layer configurations:

- `full` (default): All features
- `tech`: Technology-focused subset
- `finance`: Financial markets focus
- `commodity`: Commodity markets focus
- `happy`: Positive news only
- `energy`: Energy security, chokepoints, oil/gas, and disruption timelines

Variant is set via `VITE_VARIANT` env var. Config lives in `src/config/variants/`.

## Key Patterns

### Adding a New API Endpoint

1. Define proto message in `proto/worldmonitor/<domain>/`
2. Add RPC with `(sebuf.http.config)` annotation
3. Run `make generate`
4. Create handler in `server/worldmonitor/<domain>/`
5. Wire handler in domain's `handler.ts`
6. Use `cachedFetchJson()` for caching, include request params in cache key

### Adding a New Panel

1. Create `src/components/MyPanel.ts` extending `Panel`
2. Register in `src/config/panels.ts`
3. Add to variant configs in `src/config/variants/`
4. Wire data loading in `src/app/data-loader.ts`

### Circuit Breakers

- `src/utils/circuit-breaker.ts` for client-side
- Used in data loaders to prevent cascade failures
- Separate breaker per data domain

### Caching

- Redis (Upstash) via `server/_shared/redis.ts`
- `cachedFetchJson()` coalesces concurrent cache misses
- Cache tiers: fast (5m), medium (10m), slow (30m), static (2h), daily (24h)
- Cache key MUST include request-varying params

## Testing

- **Unit/Integration**: `tests/*.test.{mjs,mts}` using `node:test` runner
- **Sidecar tests**: `api/*.test.mjs`, `src-tauri/sidecar/*.test.mjs`
- **E2E**: `e2e/*.spec.ts` using Playwright
- **Visual regression**: Golden screenshot comparison per variant

## CI Checks (GitHub Actions)

| Workflow | Trigger | What it checks |
|---|---|---|
| `typecheck.yml` | PR + push to main | `tsc --noEmit` for src, API, and Convex |
| `lint.yml` | PR (markdown changes) | markdownlint-cli2 |
| `lint-code.yml` | PR + push to main | Biome, unicode, boundaries, api-contract, rate-limit, premium-fetch, version sync |
| `proto-check.yml` | PR (proto changes) | Generated code freshness |
| `test.yml` | PR + push to main | 7-job matrix: unit, sidecar, convex, variant-smoke, resilience, digest-image, docs-stats |
| `deploy-gate.yml` | workflow_run | Composite PR gate polling 11 required jobs, posts commit status |
| `security-audit.yml` | PR + daily cron | 6-workspace production dependency audit with baselined advisories |
| `build-desktop.yml` | Manual + `v*` tags | 5-platform Tauri desktop build (macOS ARM/x64, Windows, Linux x64/ARM64) |
| `test-linux-app.yml` | Manual | Linux AppImage smoke test |
| `convex-deploy.yml` | Push to main | Auto-deploy convex/ changes with fail-closed diff logic |
| `feed-validation.yml` | Push to main + daily cron | Live RSS validation (NOT on PRs — SSRF protection) |

## Pre-Push Hook

Runs automatically before `git push` (338 lines, 15+ sequential checks):

1. Local Vercel env dump guard (blocks pushes when `.env.vercel-backup` or `.env.vercel-export` exist in repo root)
2. PR state check (blocks pushes to merged/closed PR branches)
3. Branch contamination guard (>20 commits ahead of origin/main)
4. TypeScript check (src + API + Convex)
5. CJS syntax validation
6. Unicode safety check
7. Architectural boundary lint (types→config→services→components→app direction)
8. Safe HTML sink check
9. Sentry coverage check
10. Rate-limit policy coverage
11. Premium-fetch parity check
12. Edge function esbuild bundle check
13. Edge function import guardrail test
14. Smart test runner (runs only relevant tests based on changed files)
15. Markdown lint + MDX lint (Mintlify compatibility)
16. Proto freshness check (runs `make generate` and checks git diff)
17. Pro-test bundle freshness check
18. Version sync check

## Deployment

- **Web**: Vercel (auto-deploy on push to main)
- **Relay/Seeds**: Railway (Docker, cron services)
- **Desktop**: Tauri builds via GitHub Actions
- **Docs**: Mintlify (proxied through Vercel at `/docs`)

## Critical Conventions

- `fetch.bind(globalThis)` is BANNED. Use `(...args) => globalThis.fetch(...args)` instead
- Edge Functions cannot use `node:http`, `node:https`, `node:zlib`
- `api/*.js` CANNOT import from `../src/` or `../server/` (only same-dir `_*.js` + npm). `api/*.ts` CAN import from `server/` (bundled at deploy time)
- Always include `User-Agent` header in server-side fetch calls
- Yahoo Finance requests must be staggered (150ms delays)
- New data sources MUST have bootstrap hydration wired in `api/bootstrap.js`
- Redis seed scripts MUST write `seed-meta:<key>` for health monitoring
- Cache key MUST include all request-varying params (cross-request data leakage risk)
- Never render raw server error messages to user (log to Sentry, show generic message)
- Never trust `x-forwarded-for` for rate-limit identity
- `src/generated/` is DO NOT EDIT — regenerate via `make generate`
- HTML responses must NOT use `no-store` (disables bfcache); use `no-cache` instead. Exception: `mcp-grant.html`

## External References

- [Architecture (system reference)](ARCHITECTURE.md)
- [Design Philosophy (why decisions were made)](docs/architecture.mdx)
- [Contributing guide](CONTRIBUTING.md)
- [Data sources catalog](docs/data-sources.mdx)
- [Health endpoints](docs/health-endpoints.mdx)
- [Adding endpoints guide](docs/adding-endpoints.mdx)
- [API reference (OpenAPI)](docs/api/)
