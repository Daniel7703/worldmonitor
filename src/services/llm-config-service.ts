/**
 * Unified LLM configuration service.
 *
 * Manages the unified LLM config in localStorage, following the same `wm-`
 * prefix + CustomEvent dispatch pattern as `ai-flow-settings.ts`. API keys
 * are stored in a separate localStorage key for security isolation. Services
 * layer imports from `types/` and `config/` per AGENTS.md dependency
 * direction.
 */

import type {
  LlmCustomProvider,
  LlmModelInfo,
  LlmProviderEntry,
  LlmScenarioConfig,
  RuntimeLlmPrefs,
  UnifiedLlmConfig,
} from '../types/llm-config';
import { generateCustomProviderId, getPresetProvider, PRESET_PROVIDERS } from '../config/llm-providers';
import { getRuntimeScenarios } from '../config/llm-scenarios';

const STORAGE_KEY = 'wm-llm-config';
const API_KEYS_STORAGE_KEY = 'wm-llm-api-keys';
const CONFIG_VERSION = 1;
const CHANGE_EVENT = 'llm-config-changed';

const MODELS_CACHE_KEY = 'wm-llm-models-cache';
const MODELS_CACHE_TTL = 3600_000; // 1 hour

interface ModelsCacheEntry {
  models: LlmModelInfo[];
  fetchedAt: number;
}

// Default config
function createDefaultConfig(): UnifiedLlmConfig {
  // Find first preset provider that has an API key configured
  const firstProvider = PRESET_PROVIDERS[0]; // ollama
  const firstModel = firstProvider?.defaultModels[0];
  return {
    version: CONFIG_VERSION,
    globalDefault: {
      providerId: firstProvider?.id ?? 'ollama',
      modelId: firstModel?.id ?? 'llama3.1:8b',
    },
    scenarios: Object.fromEntries(getRuntimeScenarios().map((s) => [s.id, { enabled: true }])),
    customProviders: [],
  };
}

// Get config from localStorage
export function getLlmConfig(): UnifiedLlmConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultConfig();
    const parsed = JSON.parse(raw) as UnifiedLlmConfig;
    // Validate/migrate version
    if (!parsed.version || parsed.version < CONFIG_VERSION) {
      return migrateConfig(parsed);
    }
    return parsed;
  } catch {
    return createDefaultConfig();
  }
}

// Save config to localStorage + dispatch change event
export function setLlmConfig(config: UnifiedLlmConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { config } }));
}

// Get API keys (separate storage for security isolation)
export function getLlmApiKeys(): Record<string, string> {
  try {
    const raw = localStorage.getItem(API_KEYS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// Set API key for a provider
export function setLlmApiKey(providerId: string, apiKey: string): void {
  const keys = getLlmApiKeys();
  if (apiKey) {
    keys[providerId] = apiKey;
  } else {
    delete keys[providerId];
  }
  localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(keys));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { providerId, apiKeyChanged: true } }));
}

// Get API key for a provider
export function getLlmApiKey(providerId: string): string | undefined {
  const keys = getLlmApiKeys();
  return keys[providerId];
}

// Get all providers (preset + custom)
export function getAllProviders(): LlmProviderEntry[] {
  const config = getLlmConfig();
  return [...PRESET_PROVIDERS, ...config.customProviders];
}

// Get a provider by ID (preset or custom)
export function getProviderById(id: string): LlmProviderEntry | undefined {
  const config = getLlmConfig();
  return getPresetProvider(id) || config.customProviders.find((p) => p.id === id);
}

// Check if a provider has an API key configured
export function hasApiKey(providerId: string): boolean {
  // Ollama doesn't need an API key
  const provider = getProviderById(providerId);
  if (provider?.isLocal) return true;
  // Check user-configured key
  if (getLlmApiKey(providerId)) return true;
  // Check env var (for desktop/server-side config)
  const preset = getPresetProvider(providerId);
  if (preset?.envKey) {
    const envValue = import.meta.env[preset.envKey];
    if (envValue) return true;
  }
  return false;
}

// Set global default provider and model
export function setGlobalDefault(providerId: string, modelId: string): void {
  const config = getLlmConfig();
  config.globalDefault = { providerId, modelId };
  setLlmConfig(config);
}

// Set scenario config
export function setScenarioConfig(scenarioId: string, scenarioConfig: Partial<LlmScenarioConfig>): void {
  const config = getLlmConfig();
  const existing = config.scenarios[scenarioId] || { enabled: true };
  config.scenarios[scenarioId] = { ...existing, ...scenarioConfig };
  setLlmConfig(config);
}

// Reset scenario to default (use global default)
export function resetScenarioConfig(scenarioId: string): void {
  const config = getLlmConfig();
  config.scenarios[scenarioId] = { enabled: true };
  setLlmConfig(config);
}

// Add custom provider
export function addCustomProvider(provider: Omit<LlmCustomProvider, 'id'>): LlmCustomProvider {
  const config = getLlmConfig();
  const newProvider: LlmCustomProvider = { ...provider, id: generateCustomProviderId() };
  config.customProviders.push(newProvider);
  setLlmConfig(config);
  return newProvider;
}

// Update custom provider
export function updateCustomProvider(id: string, updates: Partial<LlmCustomProvider>): void {
  const config = getLlmConfig();
  const idx = config.customProviders.findIndex((p) => p.id === id);
  if (idx >= 0) {
    const existing = config.customProviders[idx];
    if (existing) {
      config.customProviders[idx] = { ...existing, ...updates };
      setLlmConfig(config);
    }
  }
}

// Remove custom provider
export function removeCustomProvider(id: string): void {
  const config = getLlmConfig();
  config.customProviders = config.customProviders.filter((p) => p.id !== id);
  // If global default was this provider, reset to first preset
  if (config.globalDefault.providerId === id) {
    const first = PRESET_PROVIDERS[0];
    const firstModel = first?.defaultModels[0];
    if (first && firstModel) {
      config.globalDefault = { providerId: first.id, modelId: firstModel.id };
    }
  }
  // Reset any scenario using this provider
  for (const [sid, sc] of Object.entries(config.scenarios)) {
    if (sc.providerId === id) {
      config.scenarios[sid] = { enabled: sc.enabled };
    }
  }
  // Remove API key
  const keys = getLlmApiKeys();
  delete keys[id];
  localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(keys));
  setLlmConfig(config);
}

// Get runtime LLM prefs for a specific scenario
// This is what gets sent with API requests
export function getRuntimeLlmPrefs(scenarioId: string): RuntimeLlmPrefs {
  const config = getLlmConfig();
  const scenarioConfig = config.scenarios[scenarioId] || { enabled: true };

  // If scenario is disabled, return empty
  if (!scenarioConfig.enabled) return {};

  // Determine provider: scenario override > global default
  const providerId = scenarioConfig.providerId || config.globalDefault.providerId;
  const modelId = scenarioConfig.modelId || config.globalDefault.modelId;

  // Get API key if available
  const apiKey = getLlmApiKey(providerId);

  const prefs: RuntimeLlmPrefs = { providerId, modelId };
  if (apiKey) prefs.apiKey = apiKey;
  if (scenarioConfig.temperature !== undefined) prefs.temperature = scenarioConfig.temperature;
  if (scenarioConfig.maxTokens !== undefined) prefs.maxTokens = scenarioConfig.maxTokens;

  return prefs;
}

// Subscribe to config changes
export function subscribeLlmConfigChange(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

export function getCachedModels(providerId: string): LlmModelInfo[] | undefined {
  try {
    const raw = localStorage.getItem(MODELS_CACHE_KEY);
    if (!raw) return undefined;
    const cache = JSON.parse(raw) as Record<string, ModelsCacheEntry>;
    const entry = cache[providerId];
    if (!entry || Date.now() - entry.fetchedAt > MODELS_CACHE_TTL) return undefined;
    return entry.models;
  } catch {
    return undefined;
  }
}

function setCachedModels(providerId: string, models: LlmModelInfo[]): void {
  try {
    const raw = localStorage.getItem(MODELS_CACHE_KEY);
    const cache = raw ? (JSON.parse(raw) as Record<string, ModelsCacheEntry>) : {};
    cache[providerId] = { models, fetchedAt: Date.now() };
    localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota errors
  }
}

export async function fetchProviderModels(
  providerId: string,
  apiKey?: string,
): Promise<LlmModelInfo[]> {
  const provider = getPresetProvider(providerId);
  if (!provider?.modelsEndpoint) {
    return getModelsForProvider(providerId);
  }

  const cached = getCachedModels(providerId);
  if (cached) return cached;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    } else if (provider.envKey) {
      // Try env var as fallback (works on desktop)
      const envKey = import.meta.env[provider.envKey];
      if (envKey) headers.Authorization = `Bearer ${envKey}`;
    }
    if (provider.extraHeaders) {
      Object.assign(headers, provider.extraHeaders);
    }

    const response = await fetch(provider.modelsEndpoint, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    const fetchedModels: LlmModelInfo[] = (data.data || data.models || [])
      .map((m: any) => ({
        id: m.id || m.name,
        name: m.id || m.name,
        contextWindow: m.context_length || m.context_window,
      }))
      .filter((m: LlmModelInfo) => m.id);

    const presetModels = provider.defaultModels || [];
    const presetIds = new Set(presetModels.map((m) => m.id));
    const merged = [...presetModels];
    for (const m of fetchedModels) {
      if (!presetIds.has(m.id)) {
        merged.push(m);
      }
    }

    setCachedModels(providerId, merged);
    return merged;
  } catch {
    return getModelsForProvider(providerId);
  }
}

export function getModelsForProvider(providerId: string): LlmModelInfo[] {
  const cached = getCachedModels(providerId);
  if (cached) return cached;

  const provider = getProviderById(providerId);
  if (!provider) return [];
  if ('defaultModels' in provider) return provider.defaultModels;
  if ('models' in provider) return provider.models;
  return [];
}

export function notifyModelsFetched(providerId: string): void {
  window.dispatchEvent(
    new CustomEvent(CHANGE_EVENT, { detail: { modelsFetched: true, providerId } }),
  );
}

// Migration function (for future schema changes)
function migrateConfig(oldConfig: unknown): UnifiedLlmConfig {
  const defaults = createDefaultConfig();
  return {
    ...defaults,
    ...(oldConfig as Partial<UnifiedLlmConfig>),
    version: CONFIG_VERSION,
  };
}
