import { useEntryDimensions } from '../../hooks/useEntryDimensions';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Keyboard, ScrollView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DEFAULT_PREFERENCES } from '../../utils/advanced';
import { Typography, Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { localDateString } from '../../utils/calendar';
import { calculateAmount, pressAmountKey } from '../../utils/amountEntry';
import { FormInput } from '../common/FormInput';
import { KeypadTransition } from './KeypadTransition';
import { EntryBackdrop } from './EntryBackdrop';

interface SharkKeypadProps {
  tagsText?: string;
  onTagsChange?: (value: string) => void;
  initialAmount?: number;
  initialRemark?: string;
  remark?: string;
  onRemarkChange?: (remark: string) => void;
  date: string;
  onOpenDatePicker: () => void;
  onSave: (amount: number, remark: string, date: string, asTemplate: boolean, continueEntry: boolean) => boolean;
  onSaveAsTemplateNow?: (amount: number, remark: string) => void;
  categoryName?: string;
  remarkCandidates?: string[];
  onRemarkEditingChange?: (editing: boolean) => void;
  onDraftChange?: (draft: { expression: string; saveAsTemplate: boolean }) => void;
  isEditing?: boolean;
  notice?: string;
  saveError?: string;
  children?: React.ReactNode;
}

export const SharkKeypad: React.FC<SharkKeypadProps> = ({
  tagsText = '', onTagsChange, initialAmount, initialRemark = '', remark: controlledRemark, onRemarkChange,
  date, onOpenDatePicker, onSave, onSaveAsTemplateNow, categoryName = '', remarkCandidates = [], onDraftChange, onRemarkEditingChange,
  isEditing = false, notice = '', saveError = '', children,
}) => {
  const { triggerHaptic, preferences = DEFAULT_PREFERENCES } = useBookkeeping();
  const { height, width } = useEntryDimensions();
  const compact = height < 650;
  const landscape = width > height && height < 500;
  const tagInput = useRef<TextInput>(null);
  const remarkInput = useRef<TextInput>(null);
  const submitLocked = useRef(false);
  const [remarkEditing, setRemarkEditing] = useState(false);
  const [moreOptions, setMoreOptions] = useState(false);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [localRemark, setLocalRemark] = useState(initialRemark);
  const remark = controlledRemark ?? localRemark;
  const setRemark = (value: string) => {
    if (controlledRemark === undefined) setLocalRemark(value);
    onRemarkChange?.(value);
  };
  const [amountError, setAmountError] = useState('');
  const [expression, setExpression] = useState(initialAmount && initialAmount > 0 ? initialAmount.toString() : '0');
  const [replaceInitialAmount, setReplaceInitialAmount] = useState(Boolean(isEditing && initialAmount && initialAmount > 0));
  useEffect(() => { onDraftChange?.({ expression, saveAsTemplate }); }, [expression, saveAsTemplate, onDraftChange]);
  const result = calculateAmount(expression);
  const hasOperator = /[+-]/.test(expression);
  const dateLabel = (() => {
    if (date === localDateString()) return '今天';
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    if (date === localDateString(yesterday)) return '昨天';
    return date.slice(0, 4) === localDateString().slice(0, 4) ? date.slice(5).replace('-', '/') : date.replace(/-/g, '/');
  })();
  const finishRemark = () => {
    remarkInput.current?.blur(); tagInput.current?.blur(); Keyboard.dismiss(); setRemarkEditing(false); onRemarkEditingChange?.(false);
  };
  const handleKeyPress = (key: string) => {
    finishRemark();
    const next = pressAmountKey(expression, key, replaceInitialAmount);
    setExpression(next.expression); setAmountError(next.error);
    if (replaceInitialAmount) setReplaceInitialAmount(false);
    if (next.expression !== expression) submitLocked.current = false;
    triggerHaptic(next.error ? 'warning' : 'impact');
  };
  const handleSave = (continueEntry = false) => {
    if (submitLocked.current) return;
    if (result.cents === null || result.cents <= 0) {
      setAmountError(result.error || '请输入大于 0 的金额'); triggerHaptic('warning'); return;
    }
    setAmountError(''); finishRemark(); submitLocked.current = true;
    if (!onSave(result.cents / 100, remark.trim(), date, saveAsTemplate, continueEntry)) {
      submitLocked.current = false; return;
    }
    if (continueEntry) {
      setExpression('0'); setRemark(''); onTagsChange?.(''); setSaveAsTemplate(false); setMoreOptions(false);
    }
  };
  const handleSaveTemplate = () => {
    if (result.cents === null || result.cents <= 0) {
      setAmountError(result.error || '请输入大于 0 的金额'); triggerHaptic('warning'); return;
    }
    setAmountError(''); finishRemark();
    onSaveAsTemplateNow?.(result.cents / 100, remark.trim());
  };
  const openDatePicker = () => { finishRemark(); triggerHaptic('selection'); onOpenDatePicker(); };
  const suggestions = remarkCandidates.slice(0, 10);
  const keyRows = [['7', '8', '9', '日期'], ['4', '5', '6', '+'], ['1', '2', '3', '-'], ['.', '0', '⌫', '完成']];

  return <View style={styles.surface}>
    <View style={[styles.body, landscape && styles.landscape]}>
      <View style={styles.selection}>
        <View style={styles.categoryBackdrop} pointerEvents={remarkEditing ? 'none' : 'auto'}>{children}</View>
        <EntryBackdrop visible={remarkEditing} onDismiss={finishRemark} testID="entry-category-backdrop" />
      </View>
      <View style={[styles.dock, landscape && styles.landscapeDock]}>
        {moreOptions ? <ScrollView style={styles.notes} keyboardShouldPersistTaps="handled">
          {moreOptions ? <View style={styles.extraOptions}>
            <FormInput ref={tagInput} compact value={tagsText} onChangeText={onTagsChange} placeholder="标签，用空格分隔" accessibilityLabel="记账标签" maxLength={160} onSubmitEditing={finishRemark} />
            {!(isEditing && onSaveAsTemplateNow) ? <TouchableOpacity style={styles.optionRow} accessibilityRole="checkbox" accessibilityLabel="存为常用" accessibilityState={{ checked: saveAsTemplate }} onPress={() => setSaveAsTemplate(value => !value)}>
              <Ionicons name={saveAsTemplate ? 'checkbox' : 'square-outline'} size={20} color={Colors.textSecondary} /><Text style={styles.optionText}>存为常用</Text>
            </TouchableOpacity> : null}
            {!isEditing ? <TouchableOpacity style={styles.optionRow} onPress={() => handleSave(true)} accessibilityRole="button" accessibilityLabel="保存并继续记账"><Text style={styles.optionText}>保存这一笔，继续记账</Text><Ionicons name="arrow-forward" size={18} color={Colors.textSecondary} /></TouchableOpacity> : null}
          </View> : null}
        </ScrollView> : null}
        <View style={[styles.amountPanel, compact && styles.compactAmount]}>
          {hasOperator && result.cents !== null ? <Text style={styles.total} accessibilityLiveRegion="polite">合计 {(result.cents / 100).toFixed(2)}</Text> : null}
          <View style={styles.amountRow}>
          <TouchableOpacity style={[styles.moreButton, remarkEditing && styles.hiddenMore]} disabled={remarkEditing} aria-hidden={remarkEditing}
            onPress={() => setMoreOptions(value => !value)} accessibilityRole="button" accessibilityLabel="更多记账选项" aria-expanded={moreOptions} accessibilityState={{ expanded: moreOptions }}>
            <Ionicons name={moreOptions ? 'chevron-up' : 'ellipsis-horizontal'} size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
          {isEditing && onSaveAsTemplateNow ? <TouchableOpacity style={[styles.templateButton, remarkEditing && styles.hiddenMore]} disabled={remarkEditing} aria-hidden={remarkEditing}
            onPress={handleSaveTemplate} accessibilityRole="button" accessibilityLabel="账单存为常用">
            <Ionicons name="star-outline" size={16} color={Colors.textRegular} />
            <Text style={styles.templateButtonText}>存为常用</Text>
          </TouchableOpacity> : null}
          <TouchableOpacity style={styles.amountTouch} activeOpacity={1} onPress={finishRemark} accessibilityRole="button" accessibilityLabel="填写金额">
          <Text testID="entry-amount" accessibilityLabel={`记账金额 ${expression}`} style={[styles.amount, compact && styles.compactAmountText]} numberOfLines={1} adjustsFontSizeToFit>{expression === '0' ? '0.00' : expression}</Text>
          </TouchableOpacity>
          </View>
          <View testID="entry-remark-frame" style={styles.remarkFrame}>
            <Text style={styles.remarkLabel}>备注：</Text>
            <TextInput ref={remarkInput} testID="entry-remark-input" style={styles.remarkInput} selectionColor={Colors.blueAccent}
            underlineColorAndroid="transparent" placeholderTextColor={Colors.textPlaceholder} autoComplete="off"
            placeholder="点击填写备注" value={remark} onChangeText={setRemark} maxLength={120}
            numberOfLines={1} accessibilityLabel="备注" returnKeyType="done" submitBehavior="blurAndSubmit"
            onFocus={() => { setRemarkEditing(true); onRemarkEditingChange?.(true); }}
            onBlur={() => { setRemarkEditing(false); onRemarkEditingChange?.(false); }} onSubmitEditing={finishRemark} />
          </View>
        </View>
        {suggestions.length ? <ScrollView horizontal style={styles.suggestionStrip} contentContainerStyle={styles.suggestions}
          keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} accessibilityLabel={`${categoryName}快捷备注，最多10个，左右滑动`} testID="remark-shortcuts">
          {suggestions.map(value => <TouchableOpacity key={value}
            {...(Platform.OS === 'web' ? { onMouseDown: (event: React.MouseEvent) => event.preventDefault() } : {})}
            activeOpacity={1} hitSlop={{ top: 4, bottom: 4 }} style={styles.suggestion}
            onPress={() => { setRemark(value); if (!remarkInput.current?.isFocused()) remarkInput.current?.focus(); triggerHaptic('selection'); }} accessibilityRole="button" accessibilityLabel={`使用备注 ${value}`}>
            <Text style={styles.suggestionText} numberOfLines={1}>{value}</Text>
          </TouchableOpacity>)}
        </ScrollView> : null}
        {amountError || saveError ? <Text accessibilityRole="alert" style={styles.error}>{amountError || saveError}</Text> : notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        <KeypadTransition editing={remarkEditing}>
        <View style={styles.keysGrid} testID="amount-keypad">
          {keyRows.map((row, index) => <View key={index} style={styles.keyRow}>{row.map(key => <TouchableOpacity key={key}
            style={[styles.key, { height: landscape ? 48 : compact ? 48 : 58 }, key === '完成' && { backgroundColor: preferences.accent }]}
            onPress={key === '日期' ? openDatePicker : key === '完成' ? () => handleSave() : () => handleKeyPress(key)}
            onLongPress={key === '⌫' ? () => handleKeyPress('清除') : undefined}
            accessibilityRole="button" accessibilityHint={key === '⌫' ? '长按清空金额' : undefined}
            testID={key === '日期' ? 'keypad-date-button' : undefined}
            accessibilityLabel={key === '日期' ? `键盘选择日期 ${date}` : key === '完成' ? '保存账单' : key === '⌫' ? '删除一位' : key === '+' ? '加号' : key === '-' ? '减号' : key === '.' ? '小数点' : `数字 ${key}`}>
            {key === '日期' ? <View style={styles.dateKey}><Ionicons name="calendar-outline" size={18} color={Colors.textRegular} /><Text style={styles.dateText} numberOfLines={1} adjustsFontSizeToFit>{dateLabel}</Text></View>
              : key === '⌫' ? <Ionicons name="backspace-outline" size={24} color={Colors.textDark} />
              : <Text style={[styles.keyText, key === '完成' && styles.completeText]}>{key}</Text>}
          </TouchableOpacity>)}</View>)}
        </View>
        </KeypadTransition>
      </View>
    </View>
  </View>;
};

const styles = StyleSheet.create({
  surface: { flex: 1, minHeight: 0, backgroundColor: '#FFFFFF' },
  body: { flex: 1, minHeight: 0 }, landscape: { flexDirection: 'row' },
  categoryBackdrop: { flex: 1, minHeight: 0 },
  selection: { flex: 1, minHeight: 0, minWidth: 0 },
  dock: { flexShrink: 0, backgroundColor: '#FFFFFF', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderLight },
  landscapeDock: { width: '48%', alignSelf: 'flex-end', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: Colors.borderLight },
  amountPanel: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 4 }, compactAmount: { paddingTop: 2, paddingBottom: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  amountTouch: { flex: 1, minWidth: 0 },
  moreButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -6 },
  templateButton: { minHeight: 36, paddingHorizontal: 8, borderRadius: 6, backgroundColor: Colors.background, flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 6 },
  templateButtonText: { ...Typography.caption, color: Colors.textRegular },
  hiddenMore: { opacity: 0 },
  amount: { ...Typography.amount, color: Colors.textDark, textAlign: 'right' },
  compactAmountText: { fontSize: 28, lineHeight: 36 },
  total: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right', paddingTop: 2 },
  remarkFrame: { height: 36, minHeight: 36, minWidth: 0, flexDirection: 'row', borderWidth: 0, borderRadius: 3, backgroundColor: Colors.background, paddingHorizontal: 10, gap: 6, alignItems: 'center' },
  remarkLabel: { ...Typography.label, color: Colors.textRegular },
  remarkInput: { flex: 1, minWidth: 0, minHeight: 36, height: 36, paddingVertical: 6, paddingHorizontal: 0, fontSize: 16, lineHeight: 24, color: Colors.textDark, backgroundColor: 'transparent' },
  keysGrid: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderRegular },
  keyRow: { flexDirection: 'row' },
  key: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderLight, backgroundColor: '#FFFFFF' },
  keyText: { ...Typography.keypad, color: Colors.textDark }, completeText: { fontSize: 18 },
  dateKey: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, width: '100%' },
  dateText: { fontSize: 14, color: Colors.textRegular, flexShrink: 1 },
  error: { color: '#B42318', backgroundColor: '#FFF4F2', fontSize: 12, paddingHorizontal: 12, paddingVertical: 5 },
  notice: { color: '#7B6200', backgroundColor: '#FFFBE6', fontSize: 12, paddingHorizontal: 12, paddingVertical: 5 },
  notes: { maxHeight: 170, paddingHorizontal: 18 },
  suggestionStrip: { flexGrow: 0, flexShrink: 0, height: 36, maxHeight: 36 },
  suggestions: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 12 },
  suggestion: { height: 28, minHeight: 28, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 4, backgroundColor: '#F5F5F5', maxWidth: 180 },
  suggestionText: { ...Typography.label, color: Colors.textRegular },
  extraOptions: { paddingBottom: 12 }, optionRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionText: { ...Typography.label, color: Colors.textRegular },
});
