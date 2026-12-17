import * as db from './db';
import { VoiceAiConfig, VoiceAiPreset } from '../types/voice';

/**
 * Intentionally does NOT start with `ledger.` (mirroring `privacy.lock.v1`)
 * so `exportToJSON()` never includes user API keys in backup files.
 */
export const VOICE_AI_CONFIG_KEY = 'voice.ai.config.v1';

export const DEFAULT_VOICE_AI_CONFIG: VoiceAiConfig = {
  enabled: false,
  baseUrl: '',
  apiKey: '',
  model: '',
};

export const VOICE_AI_PRESETS: VoiceAiPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hint: '性价比高，中文口语解析准确',
  },
  {
    id: 'qwen',
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    hint: '阿里云百炼兼容接口，国内访问稳定',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: '通用稳定，适合中英混合消费场景',
  },
  {
    id: 'ollama',
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    hint: '本地运行，无需 API Key',
  },
];

export function normalizeBaseUrl(url: string): string {
  return url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/+$/, '');
}

function isLocalEndpoint(baseUrl: string): boolean {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(normalized);
  }
}

export function readVoiceAiConfig(): VoiceAiConfig {
  try {
    const raw = db.getSetting(VOICE_AI_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_VOICE_AI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<Record<keyof VoiceAiConfig, unknown>>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_VOICE_AI_CONFIG };
    }
    return {
      enabled: parsed.enabled === true,
      baseUrl: typeof parsed.baseUrl === 'string' ? normalizeBaseUrl(parsed.baseUrl) : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' ? parsed.model.trim() : '',
    };
  } catch {
    return { ...DEFAULT_VOICE_AI_CONFIG };
  }
}

export function saveVoiceAiConfig(patch: Partial<VoiceAiConfig>): VoiceAiConfig {
  const current = readVoiceAiConfig();
  const next: VoiceAiConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    baseUrl: typeof patch.baseUrl === 'string' ? normalizeBaseUrl(patch.baseUrl) : current.baseUrl,
    apiKey: typeof patch.apiKey === 'string' ? patch.apiKey.trim() : current.apiKey,
    model: typeof patch.model === 'string' ? patch.model.trim() : current.model,
  };
  db.setSetting(VOICE_AI_CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function clearVoiceAiConfig(): void {
  db.setSetting(VOICE_AI_CONFIG_KEY, '');
}

export function isVoiceAiReady(config: VoiceAiConfig = readVoiceAiConfig()): boolean {
  if (!config.enabled) return false;
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const model = config.model.trim();
  if (!baseUrl || !model) return false;
  return Boolean(config.apiKey.trim()) || isLocalEndpoint(baseUrl);
}
