import {
  VoiceSpeechCallbacks,
  VoiceSpeechController,
  VoiceSpeechError,
} from '../types/voice';

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface SpeechRecognitionWindow {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

const UNSUPPORTED_MESSAGE = '当前浏览器不支持直接语音识别，可使用键盘语音输入或直接输入文字。';
const STOP_FALLBACK_TIMEOUT_MS = 2500;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as SpeechRecognitionWindow;
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === 'function' ? ctor : null;
}

function mapSpeechError(errorCode: string): VoiceSpeechError {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        code: 'permission_denied',
        message: '未获得麦克风权限，请在浏览器地址栏允许麦克风访问，或直接输入文字记账。',
      };
    case 'no-speech':
      return {
        code: 'no_speech',
        message: '没有听到说话声音，请靠近麦克风重试。',
      };
    case 'audio-capture':
      return {
        code: 'audio_capture',
        message: '未检测到可用的麦克风设备，请检查设备连接。',
      };
    case 'network':
      return {
        code: 'network',
        message: '浏览器语音服务暂时不可用（离线或网络受限），可改用键盘听写或文字输入，本地语义解析仍可离线使用。',
      };
    case 'aborted':
      return {
        code: 'aborted',
        message: '',
      };
    default:
      return {
        code: 'unknown',
        message: '语音识别出现异常，请重试或改为文字输入。',
      };
  }
}

function joinTranscriptSegments(segments: string[]): string {
  let result = '';
  for (const raw of segments) {
    const segment = raw.trim();
    if (!segment) continue;
    if (!result) {
      result = segment;
      continue;
    }
    const prevChar = result[result.length - 1];
    const nextChar = segment[0];
    const needsSpace = /[0-9A-Za-z.]/.test(prevChar) && /[0-9A-Za-z.]/.test(nextChar);
    result += needsSpace ? ` ${segment}` : segment;
  }
  return result;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function startVoiceRecognition(callbacks: VoiceSpeechCallbacks): VoiceSpeechController {
  const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
  if (!SpeechRecognitionCtor) {
    callbacks.onError?.({
      code: 'unsupported',
      message: UNSUPPORTED_MESSAGE,
    });
    callbacks.onEnd?.();
    return {
      stop: () => {},
      abort: () => {},
    };
  }

  let recognition: SpeechRecognitionInstance;
  try {
    recognition = new SpeechRecognitionCtor();
  } catch {
    callbacks.onError?.({
      code: 'unknown',
      message: '语音识别出现异常，请重试或改为文字输入。',
    });
    callbacks.onEnd?.();
    return {
      stop: () => {},
      abort: () => {},
    };
  }

  recognition.lang = 'zh-CN';
  recognition.interimResults = true;
  recognition.continuous = true;
  recognition.maxAlternatives = 1;

  let ended = false;
  let stoppedByUser = false;
  let abortedByUser = false;
  let stopFallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const clearStopTimer = () => {
    if (stopFallbackTimer !== null) {
      clearTimeout(stopFallbackTimer);
      stopFallbackTimer = null;
    }
  };

  const detachHandlers = () => {
    recognition.onstart = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
  };

  const finish = () => {
    if (ended) return;
    ended = true;
    clearStopTimer();
    detachHandlers();
    callbacks.onEnd?.();
  };

  recognition.onstart = () => {
    if (ended) return;
    callbacks.onStart?.();
  };

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    if (ended) return;
    const finalSegments: string[] = [];
    const interimSegments: string[] = [];
    const results = event.results;

    for (let i = 0; i < results.length; i += 1) {
      const result = results[i];
      if (!result || result.length === 0) continue;
      const alternative = result[0];
      const text = typeof alternative?.transcript === 'string' ? alternative.transcript : '';
      if (!text.trim()) continue;
      if (result.isFinal) {
        finalSegments.push(text);
      } else {
        interimSegments.push(text);
      }
    }

    const finalText = joinTranscriptSegments(finalSegments);
    const interimTranscript = joinTranscriptSegments(interimSegments);
    const isFinal = interimTranscript.length === 0 && finalSegments.length > 0;

    callbacks.onResult?.({
      transcript: finalText,
      interimTranscript,
      isFinal,
    });
  };

  recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
    if (ended || abortedByUser) return;
    const mapped = mapSpeechError(typeof event?.error === 'string' ? event.error : 'unknown');
    if (mapped.code === 'aborted' && stoppedByUser) {
      return;
    }
    callbacks.onError?.(mapped);
  };

  recognition.onend = () => {
    finish();
  };

  try {
    recognition.start();
  } catch (error) {
    const errorName =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    const mapped =
      errorName === 'NotAllowedError' || errorName === 'SecurityError'
        ? mapSpeechError('not-allowed')
        : mapSpeechError('unknown');
    callbacks.onError?.(mapped);
    finish();
  }

  return {
    stop: () => {
      if (ended || stoppedByUser || abortedByUser) return;
      stoppedByUser = true;
      stopFallbackTimer = setTimeout(() => {
        finish();
      }, STOP_FALLBACK_TIMEOUT_MS);
      try {
        recognition.stop();
      } catch {
        finish();
      }
    },
    abort: () => {
      if (ended || abortedByUser) return;
      abortedByUser = true;
      detachHandlers();
      try {
        recognition.abort();
      } catch {
        // Ignore browser abort errors when recognition is already inactive.
      }
      finish();
    },
  };
}
