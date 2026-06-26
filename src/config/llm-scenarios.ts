/**
 * LLM scenario registry.
 *
 * Static definitions of every LLM call site in WorldMonitor, grouped by
 * category (runtime / cron / browser / anthropic). Only `runtime` scenarios
 * are user-configurable; cron/anthropic scenarios run server-side without
 * user context. Config layer imports only from `types/` per AGENTS.md.
 */

import type { LlmScenarioInfo } from '../types/llm-config';

export const LLM_SCENARIOS: LlmScenarioInfo[] = [
  // Runtime (Edge Function) - user configurable
  {
    id: 'summarize-article',
    name: '新闻摘要',
    description: '文章内容摘要生成',
    category: 'runtime',
    defaultProfile: 'general',
    userConfigurable: true,
  },
  {
    id: 'classify-event',
    name: '事件分类',
    description: '新闻事件自动分类',
    category: 'runtime',
    defaultProfile: 'general',
    userConfigurable: true,
  },
  {
    id: 'get-country-intel-brief',
    name: '国家情报简报',
    description: '国家级情报简报生成',
    category: 'runtime',
    defaultProfile: 'general',
    userConfigurable: true,
  },
  {
    id: 'analyze-stock',
    name: '股票分析',
    description: '股票技术面分析',
    category: 'runtime',
    defaultProfile: 'general',
    userConfigurable: true,
  },
  {
    id: 'deduct-situation',
    name: '态势推演',
    description: '多事件态势推演分析',
    category: 'runtime',
    defaultProfile: 'reasoning',
    userConfigurable: true,
  },
  {
    id: 'chat-analyst',
    name: 'AI 分析师对话',
    description: 'Pro 流式分析师对话',
    category: 'runtime',
    defaultProfile: 'reasoning',
    userConfigurable: true,
  },
  {
    id: 'brief-why-matters',
    name: '简报"为何重要"',
    description: 'Brief 富化"为何重要"内容',
    category: 'runtime',
    defaultProfile: 'reasoning',
    userConfigurable: true,
  },
  // Cron (Railway) - NOT user configurable (no user context)
  {
    id: 'seed-insights',
    name: '洞察种子',
    description: '定时洞察生成 (服务端)',
    category: 'cron',
    defaultProfile: 'general',
    userConfigurable: false,
  },
  {
    id: 'regional-narrative',
    name: '区域快照叙事',
    description: '区域新闻叙事生成 (服务端)',
    category: 'cron',
    defaultProfile: 'reasoning',
    userConfigurable: false,
  },
  {
    id: 'regional-weekly-brief',
    name: '区域周报',
    description: '区域周报复盘 (服务端)',
    category: 'cron',
    defaultProfile: 'reasoning',
    userConfigurable: false,
  },
  {
    id: 'seed-forecasts',
    name: '预测种子',
    description: '事件预测生成 (服务端)',
    category: 'cron',
    defaultProfile: 'reasoning',
    userConfigurable: false,
  },
  {
    id: 'news-classification',
    name: '新闻分类(relay)',
    description: 'Relay 新闻分类 (服务端)',
    category: 'cron',
    defaultProfile: 'general',
    userConfigurable: false,
  },
  {
    id: 'digest-notifications',
    name: '摘要通知',
    description: '摘要推送通知 (服务端)',
    category: 'cron',
    defaultProfile: 'general',
    userConfigurable: false,
  },
  {
    id: 'notification-impact',
    name: '通知影响评估',
    description: '推送影响评估 (服务端)',
    category: 'cron',
    defaultProfile: 'general',
    userConfigurable: false,
  },
  {
    id: 'brief-enrichment',
    name: 'Brief LLM 富化',
    description: 'Brief 编辑口吻富化 (服务端)',
    category: 'cron',
    defaultProfile: 'reasoning',
    userConfigurable: false,
  },
  // Anthropic SDK - separate path
  {
    id: 'widget-builder',
    name: 'Widget 构建器',
    description: 'Pro Widget 可视化构建 (Anthropic)',
    category: 'anthropic',
    defaultProfile: 'reasoning',
    userConfigurable: false,
  },
  {
    id: 'locale-translation',
    name: '多语言翻译',
    description: 'i18n 翻译 (Anthropic)',
    category: 'anthropic',
    defaultProfile: 'general',
    userConfigurable: false,
  },
  // Browser
  {
    id: 'browser-ml',
    name: '浏览器端 ML',
    description: '本地 Transformers.js 推理 (无需 API)',
    category: 'browser',
    defaultProfile: 'general',
    userConfigurable: false,
  },
];

export function getScenario(id: string): LlmScenarioInfo | undefined {
  return LLM_SCENARIOS.find((s) => s.id === id);
}

export function getRuntimeScenarios(): LlmScenarioInfo[] {
  return LLM_SCENARIOS.filter((s) => s.category === 'runtime' && s.userConfigurable);
}
