# proto/

Protobuf API contract definitions using the sebuf framework. 34 services across 35 domains.

## Structure

```
proto/
├── buf.yaml                # Buf v2 config: STANDARD lint, breaking rules, deps (protovalidate)
├── buf.gen.yaml            # 4 plugins: ts-client, ts-server, openapiv3 (YAML), openapiv3 (bundle)
├── Makefile                # `make generate`: pinned buf v1.64.0 + sebuf v0.11.1 via PATH override
├── sebuf/http/             # Vendored sebuf framework (annotations.proto)
└── worldmonitor/           # 35 domain directories
    └── <domain>/v1/
        ├── service.proto    # Service definition with RPCs + sebuf.http annotations
        ├── <rpc>.proto      # Per-RPC request/response messages
        └── <entity>.proto   # Shared entity types
```

## Where to Look

| Task | Location |
|------|----------|
| Add a new RPC | Define message proto with `sebuf.http.query` → add RPC to `service.proto` with `sebuf.http.config` → `make generate` → create handler in `server/` |
| Add a new domain | Create `<domain>/v1/service.proto` + message protos → `make generate` → create handler + `[rpc].ts` edge function |
| Understand sebuf annotations | Read `sebuf/http/annotations.proto` — 5 extensions: config, service_config, field_examples, query, int64_encoding |
| Check proto freshness | CI runs `.github/workflows/proto-check.yml` → `make generate` → `git diff --exit-code src/generated/ docs/api/` |
| See existing patterns | Read `worldmonitor/aviation/v1/service.proto` (canonical GET example) or `worldmonitor/shipping/v2/service.proto` (POST + v2 base_path) |

## Conventions

**sebuf HTTP annotations**:
- `sebuf.http.service_config` (field 50004): `{base_path: "/api/<domain>/v1"}` on the service
- `sebuf.http.config` (field 50003): `{path: "/<rpc-name>", method: HTTP_METHOD_GET}` on each RPC
- `sebuf.http.query` (field 50008): `{name: "param_name", required: bool}` on request fields — maps proto fields to URL query params
- `sebuf.http.int64_encoding` (field 50010): `INT64_ENCODING_NUMBER` for timestamp fields (generates `number` instead of `string`)

**Code generation pipeline**:
```
proto/ → buf generate (sebuf v0.11.1) → src/generated/client/ (typed API client)
                                 → src/generated/server/ (handler interface + route factory)
                                 → docs/api/ (per-service OpenAPI YAML + JSON)
                                 → docs/api/worldmonitor.openapi.yaml (unified bundle)
```

**Two-stage PATH resolution** in Makefile: resolves `buf` via caller's PATH, then invokes it with Go install dir prepended (so sebuf v0.11.1 plugins win over stale Homebrew versions).

**`repeated string` fields**: Generated server uses `params.getAll("name")`. Handlers should use `parseStringArray()` from `server/_shared/parse-string-array.ts` as defensive fallback for comma-separated values.

**v2 APIs**: Use reversed base_path (`/api/v2/shipping` instead of `/api/shipping/v2`) for partner URL preservation.

## Anti-Patterns

- NEVER hand-edit `src/generated/` — always regenerate via `make generate`
- NEVER hand-edit `docs/api/worldmonitor.openapi.yaml` — it's generated
- NEVER use stale sebuf versions — `make generate` pins v0.11.1 via PATH override for a reason
- Proto changes MUST be committed with updated generated code (CI verifies freshness)
- GET fields MUST have `(sebuf.http.query)` annotation or codegen uses proto field name
