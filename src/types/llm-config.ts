/**
 * Unified LLM configuration type definitions.
 *
 * Types-only module — zero internal imports per AGENTS.md `types/` convention.
 * These types underpin the preset provider registry, scenario registry, and
 * the localStorage-backed config service that together form the unified LLM
 * configuration layer for WorldMonitor.
 */

// Provider protocol - all OpenAI-compatible for now
export type LlmProviderProtocol = 'openai-compatible';

// Model info for a provider's available models
export interface LlmModelInfo {
  id: string; // Model identifier (e.g. 'deepseek-chat')
  name: string; // Display name (e.g. 'DeepSeek Chat')
  contextWindow?: number;
  capabilities?: string[]; // ['chat', 'reasoning', 'streaming']
}

// Preset provider definition (built-in)
export interface LlmPresetProvider {
  id: string; // 'ollama' | 'groq' | 'openrouter' | 'deepseek' | 'dashscope' | 'zhipu' | 'openai'
  name: string; // Display name (Chinese OK)
  protocol: LlmProviderProtocol;
  apiUrl: string; // Full chat completions URL
  signupUrl?: string; // Where to get API key
  docsUrl?: string; // API documentation URL
  isLocal: boolean; // true for Ollama
  defaultModels: LlmModelInfo[];
  envKey?: string; // Associated env var name (e.g. 'GROQ_API_KEY')
  envUrlKey?: string; // URL env var (for ollama: 'OLLAMA_API_URL')
  envModelKey?: string; // Model env var (for ollama: 'OLLAMA_MODEL')
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
  description?: string;
  modelsEndpoint?: string; // URL to fetch available models via GET (OpenAI-compatible /v1/models format)
}

// Custom user-defined provider
export interface LlmCustomProvider {
  id: string; // Unique ID (e.g. 'custom-1700000000')
  name: string; // User-defined name
  protocol: LlmProviderProtocol;
  apiUrl: string; // User-provided API URL (full chat completions endpoint)
  models: LlmModelInfo[]; // User-defined models (at least one required)
  isLocal: boolean;
  description?: string;
}

// Union type for any provider entry
export type LlmProviderEntry = LlmPresetProvider | LlmCustomProvider;

// Scenario category
export type LlmScenarioCategory = 'runtime' | 'cron' | 'browser' | 'anthropic';

// Scenario default profile
export type LlmScenarioProfile = 'tool' | 'reasoning' | 'general';

// Scenario info (static definition)
export interface LlmScenarioInfo {
  id: string; // e.g. 'summarize-article'
  name: string; // Display name (Chinese)
  description: string; // What this scenario does
  category: LlmScenarioCategory;
  defaultProfile: LlmScenarioProfile;
  userConfigurable: boolean; // false for cron/anthropic scenarios
}

// Per-scenario config (user-set)
export interface LlmScenarioConfig {
  enabled: boolean; // Whether LLM is used for this scenario
  providerId?: string; // Override provider (null/undefined = use global default)
  modelId?: string; // Override model
  temperature?: number;
  maxTokens?: number;
}

// API key entry (stored separately from config for security)
export interface LlmApiKeyEntry {
  providerId: string;
  apiKey: string; // Plaintext in localStorage (same security level as existing wm-* keys)
  lastValidated?: number; // Timestamp of last validation
}

// The unified config stored in localStorage
export interface UnifiedLlmConfig {
  version: number; // Schema version (start at 1)
  globalDefault: {
    providerId: string; // Which provider to use by default
    modelId: string; // Which model to use by default
  };
  scenarios: Record<string, LlmScenarioConfig>; // Keyed by scenario id
  customProviders: LlmCustomProvider[];
}

// Runtime LLM preferences sent with API requests
export interface RuntimeLlmPrefs {
  providerId?: string;
  modelId?: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
}
