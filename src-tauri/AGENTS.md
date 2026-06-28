# src-tauri/

Tauri 2 desktop shell: Rust main process + Node.js sidecar that reuses Vercel Edge Function handlers.

## Structure

```
src-tauri/
├── src/main.rs             # Single Rust entry (1509 lines): IPC, keychain, sidecar, multi-window
├── Cargo.toml              # Deps: tauri 2, keyring 3 (OS keychain), reqwest 0.12 (native-tls), getrandom
├── tauri.conf.json         # Main config: bundle targets, CSP, resources (../api, sidecar, ../data)
├── tauri.tech.conf.json    # Tech variant override (productName, identifier)
├── tauri.finance.conf.json # Finance variant override
├── capabilities/           # Tauri 2 capability files (default.json, youtube-login.json)
├── nsis/installer-hooks.nsh # Windows: kills sidecar node.exe before install/uninstall
└── sidecar/
    ├── local-api-server.mjs  # Node.js HTTP server (1891 lines): dynamic route loading, SSRF, IPv4-first
    ├── local-api-server.test.mjs # Comprehensive test suite (1570+ lines, node:test)
    └── package.json          # Minimal: {"type": "module"}
```

## Where to Look

| Task | Location |
|------|----------|
| Add an IPC command | Define `#[tauri::command]` in `main.rs` → add to `generate_handler![]` → call `require_trusted_window()` |
| Add a sidecar endpoint | Create `api/<domain>/<endpoint>.js` (auto-discovered by sidecar route walker) |
| Add a secret key | Add to `SUPPORTED_SECRET_KEYS` in `main.rs` AND `ALLOWED_ENV_KEYS` in `local-api-server.mjs` |
| Understand sidecar-Tauri comm | `main.rs:start_local_api()` spawns sidecar with env injection → sidecar writes `sidecar.port` → Rust reads port → frontend gets token/port via IPC |
| Understand SSRF protection | `local-api-server.mjs:isSafeUrl()` resolves DNS, checks 13 blocked IPv4 ranges + IPv6 private, pins resolved address |

## Conventions

**22 IPC commands**: secrets (get/set/delete/list), sidecar (token/port/runtime-info), cache (read/write/delete/by-prefix), windows (settings/live-channels/youtube-login), utility (logs/url/polymarket).

**Trusted window gate**: All IPC commands call `require_trusted_window()` — only `["main", "settings", "live-channels"]` allowed. `youtube-login` window has separate restricted capability.

**29 supported secret keys**: Read from OS keychain (macOS Keychain / Windows Credential Manager / Linux libsecret) via `keyring` crate. Consolidated "secrets-vault" entry with migration from old per-key entries. Injected as env vars to sidecar at spawn time.

**Sidecar cross-runtime reuse**: `local-api-server.mjs` dynamically imports the same `api/*.js` Vercel Edge Function handlers. Monkey-patches `globalThis.fetch` with `node:http/https` directly (IPv4-first, SSRF-protected, Yahoo-rate-limited). Converts Node.js `IncomingMessage` ↔ Web API `Request`/`Response`.

**Cloud fallback**: `LOCAL_API_CLOUD_FALLBACK=true` (Tauri mode) — failed local handlers proxy to `api.worldmonitor.app`. Docker mode disables this.

**Polymarket native TLS**: `fetch_polymarket` IPC command uses Rust's `reqwest::Client` with native-tls to bypass Cloudflare JA3 fingerprinting that blocks browser and Node.js TLS.

**Release profile**: `lto = "fat"`, `codegen-units = 1`, `panic = "abort"`, `strip = true`, `opt-level = "s"`.

## Anti-Patterns

- NEVER add IPC commands without `require_trusted_window()` gate
- NEVER add secret keys to only one side (both `SUPPORTED_SECRET_KEYS` in Rust AND `ALLOWED_ENV_KEYS` in sidecar)
- Sidecar MUST NOT run without `LOCAL_API_TOKEN` (default-deny, prevents open proxy)
- `fetch.bind(globalThis)` is BANNED — sidecar uses its own custom fetch implementation
