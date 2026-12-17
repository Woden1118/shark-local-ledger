import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { VoiceAiConfig, VoiceAiPreset } from '../../types/voice';
import {
  VOICE_AI_PRESETS,
  clearVoiceAiConfig,
  isVoiceAiReady,
  readVoiceAiConfig,
  saveVoiceAiConfig,
} from '../../database/voiceAiConfig';
import { Colors, IconSizes, Layout, Typography } from '../../constants/theme';
import { Alert } from '../common/AppDialog';
import { FormInput } from '../common/FormInput';

export interface VoiceAiSettingsSheetProps {
  accent: string;
  onClose: () => void;
  onConfigChange?: (config: VoiceAiConfig) => void;
}

function softHexTint(hex: string, alphaHex: string): string {
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return `${hex}${alphaHex}`;
  }
  return Colors.primaryYellowLight;
}

export const VoiceAiSettingsSheet: React.FC<VoiceAiSettingsSheetProps> = ({
  accent,
  onClose,
  onConfigChange,
}) => {
  const insets = useSafeAreaInsets();
  const initialConfig = useMemo(() => readVoiceAiConfig(), []);

  const [enabled, setEnabled] = useState<boolean>(initialConfig.enabled);
  const [baseUrl, setBaseUrl] = useState<string>(initialConfig.baseUrl);
  const [model, setModel] = useState<string>(initialConfig.model);
  const [apiKey, setApiKey] = useState<string>(initialConfig.apiKey);
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [selectedPresetHint, setSelectedPresetHint] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [noticeText, setNoticeText] = useState<string>('');

  const draftConfig: VoiceAiConfig = useMemo(
    () => ({
      enabled,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim(),
    }),
    [enabled, baseUrl, model, apiKey]
  );

  const readyNow = isVoiceAiReady(draftConfig);

  const handleToggleEnabled = () => {
    setEnabled((prev) => !prev);
    setErrorText('');
    setNoticeText('');
  };

  const handleApplyPreset = (preset: VoiceAiPreset) => {
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
    setSelectedPresetHint(preset.hint || '');
    setErrorText('');
    setNoticeText('');
  };

  const handleSave = () => {
    Keyboard.dismiss();
    setErrorText('');
    setNoticeText('');

    const trimmedUrl = baseUrl.trim();
    const trimmedModel = model.trim();
    const trimmedKey = apiKey.trim();

    if (enabled) {
      if (!trimmedUrl) {
        setErrorText('请填写 API Base URL');
        return;
      }
      if (!/^https?:\/\//i.test(trimmedUrl)) {
        setErrorText('API Base URL 需以 http:// 或 https:// 开头');
        return;
      }
      if (!trimmedModel) {
        setErrorText('请填写模型名称 (Model)');
        return;
      }
      const candidate: VoiceAiConfig = {
        enabled: true,
        baseUrl: trimmedUrl,
        model: trimmedModel,
        apiKey: trimmedKey,
      };
      if (!isVoiceAiReady(candidate)) {
        setErrorText('请填写 API Key（本地 Ollama 地址可留空）');
        return;
      }
    }

    try {
      const saved = saveVoiceAiConfig({
        enabled,
        baseUrl: trimmedUrl,
        model: trimmedModel,
        apiKey: trimmedKey,
      });
      onConfigChange?.(saved);
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '配置保存失败，请重试');
    }
  };

  const handleClear = () => {
    Keyboard.dismiss();
    Alert.alert(
      '清除 AI 配置',
      '确定清除本机保存的 AI 接口地址、模型和 API Key 吗？清除后仍可正常使用内置本地语音识别。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认清除',
          style: 'destructive',
          onPress: () => {
            clearVoiceAiConfig();
            const fresh = readVoiceAiConfig();
            setEnabled(fresh.enabled);
            setBaseUrl(fresh.baseUrl);
            setModel(fresh.model);
            setApiKey(fresh.apiKey);
            setSelectedPresetHint('');
            setErrorText('');
            setNoticeText('已清除本机 AI 配置');
            onConfigChange?.(fresh);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.root} testID="voice-ai-settings-sheet">
      <SafeAreaView edges={['top', 'left', 'right']} style={{ backgroundColor: accent }}>
        <View style={[styles.header, { backgroundColor: accent }]}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => {
              Keyboard.dismiss();
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="返回语音记账"
            testID="voice-ai-back-button"
          >
            <Ionicons name="chevron-back" size={IconSizes.navigation} color={Colors.textDark} />
          </TouchableOpacity>

          <Text style={styles.headerTitle} accessibilityRole="header">
            AI 语义增强设置
          </Text>

          <View style={styles.headerBtn} />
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
          {/* Enable Switch Card */}
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.switchRow}
              onPress={handleToggleEnabled}
              activeOpacity={0.8}
              accessibilityRole="switch"
              accessibilityState={{ checked: enabled }}
              accessibilityLabel="启用 AI 深度语义理解"
              testID="voice-ai-enable-toggle"
            >
              <View style={styles.switchTextCol}>
                <Text style={styles.cardTitle}>启用 AI 深度语义理解</Text>
                <Text style={styles.statusCaption}>
                  {enabled
                    ? readyNow
                      ? '当前状态：配置完整，将优先启用 AI 语义增强'
                      : '当前状态：待补全配置项'
                    : '当前状态：仅使用内置本地离线引擎'}
                </Text>
              </View>

              <View
                style={[
                  styles.switchTrack,
                  enabled && { backgroundColor: accent, borderColor: accent },
                ]}
              >
                <View style={[styles.switchThumb, enabled && styles.switchThumbOn]} />
              </View>
            </TouchableOpacity>

            <Text style={styles.explainText}>
              默认已内置本地离线语义引擎，无需配置即可使用；开启 AI 后可更好理解复杂长句和口语模糊账单。
            </Text>
          </View>

          {/* Privacy Alert Box */}
          <View style={styles.privacyBanner}>
            <Ionicons
              name="information-circle-outline"
              size={18}
              color="#7B6200"
              style={styles.bannerIcon}
            />
            <Text style={styles.privacyText}>
              配置仅保存在本机，不会包含在 JSON/CSV 账单导出备份中。
            </Text>
          </View>

          {/* Error / Notice Banner */}
          {errorText ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color="#B42318"
                style={styles.bannerIcon}
              />
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          {noticeText ? (
            <View style={styles.noticeBanner}>
              <Ionicons
                name="checkmark"
                size={18}
                color="#067647"
                style={styles.bannerIcon}
              />
              <Text style={styles.noticeText}>{noticeText}</Text>
            </View>
          ) : null}

          {/* Quick Presets */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>快捷服务商预设</Text>
            <View style={styles.presetsWrap}>
              {VOICE_AI_PRESETS.map((preset) => {
                const isSelected =
                  baseUrl.trim() === preset.baseUrl && model.trim() === preset.model;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    style={[
                      styles.presetChip,
                      isSelected && {
                        borderColor: accent,
                        backgroundColor: softHexTint(accent, '38'),
                      },
                    ]}
                    onPress={() => handleApplyPreset(preset)}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`填入 ${preset.label} 预设`}
                    testID={`voice-ai-preset-${preset.id}`}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        isSelected && styles.presetChipTextActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {selectedPresetHint ? (
              <Text style={styles.presetHint}>{selectedPresetHint}</Text>
            ) : null}
          </View>

          {/* OpenAI-Compatible Fields */}
          <View style={styles.card}>
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>API Base URL</Text>
              <FormInput
                accent={accent}
                value={baseUrl}
                onChangeText={(val) => {
                  setBaseUrl(val);
                  setErrorText('');
                }}
                placeholder="https://api.deepseek.com/v1"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="API Base URL"
                testID="voice-ai-baseurl-input"
              />
            </View>

            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>模型名称 (Model)</Text>
              <FormInput
                accent={accent}
                value={model}
                onChangeText={(val) => {
                  setModel(val);
                  setErrorText('');
                }}
                placeholder="例如：deepseek-chat / qwen-plus / gpt-4o-mini"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="模型名称"
                testID="voice-ai-model-input"
              />
            </View>

            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>API Key</Text>
              <FormInput
                accent={accent}
                value={apiKey}
                onChangeText={(val) => {
                  setApiKey(val);
                  setErrorText('');
                }}
                placeholder="sk-...（本地 Ollama 可留空）"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry={!showApiKey}
                accessibilityLabel="API Key"
                testID="voice-ai-apikey-input"
                trailing={
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowApiKey((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                    testID="voice-ai-toggle-key-visibility"
                  >
                    <Ionicons
                      name={showApiKey ? 'eye-off-outline' : 'eye-outline'}
                      size={IconSizes.control}
                      color={Colors.textSecondary}
                    />
                  </TouchableOpacity>
                }
              />
            </View>
          </View>
        </ScrollView>

        {/* Bottom Action Footer */}
        <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            onPress={handleSave}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="保存 AI 配置"
            testID="voice-ai-save-button"
          >
            <Ionicons name="checkmark" size={IconSizes.control} color={Colors.textDark} />
            <Text style={styles.primaryBtnText}>保存配置</Text>
          </TouchableOpacity>

          <View style={styles.secondaryRow}>
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={handleClear}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="清除本机 AI 配置"
              testID="voice-ai-clear-button"
            >
              <Ionicons name="trash-outline" size={18} color="#B42318" />
              <Text style={styles.clearBtnText}>清除配置</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.returnBtn}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="返回语音记账"
              testID="voice-ai-return-button"
            >
              <Text style={styles.returnBtnText}>返回</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBtn: {
    minWidth: Layout.touch,
    minHeight: Layout.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.title,
    color: Colors.textDark,
  },
  scrollContent: {
    padding: Layout.page,
    gap: 12,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    padding: 14,
    gap: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: Layout.touch,
    gap: 12,
  },
  switchTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    ...Typography.section,
    color: Colors.textDark,
  },
  statusCaption: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  switchTrack: {
    width: 50,
    height: 28,
    borderRadius: 14,
    padding: 2,
    backgroundColor: Colors.borderRegular,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    justifyContent: 'center',
    flexShrink: 0,
  },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.cardBackground,
    alignSelf: 'flex-start',
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  explainText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFFBE6',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FDE68A',
  },
  privacyText: {
    flex: 1,
    ...Typography.caption,
    color: '#7B6200',
    lineHeight: 19,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFF4F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECDC9',
  },
  errorText: {
    flex: 1,
    ...Typography.caption,
    color: '#B42318',
    lineHeight: 19,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#ECFDF3',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ABEFC6',
  },
  noticeText: {
    flex: 1,
    ...Typography.caption,
    color: '#067647',
    lineHeight: 19,
  },
  bannerIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  sectionLabel: {
    ...Typography.bodyStrong,
    color: Colors.textDark,
  },
  presetsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: Layout.controlRadius,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    ...Typography.body,
    color: Colors.textRegular,
  },
  presetChipTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  presetHint: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  fieldBlock: {
    gap: 6,
  },
  fieldLabel: {
    ...Typography.bodyStrong,
    color: Colors.textRegular,
  },
  eyeBtn: {
    minWidth: Layout.touch,
    minHeight: Layout.touch,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  footer: {
    backgroundColor: Colors.cardBackground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderRegular,
    paddingHorizontal: Layout.page,
    paddingTop: 12,
    gap: 8,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: Layout.controlRadius,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    ...Typography.section,
    color: Colors.textDark,
    fontWeight: '500',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  clearBtn: {
    flex: 1,
    minHeight: Layout.touch,
    borderRadius: Layout.controlRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECDC9',
    backgroundColor: '#FFF4F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  clearBtnText: {
    ...Typography.body,
    color: '#B42318',
    fontWeight: '500',
  },
  returnBtn: {
    flex: 1,
    minHeight: Layout.touch,
    borderRadius: Layout.controlRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnBtnText: {
    ...Typography.body,
    color: Colors.textRegular,
    fontWeight: '500',
  },
});
