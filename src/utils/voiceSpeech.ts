import { VoiceSpeechCallbacks, VoiceSpeechController } from '../types/voice';

const UNSUPPORTED_MESSAGE = '当前端暂不支持直接语音识别，可使用输入法语音听写或直接输入文字。';

export function isSpeechRecognitionSupported(): boolean {
  return false;
}

export function startVoiceRecognition(callbacks: VoiceSpeechCallbacks): VoiceSpeechController {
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
