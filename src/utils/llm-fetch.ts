/**
 * LLM-aware fetch wrappers.
 *
 * Injects `x-llm-provider` / `x-llm-model` / `x-llm-api-key` headers from
 * the unified LLM config into any fetch call that targets an LLM endpoint.
 * The server-side handlers parse these via `parseRuntimeLlmHeaders()`.
 *
 * Utils layer imports from `services/` (for `getRuntimeLlmPrefs`) — this is
 * an intentional exception to the types→config→services→components→app
 * dependency direction because the wrapper is infrastructure shared across
 * all layers. The import is type-safe and does not create a circular
 * dependency.
 */

import { getRuntimeLlmPrefs } from '@/services/llm-config-service';

/**
 * Fetch wrapper that injects `x-llm-*` headers from the unified LLM config.
 * Use this for any RPC client or direct fetch that calls an LLM endpoint.
 *
 * @param scenarioId Maps to the LLM scenario registry
 *   (e.g. `'summarize-article'`, `'deduct-situation'`, `'chat-analyst'`).
 *   See `src/config/llm-scenarios.ts` for the full list.
 */
export function createLlmAwareFetch(scenarioId: string): typeof globalThis.fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const prefs = getRuntimeLlmPrefs(scenarioId);
    if (prefs.providerId || prefs.modelId || prefs.apiKey) {
      const headers = new Headers(init?.headers);
      if (prefs.providerId) headers.set('x-llm-provider', prefs.providerId);
      if (prefs.modelId) headers.set('x-llm-model', prefs.modelId);
      if (prefs.apiKey) headers.set('x-llm-api-key', prefs.apiKey);
      return globalThis.fetch(input, { ...init, headers });
    }
    return globalThis.fetch(input, init);
  };
}

/**
 * Wrap an existing fetch function (like `premiumFetch`) with LLM header
 * injection. Use this when the base fetch already handles auth injection
 * (Clerk Bearer, API key) and you need to add LLM headers on top.
 *
 * @param baseFetch The underlying fetch to wrap (e.g. `premiumFetch`).
 * @param scenarioId Maps to the LLM scenario registry.
 */
export function wrapWithLlmHeaders(
  baseFetch: typeof globalThis.fetch,
  scenarioId: string,
): typeof globalThis.fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const prefs = getRuntimeLlmPrefs(scenarioId);
    if (prefs.providerId || prefs.modelId || prefs.apiKey) {
      const headers = new Headers(init?.headers);
      if (prefs.providerId) headers.set('x-llm-provider', prefs.providerId);
      if (prefs.modelId) headers.set('x-llm-model', prefs.modelId);
      if (prefs.apiKey) headers.set('x-llm-api-key', prefs.apiKey);
      return baseFetch(input, { ...init, headers });
    }
    return baseFetch(input, init);
  };
}
