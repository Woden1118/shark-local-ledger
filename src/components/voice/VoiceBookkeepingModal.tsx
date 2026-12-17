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

const VOICE_EXAMPLES = [
  '早饭煎饼果子12块5',
  '昨天和朋友AA聚餐300三个人',
  '打车35，给猫买猫粮大概一百多',
  '发工资八千五',
] as const;

const DEBOUNCE_MS = 220;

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
  const [aiReady, setAiReady] = useState<boolean>(() => isVoiceAiReady(readVoiceAiConfig()));
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const [speechStatus, setSpeechStatus] = useState<VoiceSpeechStatus>('idle');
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

  // Pulsing ring animation while listening
  useEffect(() => {
    if (!listening) {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 850,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 850,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    animation.start();

    return () => {
      animation.stop();
      pulseAnim.setValue(0);
    };
  }, [listening, pulseAnim]);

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
    stopSpeechSilently(true);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    parseSeqRef.current += 1;
  }, [stopSpeechSilently]);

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
    const key = `${trimmed}::${listening ? 'local' : 'smart'}`;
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
        // Preview locally while still listening; run full smart parse once idle
        runParse(transcript, { forceLocal: listening });
      },
      trimmed ? DEBOUNCE_MS : 0
    );

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [transcript, listening, runParse]);

  const startListening = useCallback(() => {
    Keyboard.dismiss();
    if (!isSpeechRecognitionSupported()) {
      setSpeechSupported(false);
      setSpeechError('当前浏览器不支持直接录音，请使用键盘语音听写或直接输入文字');
      inputRef.current?.focus();
      return;
    }

    stopSpeechSilently(true);
    setSpeechError('');
    setInterimTranscript('');
    baseTranscriptRef.current = transcript.trim();
    latestFinalTranscriptRef.current = transcript.trim();
    latestInterimRef.current = '';
    intentionalAbortRef.current = false;
    setSpeechStatus('starting');
    triggerHaptic('impact');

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
            error.message || '语音识别未成功，请重试或直接使用文字输入'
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
      setSpeechStatus('error');
      setSpeechError('无法启动麦克风，请检查权限后重试或直接输入文字');
      triggerHaptic('warning');
    }
  }, [transcript, stopSpeechSilently, triggerHaptic, runParse]);

  const stopListening = useCallback(() => {
    const controller = speechControllerRef.current;
    if (!controller) {
      setSpeechStatus('idle');
      return;
    }
    triggerHaptic('selection');
    setSpeechStatus('processing');
    try {
      controller.stop();
    } catch {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
    }
  }, [triggerHaptic, stopSpeechSilently]);

  const handleMicPress = () => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  };

  const handleTranscriptChange = (value: string) => {
    if (listening) {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
      setInterimTranscript('');
    }
    setSpeechError('');
    setTranscript(value);
  };

  const handleClearInput = () => {
    if (listening) {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
    }
    setTranscript('');
    setInterimTranscript('');
    setSpeechError('');
    runParse('');
    triggerHaptic('selection');
  };

  const handleParseNow = () => {
    Keyboard.dismiss();
    if (listening) {
      stopListening();
      return;
    }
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
    if (listening) {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
      setInterimTranscript('');
    }
    setSpeechError('');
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
    if (listening) {
      stopSpeechSilently(true);
      setSpeechStatus('idle');
      setInterimTranscript('');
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
    drafts.length === 0
      ? '请先说话或输入账单内容'
      : invalidCount > 0
        ? '请先补全有效金额'
        : drafts.length === 1
          ? '确认记账'
          : `确认记入全部 ${drafts.length} 笔`;

  const handleConfirmSave = () => {
    if (!canSave) return;
    Keyboard.dismiss();
    if (listening) {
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

  const displayInputValue = listening
    ? joinSpeechSegments(transcript, interimTranscript)
    : transcript;

  const micStatusCaption = listening
    ? '正在聆听，说完点击结束...'
    : !speechSupported
      ? '当前浏览器不支持直接录音，请使用键盘语音听写或文字输入'
      : '点击说话，支持一句记多笔与模糊金额';

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.32],
  });
  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.32, 0.04],
  });

  const showExamples =
    !transcript.trim() && !interimTranscript.trim() && drafts.length === 0;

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
                {/* Voice Capture Card */}
                <View style={styles.captureCard}>
                  <View style={styles.micCenterBlock}>
                    <View style={styles.micRingContainer}>
                      {listening ? (
                        <Animated.View
                          pointerEvents="none"
                          style={[
                            styles.micPulseRing,
                            {
                              transform: [{ scale: pulseScale }],
                              opacity: pulseOpacity,
                            },
                          ]}
                        />
                      ) : null}
                      <TouchableOpacity
                        style={[
                          styles.micButton,
                          {
                            backgroundColor: listening ? Colors.dangerRed : accent,
                          },
                        ]}
                        onPress={handleMicPress}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityState={{ busy: listening }}
                        accessibilityLabel={listening ? '停止语音输入' : '开始语音输入'}
                        testID="voice-mic-button"
                      >
                        {listening ? (
                          <Ionicons name="stop" size={26} color="#FFFFFF" />
                        ) : (
                          <VoiceWaveIcon size={28} color={Colors.textDark} />
                        )}
                      </TouchableOpacity>
                    </View>

                    <Text
                      style={[
                        styles.micStatusText,
                        listening && styles.micStatusListening,
                      ]}
                    >
                      {micStatusCaption}
                    </Text>
                  </View>

                  {/* Natural Language Input */}
                  <View style={styles.transcriptBox}>
                    <TextInput
                      ref={inputRef}
                      style={styles.transcriptInput}
                      value={displayInputValue}
                      onChangeText={handleTranscriptChange}
                      multiline
                      placeholder="例如：早饭煎饼12块5，中午打车大概三十多块，昨天和朋友AA聚餐300三个人"
                      placeholderTextColor={Colors.textPlaceholder}
                      selectionColor={accent}
                      underlineColorAndroid="transparent"
                      textAlignVertical="top"
                      accessibilityLabel="语音转写与自然语言账单输入框"
                      testID="voice-transcript-input"
                    />

                    <View style={styles.inputActionsRow}>
                      <View style={styles.inputActionsLeft}>
                        {displayInputValue.trim().length > 0 ? (
                          <TouchableOpacity
                            style={styles.clearTextBtn}
                            onPress={handleClearInput}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                            accessibilityRole="button"
                            accessibilityLabel="清空输入内容"
                            testID="voice-clear-input-button"
                          >
                            <Text style={styles.clearTextBtnLabel}>清空</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      <TouchableOpacity
                        style={[
                          styles.parseNowBtn,
                          {
                            backgroundColor: softHexTint(accent, '45'),
                            borderColor: accent,
                          },
                        ]}
                        onPress={handleParseNow}
                        activeOpacity={0.8}
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        accessibilityRole="button"
                        accessibilityLabel="立即识别账单"
                        testID="voice-parse-button"
                      >
                        <Ionicons
                          name={aiReady ? 'sparkles-outline' : 'refresh-outline'}
                          size={16}
                          color={Colors.textDark}
                        />
                        <Text style={styles.parseNowBtnText}>立即识别</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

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
                      {speechSupported ? (
                        <TouchableOpacity
                          style={styles.retryChip}
                          onPress={startListening}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel="重试语音识别"
                        >
                          <Text style={styles.retryChipText}>重试</Text>
                        </TouchableOpacity>
                      ) : null}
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

                  {/* Quick Example Chips */}
                  {showExamples ? (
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
                            <Ionicons
                              name="mic-outline"
                              size={14}
                              color={Colors.textSecondary}
                            />
                            <Text style={styles.exampleChipText} numberOfLines={1}>
                              {example}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>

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
                          {summaryTotals.expense === 0 && summaryTotals.income === 0 && drafts.length > 0 ? (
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
                          暂未识别到账单内容，可调整描述或点击右上角“+ 添一笔”手动添加。
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </ScrollView>

              {/* Sticky Bottom Action Bar */}
              <View
                style={[
                  styles.bottomBar,
                  { paddingBottom: Math.max(12, insets.bottom) },
                ]}
              >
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
    gap: 16,
    paddingBottom: 28,
  },
  captureCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    padding: 16,
    gap: 14,
  },
  micCenterBlock: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
  },
  micRingContainer: {
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micPulseRing: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.dangerRed,
  },
  micButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micStatusText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  micStatusListening: {
    color: Colors.dangerRed,
    fontWeight: '500',
  },
  transcriptBox: {
    borderRadius: Layout.controlRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
  },
  transcriptInput: {
    minHeight: 74,
    maxHeight: 160,
    fontSize: 16,
    lineHeight: 24,
    color: Colors.textDark,
    padding: 0,
    ...webOutlineNone,
  },
  inputActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderLight,
    paddingTop: 8,
  },
  inputActionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearTextBtn: {
    minWidth: Layout.touch,
    minHeight: 36,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearTextBtnLabel: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  parseNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: Layout.controlRadius,
    borderWidth: StyleSheet.hairlineWidth,
  },
  parseNowBtnText: {
    ...Typography.bodyStrong,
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
    gap: 5,
    minHeight: 36,
    maxWidth: '100%',
    paddingHorizontal: 10,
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
  bottomBar: {
    backgroundColor: Colors.cardBackground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderRegular,
    paddingHorizontal: Layout.page,
    paddingTop: 12,
  },
  confirmBtn: {
    minHeight: 48,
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
    ...Typography.section,
    color: Colors.textDark,
    fontWeight: '500',
  },
  confirmBtnTextDisabled: {
    color: Colors.textMuted,
  },
});
