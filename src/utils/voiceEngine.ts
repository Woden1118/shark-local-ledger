import {
  VoiceAiConfig,
  VoiceEngineResult,
  VoiceParseContext,
  VoiceParseResult,
} from '../types/voice';
import { isVoiceAiReady, readVoiceAiConfig } from '../database/voiceAiConfig';
import { parseVoiceWithAi } from './voiceAiParser';
import { parseVoiceLocal } from './voiceSemanticParser';

const AI_FALLBACK_NOTICE = 'AI 增强连接失败，已自动使用本地语义解析';

export interface VoiceSmartParseOptions {
  signal?: AbortSignal;
  forceLocal?: boolean;
  config?: VoiceAiConfig;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function parseVoiceTextLocal(
  rawText: string,
  context: VoiceParseContext
): VoiceParseResult {
  return parseVoiceLocal(rawText, context);
}

export async function parseVoiceTextSmart(
  rawText: string,
  context: VoiceParseContext,
  options?: VoiceSmartParseOptions
): Promise<VoiceEngineResult> {
  const trimmed = rawText.trim();
  const localResult = parseVoiceLocal(trimmed, context);
  if (!trimmed) {
    return {
      result: localResult,
      usedAi: false,
    };
  }

  const config = options?.config ?? readVoiceAiConfig();
  if (options?.forceLocal || !isVoiceAiReady(config)) {
    return {
      result: localResult,
      usedAi: false,
    };
  }

  try {
    const aiResult = await parseVoiceWithAi(trimmed, context, config, options?.signal);
    if (aiResult.items.length > 0) {
      return {
        result: aiResult,
        usedAi: true,
      };
    }
    return {
      result: localResult,
      usedAi: false,
      fallbackNotice: AI_FALLBACK_NOTICE,
    };
  } catch (error) {
    if (isAbortError(error) || options?.signal?.aborted) {
      throw error;
    }
    return {
      result: localResult,
      usedAi: false,
      fallbackNotice: AI_FALLBACK_NOTICE,
    };
  }
}
