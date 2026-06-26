/**
 * Preset LLM provider registry.
 *
 * All providers are OpenAI-compatible (chat completions endpoint). Includes
 * local (Ollama), international (Groq, OpenRouter), and Chinese providers
 * (DeepSeek, 百炼/DashScope, 智谱/Zhipu). Config layer imports only from
 * `types/` per AGENTS.md dependency direction.
 */

import type { LlmPresetProvider } from '../types/llm-config';

export const PRESET_PROVIDERS: LlmPresetProvider[] = [
  {
    id: 'ollama',
    name: 'Ollama (本地)',
    protocol: 'openai-compatible',
    apiUrl: 'http://localhost:11434/v1/chat/completions',
    isLocal: true,
    defaultModels: [
      { id: 'llama3.1:8b', name: 'Llama 3.1 8B', contextWindow: 128000 },
      { id: 'qwen2.5:7b', name: 'Qwen 2.5 7B', contextWindow: 32768 },
      { id: 'qwen2.5:14b', name: 'Qwen 2.5 14B', contextWindow: 32768 },
    ],
    envKey: 'OLLAMA_API_KEY',
    envUrlKey: 'OLLAMA_API_URL',
    envModelKey: 'OLLAMA_MODEL',
    extraBody: { think: false },
    description: '本地运行的开源大模型推理服务，无需 API Key',
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai-compatible',
    apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
    signupUrl: 'https://console.groq.com/keys',
    isLocal: false,
    defaultModels: [
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', contextWindow: 128000 },
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', contextWindow: 128000 },
    ],
    envKey: 'GROQ_API_KEY',
    modelsEndpoint: 'https://api.groq.com/openai/v1/models',
    description: '超低延迟推理，免费额度 14400 请求/天',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai-compatible',
    apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
    signupUrl: 'https://openrouter.ai/keys',
    isLocal: false,
    defaultModels: [
      { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', contextWindow: 1000000 },
      { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro', contextWindow: 2000000 },
      { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet', contextWindow: 200000 },
    ],
    envKey: 'OPENROUTER_API_KEY',
    extraHeaders: { 'HTTP-Referer': 'https://worldmonitor.app', 'X-Title': 'World Monitor' },
    modelsEndpoint: 'https://openrouter.ai/api/v1/models',
    description: '多模型聚合平台，支持 100+ 模型，免费额度 50 请求/天',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai-compatible',
    apiUrl: 'https://api.deepseek.com/v1/chat/completions',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://platform.deepseek.com/api-docs',
    isLocal: false,
    defaultModels: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat (V3)', contextWindow: 64000 },
      {
        id: 'deepseek-reasoner',
        name: 'DeepSeek Reasoner (R1)',
        contextWindow: 64000,
        capabilities: ['reasoning'],
      },
    ],
    envKey: 'DEEPSEEK_API_KEY',
    modelsEndpoint: 'https://api.deepseek.com/v1/models',
    description: '国产高性能大模型，推理能力强，价格低',
  },
  {
    id: 'dashscope',
    name: '百炼 (阿里云)',
    protocol: 'openai-compatible',
    apiUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    signupUrl: 'https://bailian.console.aliyun.com/',
    docsUrl: 'https://help.aliyun.com/zh/dashscope/',
    isLocal: false,
    defaultModels: [
      { id: 'qwen-plus', name: 'Qwen Plus', contextWindow: 131072 },
      { id: 'qwen-turbo', name: 'Qwen Turbo', contextWindow: 1000000 },
      { id: 'qwen-max', name: 'Qwen Max', contextWindow: 32768 },
      { id: 'qwen-long', name: 'Qwen Long', contextWindow: 10000000 },
    ],
    envKey: 'DASHSCOPE_API_KEY',
    modelsEndpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models',
    description: '阿里云百炼平台，通义千问系列模型',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    protocol: 'openai-compatible',
    apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    signupUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    docsUrl: 'https://open.bigmodel.cn/dev/api',
    isLocal: false,
    defaultModels: [
      { id: 'glm-4-plus', name: 'GLM-4-Plus', contextWindow: 128000 },
      { id: 'glm-4-flash', name: 'GLM-4-Flash', contextWindow: 128000 },
      { id: 'glm-4-air', name: 'GLM-4-Air', contextWindow: 128000 },
      { id: 'glm-4-airx', name: 'GLM-4-AirX', contextWindow: 8000 },
    ],
    envKey: 'ZHIPU_API_KEY',
    modelsEndpoint: 'https://open.bigmodel.cn/api/paas/v4/models',
    description: '智谱 AI GLM 系列模型，国产领先大模型',
  },
];

// Helper functions

export function getPresetProvider(id: string): LlmPresetProvider | undefined {
  return PRESET_PROVIDERS.find((p) => p.id === id);
}

export function getPresetProviderByEnvKey(envKey: string): LlmPresetProvider | undefined {
  return PRESET_PROVIDERS.find((p) => p.envKey === envKey);
}

// Generate ID for custom provider
export function generateCustomProviderId(): string {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
