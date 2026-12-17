import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable, TextInput, Keyboard, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Typography, Colors, IconSizes, Layout } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { DEFAULT_HEADER_TITLE, MAX_HEADER_TITLE_LENGTH, normalizeHeaderTitle } from '../../utils/advanced';
import { Alert } from './AppDialog';
import { VoiceWaveIcon } from '../voice/VoiceWaveIcon';

const DOUBLE_TAP_DELAY = 400;

interface SharkHeaderProps {
  onOpenMonthPicker: () => void;
  onToggleSearch: () => void;
  searchOpen: boolean;
  onOpenVoice?: () => void;
  voiceOpen?: boolean;
}

export const SharkHeader: React.FC<SharkHeaderProps> = ({
  onOpenMonthPicker,
  onToggleSearch,
  searchOpen,
  onOpenVoice,
  voiceOpen,
}) => {
  const { currentYear, currentMonth, monthlySummary, preferences, updatePreferences, triggerHaptic, money } = useBookkeeping();
  const headerTitle = preferences?.headerTitle || DEFAULT_HEADER_TITLE;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(headerTitle);
  const lastTapRef = useRef(0);
  const closingRef = useRef(false);

  const startEditing = () => {
    closingRef.current = false;
    setDraft(headerTitle);
    setEditing(true);
    triggerHaptic?.('selection');
  };

  const handleTitlePress = () => {
    const now = Date.now();
    if (now - lastTapRef.current <= DOUBLE_TAP_DELAY) {
      lastTapRef.current = 0;
      startEditing();
      return;
    }
    lastTapRef.current = now;
  };

  const cancelEdit = () => {
    closingRef.current = true;
    setDraft(headerTitle);
    setEditing(false);
    Keyboard.dismiss();
  };

  const commitEdit = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    const nextTitle = normalizeHeaderTitle(draft);
    if (nextTitle !== headerTitle) {
      try {
        updatePreferences({ headerTitle: nextTitle });
        triggerHaptic?.('success');
      } catch {
        closingRef.current = false;
        Alert.alert('保存失败', '表头未能保存，请重试。');
        return;
      }
    }
    setDraft(nextTitle);
    setEditing(false);
    Keyboard.dismiss();
  };

  const preventBlurOnWeb = Platform?.OS === 'web'
    ? { onMouseDown: (event: React.MouseEvent) => event.preventDefault() }
    : {};

  return <View style={[styles.header, { backgroundColor: preferences.accent }]}>
    <SafeAreaView edges={['top', 'left', 'right']}>
      <View style={styles.titleBar}>
        {editing ? <>
          <TouchableOpacity style={styles.titleAction} onPress={cancelEdit} {...preventBlurOnWeb}
            accessibilityRole="button" accessibilityLabel="取消修改表头">
            <Ionicons name="close-outline" size={IconSizes.control} color={Colors.textDark} />
          </TouchableOpacity>
          <TextInput
            testID="home-header-title-input"
            style={styles.titleInput}
            value={draft}
            onChangeText={setDraft}
            placeholder={DEFAULT_HEADER_TITLE}
            placeholderTextColor={Colors.textSecondary}
            selectionColor={Colors.textDark}
            underlineColorAndroid="transparent"
            maxLength={MAX_HEADER_TITLE_LENGTH}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            accessibilityLabel="自定义首页表头"
            onSubmitEditing={commitEdit}
            onBlur={commitEdit}
            onKeyPress={event => { if (event.nativeEvent.key === 'Escape') cancelEdit(); }}
          />
          <TouchableOpacity style={styles.titleAction} onPress={commitEdit} {...preventBlurOnWeb}
            accessibilityRole="button" accessibilityLabel="保存首页表头">
            <Ionicons name="checkmark" size={IconSizes.control} color={Colors.textDark} />
          </TouchableOpacity>
        </> : <>
          {onOpenVoice ? (
            <View style={styles.headerSideLeft}>
              <TouchableOpacity style={styles.voiceTouch} onPress={onOpenVoice} testID="home-voice-button"
                activeOpacity={0.72} accessibilityRole="button" accessibilityLabel="语音记账"
                accessibilityState={{ expanded: !!voiceOpen }}>
                <View style={[styles.voicePill, voiceOpen && styles.voicePillActive]}>
                  <VoiceWaveIcon size={14} color={Colors.textDark} active={!!voiceOpen} />
                  <Text style={styles.voiceLabel} numberOfLines={1}>语音</Text>
                </View>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.titleSpacer} />
          )}
          <Pressable style={styles.titleTouch} onPress={handleTitlePress} testID="home-header-title"
            accessibilityRole="button" accessibilityLabel={headerTitle} accessibilityHint="双击自定义表头">
            <Text style={styles.title} numberOfLines={1} selectable={false}>{headerTitle}</Text>
          </Pressable>
          <View style={onOpenVoice ? styles.headerSideRight : undefined}>
            <TouchableOpacity style={styles.search} onPress={onToggleSearch} accessibilityRole="button"
              accessibilityLabel={searchOpen ? '收起账单搜索' : '打开账单搜索'} accessibilityState={{ expanded: searchOpen }}>
              <Ionicons name={searchOpen ? 'close-outline' : 'search-outline'} size={IconSizes.control} color={Colors.textDark} />
            </TouchableOpacity>
          </View>
        </>}
      </View>
      <View style={styles.overview}>
        <TouchableOpacity style={styles.monthColumn} onPress={onOpenMonthPicker} accessibilityRole="button" accessibilityLabel={`选择账单月份 ${currentYear}年${currentMonth}月`}>
          <Text style={styles.label}>{currentYear}年</Text>
          <View style={styles.monthRow}>
            <Text style={styles.month}>{currentMonth}<Text style={styles.monthUnit}>月</Text></Text>
            <Ionicons name="chevron-down" size={13} color={Colors.textDark} />
          </View>
        </TouchableOpacity>
        <View style={styles.divider} />
        <View style={styles.stat}>
          <Text style={styles.label}>收入</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>{money(monthlySummary.totalIncome)}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.label}>支出</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>{money(monthlySummary.totalExpense)}</Text>
        </View>
      </View>
    </SafeAreaView>
  </View>;
};

const styles = StyleSheet.create({
  header: { backgroundColor: Colors.primaryYellow },
  titleBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  titleSpacer: { width: 44 },
  headerSideLeft: { minWidth: 72, alignItems: 'flex-start', justifyContent: 'center' },
  headerSideRight: { minWidth: 72, alignItems: 'flex-end', justifyContent: 'center' },
  voiceTouch: { minHeight: 44, paddingLeft: 4, alignItems: 'flex-start', justifyContent: 'center' },
  voicePill: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(34, 34, 34, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(34, 34, 34, 0.1)',
  },
  voicePillActive: {
    backgroundColor: 'rgba(34, 34, 34, 0.15)',
  },
  voiceLabel: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: Colors.textDark },
  search: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleTouch: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  title: { maxWidth: '100%', textAlign: 'center', ...Typography.title, color: Colors.textDark, letterSpacing: 0 },
  titleInput: {
    flex: 1,
    minWidth: 0,
    height: 38,
    paddingHorizontal: 12,
    paddingVertical: 0,
    borderRadius: Layout.controlRadius,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(34, 34, 34, 0.16)',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
    color: Colors.textDark,
    textAlign: 'center',
    ...(Platform?.OS === 'web' ? { outlineWidth: 0 } : {}),
  },
  overview: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 22, paddingTop: 14, paddingBottom: 24 },
  monthColumn: { minWidth: 68, minHeight: 56 },
  label: { color: '#7A6B27', fontSize: 12, marginBottom: 9 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32 },
  month: { fontSize: 28, lineHeight: 36, fontWeight: '400', color: Colors.textDark },
  monthUnit: { fontSize: 16, fontWeight: '400' },
  divider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: 'rgba(90, 75, 0, 0.22)', marginHorizontal: 15, marginBottom: 1 },
  stat: { flex: 1, minWidth: 0, paddingLeft: 10 },
  amount: { ...Typography.stat, color: Colors.textDark, fontVariant: ['tabular-nums'] },
});
