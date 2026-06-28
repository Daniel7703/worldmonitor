# server/

Server-side TypeScript bundled INTO Vercel Edge Functions at deploy time via gateway.

## Structure

```
server/
├── gateway.ts              # Domain gateway factory (1241 lines): CORS, auth, cache tiers, rate-limit
├── router.ts               # Map-based route matcher (O(1) static, linear dynamic)
├── cors.ts                 # CORS header generation (TS port of api/_cors.js)
├── error-mapper.ts         # Error → HTTP response mapper
├── auth-session.ts         # Clerk JWKS singleton + bearer token validation
├── _shared/                # 50 cross-cutting infrastructure files
│   ├── redis.ts            # Upstash REST API: cachedFetchJson, stampede protection, negative cache
│   ├── rate-limit.ts       # 3-tier: global (600/min), per-endpoint, scoped. @upstash/ratelimit
│   ├── llm.ts              # Provider chain: ollama → groq → openrouter → generic
│   ├── entitlement-check.ts # Tier-gated enforcement (Redis cache → Convex fallback)
│   ├── cache-keys.ts       # Centralized Redis key registry (332 lines)
│   ├── usage.ts            # Axiom-based API usage observability
│   ├── mcp-internal-hmac.ts # Internal MCP HMAC auth (sign/verify)
│   ├── premium-check.ts    # Handler-level premium caller detection
│   └── <helper>.ts         # 42 more: parse-string-array, country-normalize, etc.
└── worldmonitor/           # 35 domain handler directories
    └── <domain>/v1/
        ├── handler.ts      # Composes all RPCs into typed ServiceHandler object
        ├── _shared.ts      # Domain-specific shared helpers (optional)
        ├── get-<rpc>.ts    # Individual RPC implementations
        └── list-<rpc>.ts   # ...
```

## Where to Look

| Task | Location |
|------|----------|
| Understand the request pipeline | Read `gateway.ts` → `createDomainGateway()` applies 13-step pipeline: origin → CORS → HMAC → auth → rate-limit → route → cache-tier → ETag |
| Add a new RPC handler | Create `worldmonitor/<domain>/v1/<rpc-name>.ts` → add to `handler.ts` → add cache tier in `gateway.ts` RPC_CACHE_TIER |
| Understand caching | Read `_shared/redis.ts` → `cachedFetchJson()`: stampede protection, negative cache, local fallback |
| Find domain handlers | `worldmonitor/<domain>/v1/handler.ts` — 35 domains mirroring proto service structure |

## Conventions

**cachedFetchJson pattern** (used in 46 handler files, 119 call sites):
```
cachedFetchJson<T>(key, ttlSeconds, fetcher, negativeTtlSeconds, opts)
1. Redis GET → hit + sentinel = negative cache (return null)
2. Redis GET → hit + real value = return (envelope-aware unwrap)
3. Check inflight Map → if existing promise, return it (stampede protection)
4. Start fetcher with timeout (30s default)
5. On success: Redis SET with EX TTL
6. On null/error: set negative sentinel + arm local cooldown
```

**Cache tiers**: `live`(30/60s), `fast`(60/300s), `medium`(120/600s), `slow`(300/1800s), `slow-browser`(300/900s, no public), `static`(600/3600s), `daily`(3600/14400s), `no-store`.

**Gateway pipeline order**: strip trust headers → origin check → CORS → OPTIONS → HMAC verify → Clerk JWT → API key → entitlement → rate-limit → POST→GET compat → route match → execute → cache headers → ETag → usage telemetry.

**Domain handler composition**: `handler.ts` is a thin import-and-export that composes per-RPC modules into a typed `ServiceHandler` object matching the generated interface.

## Anti-Patterns

- NEVER trust `x-forwarded-for` for rate-limit identity
- NEVER cache positive Pro MCP token results at edge (revoke must take effect immediately)
- NEVER serve personalised lead on public surface
- MUST NOT fabricate `now` for null computedAt timestamps
- MUST NOT publish synthetic "normal" rows for missing airports (#3707)
- Cache key MUST include all request-varying params (cross-request data leakage risk)
