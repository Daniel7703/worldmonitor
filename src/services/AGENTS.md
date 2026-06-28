# src/services/

Business logic layer: 185 modules across 23 domain subdirectories + ~140 flat files.

## Structure

```
services/
├── <domain>/index.ts       # Proto RPC domain (15+ domains: aviation, climate, market, etc.)
├── <domain>/<extra>.ts     # Domain-specific state (e.g., aviation/watchlist.ts)
├── correlation-engine/     # Cross-stream correlation with adapters/ subdirectory
├── rpc-client.ts           # RPC base URL resolution (used by all proto domains)
├── premium-fetch.ts        # Auth injection for premium endpoints (Clerk Bearer + API key)
├── persistent-cache.ts     # IndexedDB → localStorage → Tauri IPC cache chain
├── bootstrap.ts            # Hydration data from bootstrap endpoint (getHydratedData)
├── data-freshness.ts       # 35 source group freshness tracking
├── runtime.ts              # API URL resolution, desktop port, smart-poll-loop
├── runtime-config.ts       # Feature flags, secret keys, isFeatureAvailable()
├── smart-poll-loop.ts      # Adaptive polling with visibility awareness
├── <flat-domain>.ts        # Legacy flat files (military-flights, earthquakes, etc.)
└── _billing-error.ts       # Underscore-prefixed private helper (zero deps, testable)
```

## Where to Look

| Task | Location |
|------|----------|
| Add a new proto RPC domain | Create `<domain>/index.ts` → add to root `index.ts` barrel → register in `data-loader.ts` |
| Understand the canonical domain pattern | Read `aviation/index.ts` or `market/index.ts` — all proto domains follow the same structure |
| Find shared infrastructure | `rpc-client.ts`, `bootstrap.ts`, `runtime.ts`, `runtime-config.ts`, `premium-fetch.ts` |
| Find a specific data source | Check domain `index.ts` first, then flat files (e.g., `military-flights.ts`, `earthquakes.ts`) |

## Conventions

**Canonical proto RPC domain pattern** (repeated in 15+ domains):
1. Import proto client from `@/generated/client/worldmonitor/<domain>/v1/service_client`
2. Create client: `new XxxServiceClient(getRpcBaseUrl(), { fetch: (...args) => globalThis.fetch(...args) })` — NEVER `fetch.bind(globalThis)`
3. Create circuit breakers via `createCircuitBreaker()` with `persistCache: true` (IndexedDB)
4. Define proto enum reverse maps (`SEVERITY_REVERSE`, `SOURCE_REVERSE`)
5. Define `toDisplay*()` adapter functions (proto → legacy consumer shapes)
6. Export async fetch functions: check `getHydratedData()` first → call `breaker.execute()` with `shouldCache` predicate

**Two barrel patterns**: Proto RPC domains have full implementation in `index.ts`. Re-export barrels (military, intelligence, news) delegate to legacy flat files.

**Naming**: Flat files use kebab-case. Domain directories use lowercase. Breaker variables use `*Breaker` suffix. Fallback objects use `empty*Fallback` prefix.

## Anti-Patterns

- NEVER use `fetch.bind(globalThis)` — always `(...args) => globalThis.fetch(...args)`
- Services NEVER import from `@/components` or `@/app` (dependency direction violation)
- `shouldCache` predicates MUST prevent caching empty/degraded responses
- Cache key MUST include all request-varying params
