import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Transaction, TransactionType } from '../../types';
import {
  VoiceAiConfig,
  VoiceDraftItem,
  VoiceParseContext,
  VoiceParseSource,
  VoiceSpeechController,
  VoiceSpeechStatus,
} from '../../types/voice';
import { Colors, IconSizes, Layout, Typography } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { Alert } from '../common/AppDialog';
import { localDateString } from '../../utils/calendar';
import {
  DEFAULT_PREFERENCES,
  billingMonthForDate,
  cleanTags,
  isLedgerDate,
} from '../../utils/advanced';
import { fromCents, toCents } from '../../database/money';
import {
  isSpeechRecognitionSupported,
  startVoiceRecognition,
} from '../../utils/voiceSpeech';
import {
  parseVoiceTextLocal,
  parseVoiceTextSmart,
} from '../../utils/voiceEngine';
import { createEmptyVoiceDraft } from '../../utils/voiceSemanticParser';
import { isVoiceAiReady, readVoiceAiConfig } from '../../database/voiceAiConfig';
import { VoiceDraftCard } from './VoiceDraftCard';
import { VoiceAiSettingsSheet } from './VoiceAiSettingsSheet';
import { VoiceWaveIcon } from './VoiceWaveIcon';

export interface VoiceBookkeepingModalProps {
  visible: boolean;
  onClose: () => void;
}

type BottomInputMode = 'voice' | 'text';

interface WebPointerEventLike {
  pointerId?: number;
  clientY?: number;
  button?: number;
  preventDefault?: () => void;
  nativeEvent?: {
    pointerId?: number;
    clientY?: number;
    button?: number;
  };
  currentTarget?: {
    setPointerCapture?: (pointerId: number) => void;
    releasePointerCapture?: (pointerId: number) => void;
  };
}

function readPointerMeta(rawEvent: unknown): {
  pointerId: number | null;
  clientY: number;
  button: number | undefined;
  event: WebPointerEventLike;
} {
  const event = (rawEvent ?? {}) as WebPointerEventLike;
  const nativeEv = event.nativeEvent;
  const pointerId =
    typeof event.pointerId === 'number'
      ? event.pointerId
      : typeof nativeEv?.pointerId === 'number'
        ? nativeEv.pointerId
        : null;
  const clientY =
    typeof event.clientY === 'number'
      ? event.clientY
      : typeof nativeEv?.clientY === 'number'
        ? nativeEv.clientY
        : 0;
  const button =
    typeof event.button === 'number' ? event.button : nativeEv?.button;
  return { pointerId, clientY, button, event };
}

const VOICE_EXAMPLES = [
  '早饭煎饼果子12块5',
  '昨天和朋友AA聚餐300三个人',
  '打车35，给猫买猫粮大概一百多',
  '发工资八千五',
] as const;

const DEBOUNCE_MS = 220;
const CANCEL_SLIDE_DISTANCE = 64;
const MIN_HOLD_DURATION_MS = 220;

function softHexTint(hex: string, alphaHex: string): string {
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return `${hex}${alphaHex}`;
  }
  return Colors.primaryYellowLight;
}

function joinSpeechSegments(base: string, addition: string): string {
  const cleanBase = base.trim();
  const cleanAdd = addition.trim();
  if (!cleanBase) return cleanAdd;
  if (!cleanAdd) return cleanBase;
  const separator = /[，,。！？；;、\s]$/.test(cleanBase) ? '' : '，';
  return `${cleanBase}${separator}${cleanAdd}`;
}

export const VoiceBookkeepingModal: React.FC<VoiceBookkeepingModalProps> = ({
  visible,
  onClose,
}) => {
  const requestCloseRef = useRef<() => void>(onClose);

  useEffect(() => {
    if (!visible) {
      requestCloseRef.current = onClose;
    }
  }, [visible, onClose]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => requestCloseRef.current()}
    >
      {visible ? (
        <VoiceBookkeepingContent
          onClose={onClose}
          requestCloseRef={requestCloseRef}
        />
      ) : null}
    </Modal>
  );
};

interface VoiceBookkeepingContentProps {
  onClose: () => void;
  requestCloseRef: React.MutableRefObject<() => void>;
}

const VoiceBookkeepingContent: React.FC<VoiceBookkeepingContentProps> = ({
  onClose,
  requestCloseRef,
}) => {
  const {
    categories,
    recentTransactions,
    templates,
    activeBookId,
    preferences = DEFAULT_PREFERENCES,
    money,
    addBatchTransactions,
    setCurrentYearMonth,
    triggerHaptic,
  } = useBookkeeping();

  const insets = useSafeAreaInsets();
  const accent = preferences?.accent || Colors.primaryYellow;

  const [speechSupported, setSpeechSupported] = useState<boolean>(() =>
    isSpeechRecognitionSupported()
  );
  const [inputMode, setInputMode] = useState<BottomInputMode>('voice');
  const [aiReady, setAiReady] = useState<boolean>(() => isVoiceAiReady(readVoiceAiConfig()));
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const [speechStatus, setSpeechStatus] = useState<VoiceSpeechStatus>('idle');
  const [holding, setHolding] = useState<boolean>(false);
  const [cancelZone, setCancelZone] = useState<boolean>(false);
  const [holdHint, setHoldHint] = useState<string>('');
  const [holdBaseTranscript, setHoldBaseTranscript] = useState<string>('');
  const [transcript, setTranscript] = useState<string>('');
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [speechError, setSpeechError] = useState<string>('');

  const [drafts, setDrafts] = useState<VoiceDraftItem[]>([]);
  const [parseSource, setParseSource] = useState<VoiceParseSource>('local');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [fallbackNotice, setFallbackNotice] = useState<string>('');
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState<boolean>(false);

  const inputRef = useRef<TextInput>(null);
  const mountedRef = useRef<boolean>(true);
  const speechControllerRef = useRef<VoiceSpeechController | null>(null);
  const intentionalAbortRef = useRef<boolean>(false);
  const baseTranscriptRef = useRef<string>('');
  const latestFinalTranscriptRef = useRef<string>('');
  const latestInterimRef = useRef<string>('');

  const holdingRef = useRef<boolean>(false);
  const cancelZoneRef = useRef<boolean>(false);
  const holdStartYRef = useRef<number>(0);
  const holdStartAtRef = useRef<number>(0);
  const activePointerIdRef = useRef<number | null>(null);
  const holdHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const aiAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parseSeqRef = useRef<number>(0);
  const userEditedDraftsRef = useRef<boolean>(false);
  const lastParsedKeyRef = useRef<string>('');

  const contextDataRef = useRef({ categories, recentTransactions, templates });
  useEffect(() => {
    contextDataRef.current = { categories, recentTransactions, templates };
  }, [categories, recentTransactions, templates]);

  const [pulseAnim] = useState(() => new Animated.Value(0));
  const listening = speechStatus === 'listening' || speechStatus === 'starting';

  const flashHoldHint = useCallback((message: string) => {
    if (holdHintTimerRef.current) {
      clearTimeout(holdHintTimerRef.current);
      holdHintTimerRef.current = null;
    }
    setHoldHint(message);
    if (message) {
      holdHintTimerRef.current = setTimeout(() => {
        holdHintTimerRef.current = null;
        if (mountedRef.current) setHoldHint('');
      }, 2400);
    }
  }, []);

  // Pulsing halo animation while holding / listening
  useEffect(() => {
    if (!holding && !listening) {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 760,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 760,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    animation.start();

    return () => {
      animation.stop();
      pulseAnim.setValue(0);
    };
  }, [holding, listening, pulseAnim]);

  const resetHoldState = useCallback(() => {
    holdingRef.current = false;
    cancelZoneRef.current = false;
    activePointerIdRef.current = null;
    setHolding(false);
    setCancelZone(false);
  }, []);

  const stopSpeechSilently = useCallback((abort = true) => {
    const controller = speechControllerRef.current;
    speechControllerRef.current = null;
    if (controller) {
      intentionalAbortRef.current = true;
      try {
        if (abort) {
          controller.abort();
        } else {
          controller.stop();
        }
      } catch {
        // Ignore platform stop errors during cleanup
      }
    }
  }, []);

  const cleanupAsyncResources = useCallback(() => {
    resetHoldState();
    stopSpeechSilently(true);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (holdHintTimerRef.current) {
      clearTimeout(holdHintTimerRef.current);
      holdHintTimerRef.current = null;
    }
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    parseSeqRef.current += 1;
  }, [resetHoldState, stopSpeechSilently]);

  // Ensure unmount cleans up everything (including when modal `visible` becomes false)
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupAsyncResources();
    };
  }, [cleanupAsyncResources]);

  const buildParseContext = useCallback((): VoiceParseContext => {
    return {
      categories: contextDataRef.current.categories,
      recentTransactions: contextDataRef.current.recentTransactions,
      templates: contextDataRef.current.templates,
      today: localDateString(),
    };
  }, []);

  const runParse = useCallback(
    (rawText: string, options?: { forceLocal?: boolean }) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
        aiAbortRef.current = null;
      }

      const seq = ++parseSeqRef.current;
      const trimmed = rawText.trim();
      const forceLocal = Boolean(options?.forceLocal);
      lastParsedKeyRef.current = `${trimmed}::${forceLocal ? 'local' : 'smart'}`;

      if (!trimmed) {
        userEditedDraftsRef.current = false;
        setDrafts([]);
        setParseSource('local');
        setAiLoading(false);
        setFallbackNotice('');
        setParseWarnings([]);
        return;
      }

      userEditedDraftsRef.current = false;
      const context = buildParseContext();

      // Step 1: Instant synchronous local NLU for immediate visual responsiveness
      const localResult = parseVoiceTextLocal(trimmed, context);
      setDrafts(localResult.items);
      setParseSource(localResult.parseSource);
      setParseWarnings(localResult.warnings || []);
      setFallbackNotice('');

      // Step 2: Optional AI semantic upgrade when configured & enabled
      const currentAiReady = isVoiceAiReady(readVoiceAiConfig());
      setAiReady(currentAiReady);
      if (forceLocal || !currentAiReady) {
        setAiLoading(false);
        return;
      }

      const controller = new AbortController();
      aiAbortRef.current = controller;
      setAiLoading(true);

      parseVoiceTextSmart(trimmed, context, { signal: controller.signal })
        .then((engineRes) => {
          if (parseSeqRef.current !== seq || controller.signal.aborted) return;
          aiAbortRef.current = null;
          setAiLoading(false);

          if (engineRes.fallbackNotice) {
            setFallbackNotice(engineRes.fallbackNotice);
          }

          // Never overwrite user manual edits after they touch a draft card
          if (userEditedDraftsRef.current) return;

          if (engineRes.usedAi && engineRes.result.items.length > 0) {
            setDrafts(engineRes.result.items);
            setParseSource(engineRes.result.parseSource);
            setParseWarnings(engineRes.result.warnings || []);
          }
        })
        .catch(() => {
          if (parseSeqRef.current !== seq || controller.signal.aborted) return;
          aiAbortRef.current = null;
          setAiLoading(false);
          setFallbackNotice('AI 语义增强暂不可用，已自动使用本地语义识别');
        });
    },
    [buildParseContext]
  );

  // Debounced auto-parse whenever transcript changes
  useEffect(() => {
    const trimmed = transcript.trim();
    const key = `${trimmed}::${listening || holding ? 'local' : 'smart'}`;
    if (key === lastParsedKeyRef.current) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(
      () => {
        debounceTimerRef.current = null;
        if (!trimmed) {
          runParse('');
          return;
        }
        // Preview locally while holding/listening; run full smart parse once released
        runParse(transcript, { forceLocal: listening || holding });
      },
      trimmed ? DEBOUNCE_MS : 0
    );

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [transcript, listening, holding, runParse]);

  const startListeningSession = useCallback(() => {
    Keyboard.dismiss();
    stopSpeechSilently(true);
    setSpeechError('');
    setHoldHint('');
    setInterimTranscript('');
    const initialBase = transcript.trim();
    baseTranscriptRef.current = initialBase;
    setHoldBaseTranscript(initialBase);
    latestFinalTranscriptRef.current = initialBase;
    latestInterimRef.current = '';
    intentionalAbortRef.current = false;
    setSpeechStatus('starting');

    try {
      const controller = startVoiceRecognition({
        onStart: () => {
          if (!mountedRef.current) return;
          setSpeechStatus('listening');
        },
        onResult: (payload) => {
          if (!mountedRef.current) return;
          const mergedFinal = joinSpeechSegments(
            baseTranscriptRef.current,
            payload.transcript
          );
          latestFinalTranscriptRef.current = mergedFinal;
          latestInterimRef.current = payload.interimTranscript;
          setTranscript(mergedFinal);
          setInterimTranscript(payload.interimTranscript);
        },
        onError: (error) => {
          speechControllerRef.current = null;
          if (!mountedRef.current) return;
          resetHoldState();
          if (error.code === 'aborted') {
            intentionalAbortRef.current = false;
            setSpeechStatus('idle');
            return;
          }
          setSpeechStatus('error');
          setInterimTranscript('');
          if (error.code === 'unsupported') {
            setSpeechSupported(false);
          }
          setSpeechError(
            error.message || '语音识别未成功，请按住重试或切换键盘输入'
          );
          triggerHaptic('warning');
        },
        onEnd: () => {
          speechControllerRef.current = null;
          const wasIntentionalAbort = intentionalAbortRef.current;
          intentionalAbortRef.current = false;
          if (!mountedRef.current) return;

          const finalWithInterim = joinSpeechSegments(
            latestFinalTranscriptRef.current,
            latestInterimRef.current
          );
          latestInterimRef.current = '';
          setInterimTranscript('');
          setSpeechStatus((prev) => (prev === 'error' ? 'error' : 'idle'));

          if (!wasIntentionalAbort && finalWithInterim) {
            setTranscript(finalWithInterim);
            runParse(finalWithInterim);
          }
        },
      });
      speechControllerRef.current = controller;
    } catch {
      speechControllerRef.current = null;
      resetHoldState();
      setSpeechStatus('error');
      setSpeechError('无法启动麦克风，请检查权限后重试或切换键盘输入');
      triggerHaptic('warning');
    }
  }, [transcript, stopSpeechSilently, resetHoldState, triggerHaptic, runParse]);

  const stopListeningSession = useCallback(() => {
    const controller = speechControllerRef.current;
    if (!controller) {
      setSpeechStatus('idle');
      return;
    }
    setSpeechStatus('processing');
    try {
      controller.stop();
    } catch {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
    }
  }, [stopSpeechSilently]);

  const abortHoldAndRestore = useCallback(
    (notice?: string) => {
      resetHoldState();
      stopSpeechSilently(true);
      latestInterimRef.current = '';
      setInterimTranscript('');
      setTranscript(baseTranscriptRef.current);
      setSpeechStatus('idle');
      if (notice) {
        flashHoldHint(notice);
      }
    },
    [resetHoldState, stopSpeechSilently, flashHoldHint]
  );

  const switchToTextMode = useCallback(
    (focusAfter = true) => {
      if (holdingRef.current || listening) {
        abortHoldAndRestore();
      }
      setInputMode('text');
      setSpeechError('');
      triggerHaptic('selection');
      if (focusAfter) {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 40);
      }
    },
    [listening, abortHoldAndRestore, triggerHaptic]
  );

  const switchToVoiceMode = useCallback(() => {
    Keyboard.dismiss();
    setInputMode('voice');
    setSpeechError('');
    triggerHaptic('selection');
  }, [triggerHaptic]);

  const beginHoldToTalk = useCallback(
    (startY: number) => {
      if (holdingRef.current) return;
      if (!isSpeechRecognitionSupported()) {
        setSpeechSupported(false);
        setInputMode('text');
        setSpeechError(
          '当前浏览器不支持直接按住录音，已切换为键盘输入（可使用手机输入法语音听写）'
        );
        triggerHaptic('warning');
        setTimeout(() => {
          inputRef.current?.focus();
        }, 60);
        return;
      }

      holdingRef.current = true;
      cancelZoneRef.current = false;
      holdStartYRef.current = startY;
      holdStartAtRef.current = Date.now();
      setHolding(true);
      setCancelZone(false);
      triggerHaptic('impact');
      startListeningSession();
    },
    [startListeningSession, triggerHaptic]
  );

  const updateHoldSlide = useCallback(
    (currentY: number) => {
      if (!holdingRef.current) return;
      const slideUpDistance = holdStartYRef.current - currentY;
      const nextCancel = slideUpDistance > CANCEL_SLIDE_DISTANCE;
      if (nextCancel !== cancelZoneRef.current) {
        cancelZoneRef.current = nextCancel;
        setCancelZone(nextCancel);
        triggerHaptic(nextCancel ? 'warning' : 'selection');
      }
    },
    [triggerHaptic]
  );

  const finishHoldToTalk = useCallback(
    (forceCancel = false) => {
      if (!holdingRef.current) return;
      const shouldCancel = forceCancel || cancelZoneRef.current;
      const elapsed = Date.now() - holdStartAtRef.current;
      const capturedSomething =
        latestFinalTranscriptRef.current.trim() !== baseTranscriptRef.current.trim() ||
        latestInterimRef.current.trim().length > 0;

      if (shouldCancel) {
        triggerHaptic('selection');
        abortHoldAndRestore('已取消本次语音');
        return;
      }

      if (elapsed < MIN_HOLD_DURATION_MS && !capturedSomething) {
        triggerHaptic('warning');
        abortHoldAndRestore('说话时间太短，请按住不放说出账单');
        return;
      }

      resetHoldState();
      triggerHaptic('selection');
      stopListeningSession();
    },
    [abortHoldAndRestore, resetHoldState, stopListeningSession, triggerHaptic]
  );

  // Safeguard on web: release mic cleanly if browser tab loses focus while holding
  useEffect(() => {
    if (Platform.OS !== 'web' || !holding || typeof window === 'undefined') return;
    const handleWindowBlur = () => {
      finishHoldToTalk(true);
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [holding, finishHoldToTalk]);

  const nativeHoldProps =
    Platform.OS === 'web'
      ? {}
      : {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => holdingRef.current,
          onResponderGrant: (event: { nativeEvent: { pageY: number } }) => {
            beginHoldToTalk(event.nativeEvent.pageY);
          },
          onResponderMove: (event: { nativeEvent: { pageY: number } }) => {
            updateHoldSlide(event.nativeEvent.pageY);
          },
          onResponderRelease: () => {
            finishHoldToTalk(false);
          },
          onResponderTerminate: () => {
            finishHoldToTalk(true);
          },
        };

  const webHoldProps: Record<string, unknown> =
    Platform.OS !== 'web'
      ? {}
      : {
          onPointerDown: (rawEvent: unknown) => {
            const { pointerId, clientY, button, event } = readPointerMeta(rawEvent);
            if (typeof button === 'number' && button !== 0) return;
            event.preventDefault?.();
            activePointerIdRef.current = pointerId;
            if (pointerId !== null) {
              try {
                event.currentTarget?.setPointerCapture?.(pointerId);
              } catch {
                // Ignore capture errors on synthetic events
              }
            }
            beginHoldToTalk(clientY);
          },
          onPointerMove: (rawEvent: unknown) => {
            if (!holdingRef.current) return;
            const { pointerId, clientY } = readPointerMeta(rawEvent);
            if (
              activePointerIdRef.current !== null &&
              pointerId !== null &&
              pointerId !== activePointerIdRef.current
            ) {
              return;
            }
            updateHoldSlide(clientY);
          },
          onPointerUp: (rawEvent: unknown) => {
            const { pointerId, event } = readPointerMeta(rawEvent);
            if (
              activePointerIdRef.current !== null &&
              pointerId !== null &&
              pointerId !== activePointerIdRef.current
            ) {
              return;
            }
            if (pointerId !== null) {
              try {
                event.currentTarget?.releasePointerCapture?.(pointerId);
              } catch {
                // Ignore release errors
              }
            }
            finishHoldToTalk(false);
          },
          onPointerCancel: (rawEvent: unknown) => {
            const { pointerId } = readPointerMeta(rawEvent);
            if (
              activePointerIdRef.current !== null &&
              pointerId !== null &&
              pointerId !== activePointerIdRef.current
            ) {
              return;
            }
            finishHoldToTalk(true);
          },
          onContextMenu: (rawEvent: unknown) => {
            const { event } = readPointerMeta(rawEvent);
            event.preventDefault?.();
          },
        };

  const handleTranscriptChange = (value: string) => {
    if (listening || holding) {
      resetHoldState();
      stopSpeechSilently(true);
      setSpeechStatus('idle');
      setInterimTranscript('');
    }
    setSpeechError('');
    setHoldHint('');
    setTranscript(value);
  };

  const handleClearInput = () => {
    if (listening || holding) {
      resetHoldState();
      stopSpeechSilently(true);
      setSpeechStatus('idle');
    }
    setTranscript('');
    setInterimTranscript('');
    setSpeechError('');
    setHoldHint('');
    runParse('');
    triggerHaptic('selection');
  };

  const handleParseNow = () => {
    Keyboard.dismiss();
    const text = transcript.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    triggerHaptic('selection');
    runParse(text);
  };

  const handleSelectExample = (example: string) => {
    Keyboard.dismiss();
    if (listening || holding) {
      resetHoldState();
      stopSpeechSilently(true);
      setSpeechStatus('idle');
      setInterimTranscript('');
    }
    setSpeechError('');
    setHoldHint('');
    setTranscript(example);
    triggerHaptic('selection');
    runParse(example);
  };

  const handleDraftChange = useCallback(
    (draftId: string, updater: (prev: VoiceDraftItem) => VoiceDraftItem) => {
      userEditedDraftsRef.current = true;
      setDrafts((prev) =>
        prev.map((item) => (item.draftId === draftId ? updater(item) : item))
      );
    },
    []
  );

  const handleRemoveDraft = useCallback(
    (draftId: string) => {
      userEditedDraftsRef.current = true;
      triggerHaptic('selection');
      setDrafts((prev) => prev.filter((item) => item.draftId !== draftId));
    },
    [triggerHaptic]
  );

  const handleAddEmptyDraft = () => {
    userEditedDraftsRef.current = true;
    const emptyDraft = createEmptyVoiceDraft(buildParseContext(), 'expense');
    setDrafts((prev) => [...prev, emptyDraft]);
    triggerHaptic('selection');
  };

  const handleOpenSettings = () => {
    Keyboard.dismiss();
    if (listening || holding) {
      abortHoldAndRestore();
    }
    setSettingsOpen(true);
  };

  const handleAiConfigChange = (nextConfig: VoiceAiConfig) => {
    const nextReady = isVoiceAiReady(nextConfig);
    setAiReady(nextReady);
    if (nextReady && transcript.trim() && !userEditedDraftsRef.current) {
      runParse(transcript);
    }
  };

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    cleanupAsyncResources();
    onClose();
  }, [cleanupAsyncResources, onClose]);

  useEffect(() => {
    requestCloseRef.current = settingsOpen ? () => setSettingsOpen(false) : handleClose;
  }, [settingsOpen, handleClose, requestCloseRef]);

  const invalidCount = useMemo(
    () =>
      drafts.filter(
        (d) =>
          d.amount === null ||
          !Number.isFinite(d.amount) ||
          d.amount <= 0 ||
          !isLedgerDate(d.date)
      ).length,
    [drafts]
  );

  const summaryTotals = useMemo(() => {
    let expenseCents = 0;
    let incomeCents = 0;
    for (const draft of drafts) {
      if (draft.amount === null || !Number.isFinite(draft.amount) || draft.amount <= 0) {
        continue;
      }
      const cents = toCents(draft.amount);
      if (draft.type === 'income') {
        incomeCents += cents;
      } else {
        expenseCents += cents;
      }
    }
    return {
      expense: fromCents(expenseCents),
      income: fromCents(incomeCents),
    };
  }, [drafts]);

  const canSave = drafts.length > 0 && invalidCount === 0 && !saving;

  const ctaLabel =
    invalidCount > 0
      ? '请先补全有效金额'
      : drafts.length === 1
        ? '确认记账'
        : `确认记入全部 ${drafts.length} 笔`;

  const handleConfirmSave = () => {
    if (!canSave) return;
    Keyboard.dismiss();
    if (listening || holding) {
      resetHoldState();
      stopSpeechSilently(true);
      setSpeechStatus('idle');
    }

    const fallbackCat = (type: TransactionType) =>
      categories
        .filter((cat) => cat.type === type)
        .sort((a, b) => a.sortOrder - b.sortOrder)[0] || categories[0];

    const payload: Omit<Transaction, 'id' | 'createdAt'>[] = drafts.map((draft) => {
      const matchedCat =
        categories.find((c) => c.id === draft.categoryId) || fallbackCat(draft.type);
      const roundedAmount = Math.round((draft.amount || 0) * 100) / 100;
      const validDate = isLedgerDate(draft.date) ? draft.date : localDateString();

      return {
        amount: roundedAmount,
        type: draft.type,
        categoryId: matchedCat?.id || draft.categoryId,
        categoryName: matchedCat?.name || draft.categoryName || '其他',
        categoryIcon: matchedCat?.icon || draft.categoryIcon || 'pricetag-outline',
        categoryColor: matchedCat?.color || draft.categoryColor || Colors.textRegular,
        remark: draft.remark.trim() || matchedCat?.name || draft.categoryName || '',
        date: validDate,
        bookId: activeBookId,
        tags: cleanTags(draft.tags),
      };
    });

    setSaving(true);
    try {
      addBatchTransactions(payload);
      const [year, month] = billingMonthForDate(payload[0].date, preferences.startDay);
      setCurrentYearMonth(year, month);
      cleanupAsyncResources();
      onClose();
    } catch (error) {
      setSaving(false);
      Alert.alert(
        '保存失败',
        error instanceof Error ? error.message : '未能保存语音账单，请重试。'
      );
    }
  };

  const displayInputValue =
    listening || holding
      ? joinSpeechSegments(transcript, interimTranscript)
      : transcript;

  const liveSpokenPreview = useMemo(() => {
    const combined = joinSpeechSegments(transcript, interimTranscript);
    const base = holdBaseTranscript.trim();
    if (base && combined.startsWith(base)) {
      const added = combined.slice(base.length).replace(/^[，,。\s]+/, '');
      if (added) return added;
    }
    return combined;
  }, [transcript, interimTranscript, holdBaseTranscript]);

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.38],
  });
  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.38, 0.05],
  });

  const showExamples =
    !transcript.trim() && !interimTranscript.trim() && drafts.length === 0;

  const holdButtonLabel = holding
    ? cancelZone
      ? '松开 取消'
      : '松开 识别'
    : speechStatus === 'processing'
      ? '正在识别...'
      : '按住 说话';

  const hasTextToSend = inputMode === 'text' && transcript.trim().length > 0;

  return (
    <View style={styles.backdrop}>
      <View style={styles.sheetContainer} accessibilityViewIsModal>
        {/* Main Voice Bookkeeping View */}
        <View style={[styles.flex, settingsOpen && styles.hidden]}>
          {/* Top Header Bar */}
          <SafeAreaView edges={['top', 'left', 'right']} style={{ backgroundColor: accent }}>
            <View style={[styles.header, { backgroundColor: accent }]}>
              <TouchableOpacity
                style={styles.headerIconBtn}
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="关闭语音记账"
                testID="voice-close-button"
              >
                <Ionicons name="close-outline" size={26} color={Colors.textDark} />
              </TouchableOpacity>

              <View style={styles.headerCenter}>
                <Text style={styles.headerTitle} accessibilityRole="header">
                  语音记账
                </Text>
                {aiReady ? (
                  <View style={styles.headerAiPill} testID="voice-ai-badge">
                    <Text style={styles.headerAiPillText}>AI</Text>
                  </View>
                ) : null}
              </View>

              <TouchableOpacity
                style={styles.headerIconBtn}
                onPress={handleOpenSettings}
                accessibilityRole="button"
                accessibilityLabel="AI 语义增强设置"
                testID="voice-ai-settings-button"
              >
                <Ionicons
                  name="sparkles-outline"
                  size={IconSizes.navigation - 2}
                  color={Colors.textDark}
                />
              </TouchableOpacity>
            </View>
          </SafeAreaView>

          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={styles.flex}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Welcome & Examples Card (when empty) */}
              {showExamples ? (
                <View style={styles.welcomeCard}>
                  <View style={styles.welcomeHeader}>
                    <View
                      style={[
                        styles.welcomeBadge,
                        { backgroundColor: softHexTint(accent, '55') },
                      ]}
                    >
                      <VoiceWaveIcon size={18} color={Colors.textDark} />
                    </View>
                    <View style={styles.welcomeTextCol}>
                      <Text style={styles.welcomeTitle}>
                        {inputMode === 'voice'
                          ? '按住下方「按住 说话」开始记账'
                          : '输入一句话，自动归类记账'}
                      </Text>
                      <Text style={styles.welcomeSubtitle}>
                        支持一句多笔、口语金额、模糊估算与 AA 均摊
                      </Text>
                    </View>
                  </View>

                  <View style={styles.examplesSection}>
                    <Text style={styles.examplesTitle}>试试这样说</Text>
                    <View style={styles.examplesWrap}>
                      {VOICE_EXAMPLES.map((example) => (
                        <TouchableOpacity
                          key={example}
                          style={styles.exampleChip}
                          onPress={() => handleSelectExample(example)}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityLabel={`示例：${example}`}
                        >
                          <VoiceWaveIcon size={12} color={Colors.textSecondary} />
                          <Text style={styles.exampleChipText} numberOfLines={1}>
                            {example}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>
              ) : null}

              {/* Spoken / Entered Transcript Bubble Card */}
              {displayInputValue.trim().length > 0 ? (
                <View style={styles.spokenCard} testID="voice-spoken-card">
                  <View style={styles.spokenHeaderRow}>
                    <View style={styles.spokenHeaderLeft}>
                      <VoiceWaveIcon
                        size={13}
                        color={Colors.textSecondary}
                        active={holding || listening}
                      />
                      <Text style={styles.spokenLabel}>
                        {holding || listening ? '正在转写' : '已说内容'}
                      </Text>
                    </View>
                    <View style={styles.spokenActions}>
                      {inputMode !== 'text' ? (
                        <TouchableOpacity
                          style={styles.spokenActionBtn}
                          onPress={() => switchToTextMode(true)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel="编辑转写文本"
                          testID="voice-edit-transcript-button"
                        >
                          <Text style={styles.spokenActionText}>编辑</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.spokenActionBtn}
                        onPress={handleClearInput}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel="清空输入内容"
                        testID="voice-clear-input-button"
                      >
                        <Text style={styles.spokenActionText}>清空</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => switchToTextMode(true)}
                    accessibilityRole="button"
                    accessibilityLabel="点击修改已说内容"
                  >
                    <Text style={styles.spokenText}>{displayInputValue}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Speech Error Banner */}
              {speechError ? (
                <View style={styles.errorBanner} accessibilityRole="alert">
                  <Ionicons
                    name="alert-circle-outline"
                    size={17}
                    color="#B42318"
                    style={styles.bannerIcon}
                  />
                  <Text style={styles.errorBannerText}>{speechError}</Text>
                  {inputMode === 'voice' ? (
                    <TouchableOpacity
                      style={styles.retryChip}
                      onPress={() => switchToTextMode(true)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="改用文字输入"
                    >
                      <Text style={styles.retryChipText}>改用文字</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {/* Short-Hold / Cancel Gentle Tip */}
              {holdHint ? (
                <View style={styles.amberBanner} accessibilityLiveRegion="polite">
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color="#7B6200"
                    style={styles.bannerIcon}
                  />
                  <Text style={styles.amberBannerText}>{holdHint}</Text>
                </View>
              ) : null}

              {/* Fallback / Warnings Banner */}
              {fallbackNotice ? (
                <View style={styles.amberBanner}>
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color="#7B6200"
                    style={styles.bannerIcon}
                  />
                  <Text style={styles.amberBannerText}>{fallbackNotice}</Text>
                </View>
              ) : parseWarnings.length > 0 ? (
                <View style={styles.amberBanner}>
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color="#7B6200"
                    style={styles.bannerIcon}
                  />
                  <Text style={styles.amberBannerText}>
                    {parseWarnings.join(' · ')}
                  </Text>
                </View>
              ) : null}

              {/* Parsed Drafts Section */}
              {drafts.length > 0 || aiLoading || transcript.trim().length > 0 ? (
                <View style={styles.draftsSection}>
                  <View style={styles.draftsHeaderRow}>
                    <View style={styles.draftsHeaderLeft}>
                      <Text style={styles.draftsSectionTitle}>
                        识别结果（{drafts.length} 笔）
                      </Text>
                      <View
                        style={[
                          styles.sourcePill,
                          parseSource === 'ai' && {
                            backgroundColor: softHexTint(accent, '45'),
                            borderColor: accent,
                          },
                        ]}
                      >
                        {parseSource === 'ai' ? (
                          <Ionicons
                            name="sparkles-outline"
                            size={12}
                            color={Colors.textDark}
                          />
                        ) : null}
                        <Text style={styles.sourcePillText}>
                          {parseSource === 'ai' ? 'AI 增强' : '本地语义'}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.addDraftBtn}
                      onPress={handleAddEmptyDraft}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="手动添一笔账单草稿"
                      testID="voice-add-draft-button"
                    >
                      <Ionicons name="add-outline" size={18} color={Colors.textDark} />
                      <Text style={styles.addDraftBtnText}>添一笔</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Totals Summary & AI In-Flight Indicator */}
                  {drafts.length > 0 || aiLoading ? (
                    <View style={styles.summaryBar}>
                      <View style={styles.summaryTotals}>
                        {summaryTotals.expense > 0 ? (
                          <Text style={styles.summaryExpenseText}>
                            支出 ¥{money(summaryTotals.expense)}
                          </Text>
                        ) : null}
                        {summaryTotals.income > 0 ? (
                          <Text style={styles.summaryIncomeText}>
                            收入 ¥{money(summaryTotals.income)}
                          </Text>
                        ) : null}
                        {summaryTotals.expense === 0 &&
                        summaryTotals.income === 0 &&
                        drafts.length > 0 ? (
                          <Text style={styles.summaryMutedText}>待补全金额</Text>
                        ) : null}
                      </View>

                      {aiLoading ? (
                        <View style={styles.aiLoadingPill}>
                          <ActivityIndicator size="small" color={Colors.textSecondary} />
                          <Text style={styles.aiLoadingText}>AI 深度解析中...</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Draft Cards List */}
                  {drafts.length > 0 ? (
                    <View style={styles.draftsList}>
                      {drafts.map((draft, index) => (
                        <VoiceDraftCard
                          key={draft.draftId}
                          draft={draft}
                          index={index}
                          totalCount={drafts.length}
                          categories={categories}
                          accent={accent}
                          onChange={handleDraftChange}
                          onRemove={handleRemoveDraft}
                        />
                      ))}
                    </View>
                  ) : !aiLoading ? (
                    <View style={styles.emptyDraftsCard}>
                      <Text style={styles.emptyDraftsText}>
                        暂未识别到账单内容，可按住重新说话或点右下角“+”手动添一笔。
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>

            {/* WeChat-Style Floating Hold-to-Talk Recording HUD */}
            {holding ? (
              <View
                style={styles.hudOverlay}
                pointerEvents="none"
                testID="voice-recording-hud"
              >
                <View
                  style={[
                    styles.hudCard,
                    cancelZone ? styles.hudCardCancel : styles.hudCardRecording,
                  ]}
                >
                  <View style={styles.hudIconBox}>
                    {!cancelZone ? (
                      <Animated.View
                        style={[
                          styles.hudPulseRing,
                          {
                            backgroundColor: accent,
                            transform: [{ scale: pulseScale }],
                            opacity: pulseOpacity,
                          },
                        ]}
                      />
                    ) : null}
                    {cancelZone ? (
                      <Ionicons name="arrow-undo-outline" size={30} color="#FFFFFF" />
                    ) : (
                      <VoiceWaveIcon size={30} color={accent} active />
                    )}
                  </View>

                  {cancelZone ? (
                    <Text style={styles.hudPrimaryText}>松开手指，取消本次语音</Text>
                  ) : (
                    <>
                      <Text style={styles.hudLiveText} numberOfLines={3}>
                        {liveSpokenPreview || '正在聆听，请说出账单内容...'}
                      </Text>
                      <Text style={styles.hudSubText}>松开识别 · 上滑取消</Text>
                    </>
                  )}
                </View>
              </View>
            ) : null}

            {/* Sticky Bottom Dock: Optional Confirm Save Row + WeChat-Style Voice/Text Input Bar */}
            <View
              style={[
                styles.bottomDock,
                { paddingBottom: Math.max(10, insets.bottom) },
              ]}
            >
              {drafts.length > 0 ? (
                <View style={styles.confirmRow}>
                  <TouchableOpacity
                    style={[
                      styles.confirmBtn,
                      canSave
                        ? { backgroundColor: accent }
                        : styles.confirmBtnDisabled,
                    ]}
                    onPress={handleConfirmSave}
                    disabled={!canSave}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canSave }}
                    accessibilityLabel={ctaLabel}
                    testID="voice-confirm-save-button"
                  >
                    {canSave ? (
                      <Ionicons
                        name="checkmark"
                        size={IconSizes.control}
                        color={Colors.textDark}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.confirmBtnText,
                        !canSave && styles.confirmBtnTextDisabled,
                      ]}
                    >
                      {ctaLabel}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* WeChat-Style Voice / Keyboard Input Bar */}
              <View style={styles.wechatBar} testID="voice-wechat-bar">
                {/* Left Toggle: Voice <-> Keyboard */}
                <TouchableOpacity
                  style={styles.wechatSideBtn}
                  onPress={() =>
                    inputMode === 'voice'
                      ? switchToTextMode(true)
                      : switchToVoiceMode()
                  }
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel={
                    inputMode === 'voice' ? '切换为键盘文字输入' : '切换为按住说话语音输入'
                  }
                  testID="voice-mode-toggle-button"
                >
                  <View style={styles.wechatCircleIcon}>
                    {inputMode === 'voice' ? (
                      <Ionicons
                        name="keypad-outline"
                        size={16}
                        color={Colors.textDark}
                      />
                    ) : (
                      <VoiceWaveIcon size={13} color={Colors.textDark} />
                    )}
                  </View>
                </TouchableOpacity>

                {/* Center: Hold-to-Talk Bar OR Multiline Text Input */}
                {inputMode === 'voice' ? (
                  <View
                    style={[
                      styles.holdTalkBar,
                      holding &&
                        !cancelZone && {
                          backgroundColor: softHexTint(accent, '66'),
                          borderColor: accent,
                        },
                      holding && cancelZone && styles.holdTalkBarCancel,
                      webNoSelectStyle,
                    ]}
                    accessible
                    accessibilityRole="button"
                    accessibilityState={{ busy: holding || listening }}
                    accessibilityLabel="按住说话，松开识别，上滑取消"
                    testID="voice-mic-button"
                    {...nativeHoldProps}
                    {...webHoldProps}
                  >
                    {speechStatus === 'processing' && !holding ? (
                      <ActivityIndicator size="small" color={Colors.textDark} />
                    ) : holding && cancelZone ? (
                      <Ionicons
                        name="arrow-undo-outline"
                        size={17}
                        color="#B42318"
                      />
                    ) : (
                      <VoiceWaveIcon
                        size={15}
                        color={Colors.textDark}
                        active={holding}
                      />
                    )}
                    <Text
                      selectable={false}
                      style={[
                        styles.holdTalkText,
                        holding && cancelZone && styles.holdTalkTextCancel,
                      ]}
                    >
                      {holdButtonLabel}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.wechatInputWrap}>
                    <TextInput
                      ref={inputRef}
                      style={styles.wechatTextInput}
                      value={displayInputValue}
                      onChangeText={handleTranscriptChange}
                      multiline
                      placeholder="说说花了什么，如：早饭煎饼12块5"
                      placeholderTextColor={Colors.textPlaceholder}
                      selectionColor={accent}
                      underlineColorAndroid="transparent"
                      returnKeyType="done"
                      accessibilityLabel="语音转写与自然语言账单输入框"
                      testID="voice-transcript-input"
                    />
                  </View>
                )}

                {/* Right Action: Parse/Send button in text mode OR Quick '+' manual draft */}
                {hasTextToSend ? (
                  <TouchableOpacity
                    style={[styles.wechatSendBtn, { backgroundColor: accent }]}
                    onPress={handleParseNow}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel="立即识别账单"
                    testID="voice-parse-button"
                  >
                    <Text style={styles.wechatSendText}>识别</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.wechatSideBtn}
                    onPress={handleAddEmptyDraft}
                    activeOpacity={0.72}
                    accessibilityRole="button"
                    accessibilityLabel="手动添一笔账单"
                    testID="voice-bottom-add-button"
                  >
                    <View style={styles.wechatCircleIcon}>
                      <Ionicons name="add" size={18} color={Colors.textDark} />
                    </View>
                  </TouchableOpacity>
                )}
              </View>

              {inputMode === 'voice' && !speechSupported ? (
                <Text style={styles.unsupportedFootnote}>
                  当前浏览器不支持直接录音，点左侧键盘按钮可输入或用手机键盘听写
                </Text>
              ) : null}
            </View>
          </KeyboardAvoidingView>
        </View>

        {/* In-Modal AI Settings Sub-View */}
        {settingsOpen ? (
          <VoiceAiSettingsSheet
            accent={accent}
            onClose={() => setSettingsOpen(false)}
            onConfigChange={handleAiConfigChange}
          />
        ) : null}
      </View>
    </View>
  );
};

const webOutlineNone: TextStyle =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : {};

const webNoSelectStyle: ViewStyle =
  Platform.OS === 'web'
    ? ({
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        touchAction: 'none',
        cursor: 'pointer',
      } as unknown as ViewStyle)
    : {};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  sheetContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
    minHeight: 0,
  },
  hidden: {
    display: 'none',
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerIconBtn: {
    minWidth: Layout.touch,
    minHeight: Layout.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    ...Typography.title,
    color: Colors.textDark,
  },
  headerAiPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(34, 34, 34, 0.12)',
  },
  headerAiPillText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: Colors.textDark,
  },
  scrollContent: {
    padding: Layout.page,
    gap: 14,
    paddingBottom: 24,
  },
  welcomeCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    padding: 16,
    gap: 16,
  },
  welcomeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  welcomeBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  welcomeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  welcomeTitle: {
    ...Typography.bodyStrong,
    fontSize: 15,
    color: Colors.textDark,
  },
  welcomeSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  spokenCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  spokenHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  spokenHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  spokenLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  spokenActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  spokenActionBtn: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  spokenActionText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  spokenText: {
    ...Typography.body,
    fontSize: 15,
    lineHeight: 23,
    color: Colors.textDark,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFF4F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECDC9',
  },
  errorBannerText: {
    flex: 1,
    ...Typography.caption,
    color: '#B42318',
    lineHeight: 19,
  },
  retryChip: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECDC9',
    backgroundColor: Colors.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryChipText: {
    ...Typography.caption,
    color: '#B42318',
    fontWeight: '500',
  },
  amberBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFFBE6',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FDE68A',
  },
  amberBannerText: {
    flex: 1,
    ...Typography.caption,
    color: '#7B6200',
    lineHeight: 19,
  },
  bannerIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  examplesSection: {
    gap: 8,
  },
  examplesTitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  examplesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  exampleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    maxWidth: '100%',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
  },
  exampleChipText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textRegular,
    flexShrink: 1,
  },
  draftsSection: {
    gap: 10,
  },
  draftsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  draftsHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    flex: 1,
    minWidth: 0,
  },
  draftsSectionTitle: {
    ...Typography.section,
    color: Colors.textDark,
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: Colors.cardBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
  },
  sourcePillText: {
    fontSize: 11,
    lineHeight: 16,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  addDraftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: Layout.touch,
    paddingHorizontal: 10,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.cardBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
  },
  addDraftBtnText: {
    ...Typography.body,
    color: Colors.textDark,
    fontWeight: '500',
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.cardBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
  },
  summaryTotals: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  summaryExpenseText: {
    ...Typography.bodyStrong,
    color: Colors.expenseDark,
    fontVariant: ['tabular-nums'],
  },
  summaryIncomeText: {
    ...Typography.bodyStrong,
    color: Colors.incomeGreen,
    fontVariant: ['tabular-nums'],
  },
  summaryMutedText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  aiLoadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiLoadingText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  draftsList: {
    gap: 10,
  },
  emptyDraftsCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    padding: 16,
    alignItems: 'center',
  },
  emptyDraftsText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  hudOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  hudCard: {
    width: '86%',
    maxWidth: 296,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 20,
    alignItems: 'center',
    gap: 12,
  },
  hudCardRecording: {
    backgroundColor: 'rgba(28, 30, 34, 0.90)',
  },
  hudCardCancel: {
    backgroundColor: 'rgba(180, 35, 24, 0.94)',
  },
  hudIconBox: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudPulseRing: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  hudPrimaryText: {
    ...Typography.bodyStrong,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  hudLiveText: {
    ...Typography.body,
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 22,
  },
  hudSubText: {
    ...Typography.caption,
    color: 'rgba(255, 255, 255, 0.72)',
    textAlign: 'center',
  },
  bottomDock: {
    backgroundColor: '#F7F7F7',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderRegular,
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 8,
  },
  confirmRow: {
    paddingHorizontal: 4,
  },
  confirmBtn: {
    minHeight: 44,
    borderRadius: Layout.controlRadius,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  confirmBtnDisabled: {
    backgroundColor: Colors.borderLight,
  },
  confirmBtnText: {
    ...Typography.bodyStrong,
    fontSize: 15,
    color: Colors.textDark,
  },
  confirmBtnTextDisabled: {
    color: Colors.textMuted,
  },
  wechatBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  wechatSideBtn: {
    width: Layout.touch,
    height: Layout.touch,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  wechatCircleIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.4,
    borderColor: Colors.textDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdTalkBar: {
    flex: 1,
    minHeight: Layout.touch,
    borderRadius: 8,
    backgroundColor: Colors.cardBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  holdTalkBarCancel: {
    backgroundColor: '#FEE4E2',
    borderColor: '#FDA29B',
  },
  holdTalkText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: Colors.textDark,
  },
  holdTalkTextCancel: {
    color: '#B42318',
  },
  wechatInputWrap: {
    flex: 1,
    minHeight: Layout.touch,
    maxHeight: 112,
    borderRadius: 8,
    backgroundColor: Colors.cardBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    paddingHorizontal: 12,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  wechatTextInput: {
    fontSize: 16,
    lineHeight: 22,
    maxHeight: 92,
    color: Colors.textDark,
    padding: 0,
    ...webOutlineNone,
  },
  wechatSendBtn: {
    minHeight: 40,
    marginBottom: 2,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  wechatSendText: {
    ...Typography.bodyStrong,
    color: Colors.textDark,
  },
  unsupportedFootnote: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
