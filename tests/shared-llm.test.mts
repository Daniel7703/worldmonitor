import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  callLlm,
  getProviderCredentials,
  isValidProvider,
  parseRuntimeLlmHeaders,
  PROVIDER_CHAIN,
} from '../server/_shared/llm.ts';

const originalFetch = globalThis.fetch;
const originalGroqApiKey = process.env.GROQ_API_KEY;
const originalOpenRouterApiKey = process.env.OPENROUTER_API_KEY;
const originalOllamaApiUrl = process.env.OLLAMA_API_URL;
const originalOllamaApiKey = process.env.OLLAMA_API_KEY;
const originalOllamaModel = process.env.OLLAMA_MODEL;
const originalLlmApiUrl = process.env.LLM_API_URL;
const originalLlmApiKey = process.env.LLM_API_KEY;
const originalDeepseekApiKey = process.env.DEEPSEEK_API_KEY;
const originalDashscopeApiKey = process.env.DASHSCOPE_API_KEY;
const originalZhipuApiKey = process.env.ZHIPU_API_KEY;

afterEach(() => {
  globalThis.fetch = originalFetch;

  if (originalGroqApiKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalGroqApiKey;

  if (originalOpenRouterApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalOpenRouterApiKey;

  if (originalOllamaApiUrl === undefined) delete process.env.OLLAMA_API_URL;
  else process.env.OLLAMA_API_URL = originalOllamaApiUrl;

  if (originalOllamaApiKey === undefined) delete process.env.OLLAMA_API_KEY;
  else process.env.OLLAMA_API_KEY = originalOllamaApiKey;

  if (originalOllamaModel === undefined) delete process.env.OLLAMA_MODEL;
  else process.env.OLLAMA_MODEL = originalOllamaModel;

  if (originalLlmApiUrl === undefined) delete process.env.LLM_API_URL;
  else process.env.LLM_API_URL = originalLlmApiUrl;

  if (originalLlmApiKey === undefined) delete process.env.LLM_API_KEY;
  else process.env.LLM_API_KEY = originalLlmApiKey;

  if (originalDeepseekApiKey === undefined) delete process.env.DEEPSEEK_API_KEY;
  else process.env.DEEPSEEK_API_KEY = originalDeepseekApiKey;

  if (originalDashscopeApiKey === undefined) delete process.env.DASHSCOPE_API_KEY;
  else process.env.DASHSCOPE_API_KEY = originalDashscopeApiKey;

  if (originalZhipuApiKey === undefined) delete process.env.ZHIPU_API_KEY;
  else process.env.ZHIPU_API_KEY = originalZhipuApiKey;
});

describe('callLlm', () => {
  it('preserves the default provider order', async () => {
    process.env.GROQ_API_KEY = 'groq-test-key';
    process.env.OPENROUTER_API_KEY = 'or-test-key';
    delete process.env.OLLAMA_API_URL;
    delete process.env.LLM_API_URL;
    delete process.env.LLM_API_KEY;

    const postUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if ((init?.method || 'GET') === 'GET') {
        return new Response('', { status: 200 });
      }

      postUrls.push(url);
      if (url.includes('api.groq.com')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: 'groq response' } }],
          usage: { total_tokens: 42 },
        }), { status: 200 });
      }

      return new Response(JSON.stringify({
        choices: [{ message: { content: 'openrouter response' } }],
        usage: { total_tokens: 99 },
      }), { status: 200 });
    }) as typeof fetch;

    const result = await callLlm({
      messages: [{ role: 'user', content: 'Summarize the setup.' }],
    });

    assert.ok(result);
    assert.equal(result.provider, 'groq');
    assert.equal(result.model, 'llama-3.1-8b-instant');
    assert.deepEqual(postUrls.filter(url => url.includes('/chat/completions')), [
      'https://api.groq.com/openai/v1/chat/completions',
    ]);
  });

  it('supports explicitly bypassing groq with a stronger model override', async () => {
    process.env.GROQ_API_KEY = 'groq-test-key';
    process.env.OPENROUTER_API_KEY = 'or-test-key';
    delete process.env.OLLAMA_API_URL;
    delete process.env.LLM_API_URL;
    delete process.env.LLM_API_KEY;

    const postBodies: Array<{ url: string; body: Record<string, unknown> }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if ((init?.method || 'GET') === 'GET') {
        return new Response('', { status: 200 });
      }

      const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      postBodies.push({ url, body });

      if (url.includes('api.groq.com')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: 'groq response' } }],
          usage: { total_tokens: 12 },
        }), { status: 200 });
      }

      return new Response(JSON.stringify({
        choices: [{ message: { content: 'openrouter response' } }],
        usage: { total_tokens: 64 },
      }), { status: 200 });
    }) as typeof fetch;

    const result = await callLlm({
      messages: [{ role: 'user', content: 'Use the better model.' }],
      providerOrder: ['openrouter'],
      modelOverrides: {
        openrouter: 'google/gemini-2.5-pro',
      },
    });

    assert.ok(result);
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.model, 'google/gemini-2.5-pro');
    assert.equal(postBodies.length, 1);
    assert.equal(postBodies[0]?.url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(postBodies[0]?.body.model, 'google/gemini-2.5-pro');
  });

  it('falls back within an explicit provider order when the upper model fails', async () => {
    process.env.GROQ_API_KEY = 'groq-test-key';
    process.env.OPENROUTER_API_KEY = 'or-test-key';
    delete process.env.OLLAMA_API_URL;
    delete process.env.LLM_API_URL;
    delete process.env.LLM_API_KEY;

    const postUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if ((init?.method || 'GET') === 'GET') {
        return new Response('', { status: 200 });
      }

      postUrls.push(url);
      if (url.includes('openrouter.ai')) {
        return new Response('upstream error', { status: 503 });
      }

      return new Response(JSON.stringify({
        choices: [{ message: { content: 'groq fallback response' } }],
        usage: { total_tokens: 21 },
      }), { status: 200 });
    }) as typeof fetch;

    const result = await callLlm({
      messages: [{ role: 'user', content: 'Try the stronger model first.' }],
      providerOrder: ['openrouter', 'groq'],
      modelOverrides: {
        openrouter: 'google/gemini-2.5-pro',
      },
    });

    assert.ok(result);
    assert.equal(result.provider, 'groq');
    assert.equal(result.model, 'llama-3.1-8b-instant');
    assert.deepEqual(postUrls.filter(url => url.includes('/chat/completions')), [
      'https://openrouter.ai/api/v1/chat/completions',
      'https://api.groq.com/openai/v1/chat/completions',
    ]);
  });
});

describe('getProviderCredentials — deepseek', () => {
  it('returns null when DEEPSEEK_API_KEY is not set', () => {
    delete process.env.DEEPSEEK_API_KEY;
    const creds = getProviderCredentials('deepseek');
    assert.equal(creds, null);
  });

  it('returns correct credentials when DEEPSEEK_API_KEY is set', () => {
    process.env.DEEPSEEK_API_KEY = 'ds-test-key';
    const creds = getProviderCredentials('deepseek');
    assert.ok(creds);
    assert.equal(creds.apiUrl, 'https://api.deepseek.com/v1/chat/completions');
    assert.equal(creds.model, 'deepseek-chat');
    assert.equal(creds.headers.Authorization, 'Bearer ds-test-key');
  });

  it('runtime apiKey override takes precedence over env var', () => {
    process.env.DEEPSEEK_API_KEY = 'env-key';
    const creds = getProviderCredentials('deepseek', { apiKey: 'override-key' });
    assert.ok(creds);
    assert.equal(creds.headers.Authorization, 'Bearer override-key');
  });

  it('runtime model override takes precedence over default', () => {
    process.env.DEEPSEEK_API_KEY = 'ds-test-key';
    const creds = getProviderCredentials('deepseek', { model: 'deepseek-coder' });
    assert.ok(creds);
    assert.equal(creds.model, 'deepseek-coder');
  });
});

describe('getProviderCredentials — dashscope', () => {
  it('returns null when DASHSCOPE_API_KEY is not set', () => {
    delete process.env.DASHSCOPE_API_KEY;
    const creds = getProviderCredentials('dashscope');
    assert.equal(creds, null);
  });

  it('returns correct credentials when DASHSCOPE_API_KEY is set', () => {
    process.env.DASHSCOPE_API_KEY = 'dash-test-key';
    const creds = getProviderCredentials('dashscope');
    assert.ok(creds);
    assert.equal(creds.apiUrl, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
    assert.equal(creds.model, 'qwen-plus');
    assert.equal(creds.headers.Authorization, 'Bearer dash-test-key');
  });

  it('runtime apiKey override takes precedence over env var', () => {
    process.env.DASHSCOPE_API_KEY = 'env-key';
    const creds = getProviderCredentials('dashscope', { apiKey: 'override-key' });
    assert.ok(creds);
    assert.equal(creds.headers.Authorization, 'Bearer override-key');
  });

  it('runtime model override takes precedence over default', () => {
    process.env.DASHSCOPE_API_KEY = 'dash-test-key';
    const creds = getProviderCredentials('dashscope', { model: 'qwen-max' });
    assert.ok(creds);
    assert.equal(creds.model, 'qwen-max');
  });
});

describe('getProviderCredentials — zhipu', () => {
  it('returns null when ZHIPU_API_KEY is not set', () => {
    delete process.env.ZHIPU_API_KEY;
    const creds = getProviderCredentials('zhipu');
    assert.equal(creds, null);
  });

  it('returns correct credentials when ZHIPU_API_KEY is set', () => {
    process.env.ZHIPU_API_KEY = 'zhipu-test-key';
    const creds = getProviderCredentials('zhipu');
    assert.ok(creds);
    assert.equal(creds.apiUrl, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    assert.equal(creds.model, 'glm-4-plus');
    assert.equal(creds.headers.Authorization, 'Bearer zhipu-test-key');
  });

  it('runtime apiKey override takes precedence over env var', () => {
    process.env.ZHIPU_API_KEY = 'env-key';
    const creds = getProviderCredentials('zhipu', { apiKey: 'override-key' });
    assert.ok(creds);
    assert.equal(creds.headers.Authorization, 'Bearer override-key');
  });

  it('runtime model override takes precedence over default', () => {
    process.env.ZHIPU_API_KEY = 'zhipu-test-key';
    const creds = getProviderCredentials('zhipu', { model: 'glm-4' });
    assert.ok(creds);
    assert.equal(creds.model, 'glm-4');
  });
});

describe('getProviderCredentials — runtime overrides for existing providers', () => {
  it('groq uses override apiKey instead of env var', () => {
    process.env.GROQ_API_KEY = 'env-key';
    const creds = getProviderCredentials('groq', { apiKey: 'override-key' });
    assert.ok(creds);
    assert.equal(creds.headers.Authorization, 'Bearer override-key');
  });

  it('groq uses override model instead of default', () => {
    process.env.GROQ_API_KEY = 'groq-test-key';
    const creds = getProviderCredentials('groq', { model: 'custom-model' });
    assert.ok(creds);
    assert.equal(creds.model, 'custom-model');
  });

  it('ollama sets Authorization header with override apiKey', () => {
    process.env.OLLAMA_API_URL = 'http://localhost:11434';
    delete process.env.OLLAMA_API_KEY;
    const creds = getProviderCredentials('ollama', { apiKey: 'override-key' });
    assert.ok(creds);
    assert.equal(creds.headers.Authorization, 'Bearer override-key');
  });
});

describe('parseRuntimeLlmHeaders', () => {
  it('returns overrides when all three headers are set', () => {
    const headers = new Headers();
    headers.set('x-llm-provider', 'groq');
    headers.set('x-llm-model', 'llama-3.1-8b-instant');
    headers.set('x-llm-api-key', 'runtime-key');
    const result = parseRuntimeLlmHeaders(headers);
    assert.ok(result);
    assert.equal(result.apiKey, 'runtime-key');
    assert.equal(result.model, 'llama-3.1-8b-instant');
  });

  it('returns overrides when only x-llm-api-key is set', () => {
    const headers = new Headers();
    headers.set('x-llm-api-key', 'runtime-key');
    const result = parseRuntimeLlmHeaders(headers);
    assert.ok(result);
    assert.equal(result.apiKey, 'runtime-key');
    assert.equal(result.model, undefined);
  });

  it('returns undefined when no headers are set', () => {
    const headers = new Headers();
    const result = parseRuntimeLlmHeaders(headers);
    assert.equal(result, undefined);
  });

  it('reads providerId from x-llm-provider but does not include it in return value', () => {
    const headers = new Headers();
    headers.set('x-llm-provider', 'deepseek');
    const result = parseRuntimeLlmHeaders(headers);
    assert.ok(result);
    assert.equal('providerId' in result, false);
    assert.equal('apiKey' in result, false);
    assert.equal('model' in result, false);
  });
});

describe('isValidProvider', () => {
  it('returns true for all 7 valid provider names', () => {
    assert.equal(isValidProvider('ollama'), true);
    assert.equal(isValidProvider('groq'), true);
    assert.equal(isValidProvider('openrouter'), true);
    assert.equal(isValidProvider('deepseek'), true);
    assert.equal(isValidProvider('dashscope'), true);
    assert.equal(isValidProvider('zhipu'), true);
    assert.equal(isValidProvider('generic'), true);
  });

  it('returns false for invalid provider names', () => {
    assert.equal(isValidProvider('openai'), false);
    assert.equal(isValidProvider('anthropic'), false);
    assert.equal(isValidProvider('claude'), false);
    assert.equal(isValidProvider(''), false);
  });
});

describe('PROVIDER_CHAIN', () => {
  it('includes all 7 providers in the correct order', () => {
    assert.deepEqual([...PROVIDER_CHAIN], [
      'ollama',
      'groq',
      'openrouter',
      'deepseek',
      'dashscope',
      'zhipu',
      'generic',
    ]);
  });
});
