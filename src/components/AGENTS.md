# src/components/

155 class-based TypeScript component files. Zero JSX. Zero `.tsx` files.

## Structure

```
components/
├── Panel.ts                # Base class (1276 lines) — extended by 99+ panels
├── CorrelationPanel.ts     # Intermediate base → 4 correlation subclasses
├── MarketPanel.ts          # Multi-class file: 9 Panel subclasses in one file
├── <Name>Panel.ts          # Domain panels (CIIPanel, NewsPanel, EnergyCrisisPanel, etc.)
├── <Name>Widget.ts         # Standalone widgets (ResilienceWidget, AuthHeaderWidget)
├── <Name>Modal.ts          # Class-based modals (SearchModal, SignalModal)
├── <name>-utils.ts         # Co-located pure helpers (kebab-case, importable by anyone)
├── _<name>-state.ts        # Underscore-prefixed private helpers (extracted for node:test)
├── <name>-banner.ts        # Banner utilities (kebab-case, not classes)
├── RouteExplorer/          # ONLY subdirectory (14 files: main + utils + sub-components + tabs/)
├── VerificationChecklist.ts # The ONLY Preact Component in the entire directory
└── index.ts                # Barrel with selective vs wildcard vs type-only exports
```

## Where to Look

| Task | Location |
|------|----------|
| Understand the base class | Read `Panel.ts` — lifecycle, premium gating, resize, lazy loading, content debouncing |
| Add a new panel | Create `XxxPanel.ts` extending `Panel` → add to `index.ts` → register in `config/panels.ts` → wire in `app/data-loader.ts` |
| Find co-located utils | Look for `<PanelName>-<domain>-utils.ts` or `_<panel>-state.ts` alongside the panel |
| Find intermediate base classes | `CorrelationPanel.ts` (4 subclasses), `TokenListPanel` inside `MarketPanel.ts` (3 subclasses) |
| Understand non-Panel components | Widgets, Modals, Maps, Indicators, Pages, Banners — see taxonomy in root AGENTS.md |

## Conventions

**DOM construction**: Use `h(tag, attrs, ...children)` from `@/utils/dom-utils`. For HTML content, use `setSafeContent(SafeHtml)` (Panel method, sanitized) or `setTrustedHtml(trustedHtml(html, reason))` (audited bypass with justification string).

**Panel lifecycle**: `showLoading()` → data fetch → `setSafeContent()` / `setContentHtml()` → `showError(msg, retryFn)` on failure. `destroy()` for cleanup (AbortController, timers, observers).

**Premium gating with DOM snapshot**: `showLocked()` snapshots `content.childNodes` before replacing with lock CTA. `unlockPanel()` reattaches original nodes preserving event listeners.

**Co-located utility extraction**: Pure logic extracted into `<PanelName>-utils.ts` (importable) or `_<panel>-state.ts` (private, for node:test compatibility without Vite-only deps like `import.meta.glob`).

**Barrel export strategy**: `export *` for most panels. `export { X }` for side-effect-prone classes. `export type { X }` for MapContainer/DeckGLMap (prevents heavy WebGL stack entering static bundle).

**Multi-class files**: Only `MarketPanel.ts` contains 9 classes (MarketPanel + 8 subclasses including TokenListPanel intermediate base).

## Anti-Patterns

- NEVER use JSX — all DOM via `h()` or `trustedHtml()`/`safeHtml()`
- NEVER use `innerHTML` directly — use `setTrustedHtml()` or `setSafeContent()`
- NEVER use `.then(...).catch(...)` on dynamic imports — use two-arg `.then(onFulfilled, onRejected)` so callback throws surface in Sentry
- Components NEVER import from `@/app` (dependency direction violation)
