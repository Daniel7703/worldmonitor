# api/

Vercel Edge Functions: 80+ endpoints across 28 proto-gateway domains + 19 shared helpers.

## Structure

```
api/
├── _*.js                   # Shared helpers (19 files: CORS, rate-limit, API key, Redis, Sentry)
├── _*.ts                   # TypeScript helpers (mcp-grant-hmac)
├── health.js               # Data-freshness monitoring (~200+ Redis keys, seed-meta classification)
├── bootstrap.js            # Bulk data hydration (~130 Redis keys, tier-based caching)
├── <domain>/v1/[rpc].ts    # Proto-gateway catch-all (9-line shim, 28 domains)
├── <domain>/v1/<name>.ts   # Named aliases (scenario, supply-chain)
├── mcp/                    # MCP subsystem (18 files: handler, quota, dispatch, registry)
├── oauth/                  # OAuth subsystem (authorize, register, token, authorize-pro)
├── brief/                  # Brief subsystem (dynamic path segments: [userId]/[issueDate]/[page])
├── v2/shipping/            # v2 API with webhook path-param endpoints
├── internal/               # Internal endpoints (LLM enrichment, MCP grant mint)
└── api-route-exceptions.json  # Manifest of all non-proto endpoints with categories/ownership
```

## Where to Look

| Task | Location |
|------|----------|
| Add a proto-backed endpoint | Define proto → `make generate` → create handler in `server/` → create `<domain>/v1/[rpc].ts` shim |
| Add a non-proto endpoint | Register in `api-route-exceptions.json` with category + owner. Must be self-contained `.js` |
| Find shared helpers | `_cors.js`, `_rate-limit.js`, `_api-key.js`, `_upstash-json.js`, `_session.js`, `_seed-envelope.js` |
| Understand bootstrap | `bootstrap.js` reads ~130 Redis keys in batch, returns `{data, missing}`, envelope-aware |
| Understand health monitoring | `health.js` checks ~200+ keys with 9 status classifications (OK, STALE_SEED, EMPTY, etc.) |

## Conventions

**Import constraint (two-tiered)**:
- `_*.js` helpers + legacy standalone `.js` endpoints: STRICTLY self-contained. Only same-dir `_*.js` + npm. Enforced by `tests/edge-functions.test.mjs` + pre-push esbuild check.
- `.ts` endpoint files (`[rpc].ts`, `chat-analyst.ts`): CAN import from `../server/` and `../src/generated/server/` (bundled at deploy time via Vercel).

**`[rpc].ts` pattern** (9-line shim, repeated for all 28 domains):
```typescript
export const config = { runtime: 'edge' };
import { createDomainGateway, serverOptions } from '../../../server/gateway';
import { createXxxServiceRoutes } from '../../../src/generated/server/.../service_server';
import { xxxHandler } from '../../../server/worldmonitor/xxx/v1/handler';
export default createDomainGateway(createXxxServiceRoutes(xxxHandler, serverOptions));
```

**Underscore prefix**: `_`-prefixed files are NOT deployed as route handlers (Vercel convention). Used for shared helpers.

**Seed-envelope parity**: `_seed-envelope.js` mirrors `scripts/_seed-envelope-source.mjs`. Parity enforced by test. Cannot import from `../scripts/`.

## Anti-Patterns

- `.js` files CANNOT import from `../src/` or `../server/` — only same-dir `_*.js` + npm
- CANNOT use `node:http`, `node:https`, `node:zlib` (Edge Runtime)
- NEVER trust `x-forwarded-for` for rate-limit identity
- Header-only API key signals MUST NEVER pass validation (regression #3541)
- `reverse-geocode.js`: Redis write MUST use `ctx.waitUntil()` (non-blocking)
- OAuth: MUST allow `origin === 'null'` for WebView, MUST include `_js` hidden field
