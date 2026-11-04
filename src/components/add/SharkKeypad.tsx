import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Keyboard, ScrollView, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DEFAULT_PREFERENCES } from '../../utils/advanced';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { localDateString } from '../../utils/calendar';
import { matchRemarks } from '../../utils/entryReuse';
import { calculateAmount, pressAmountKey } from '../../utils/amountEntry';

interface SharkKeypadProps {
  tagsText?: string;
  onTagsChange?: (value: string) => void;
  bookName?: string;
  initialAmount?: number;
  initialRemark?: string;
  remark?: string;
  onRemarkChange?: (remark: string) => void;
  date: string;
  onOpenDatePicker: () => void;
  onSave: (amount: number, remark: string, date: string, asTemplate: boolean, continueEntry: boolean) => boolean;
  categoryName?: string;
  categoryIcon?: string;
  remarkCandidates?: string[];
  onRemarkEditingChange?: (editing: boolean) => void;
  isEditing?: boolean;
  notice?: string;
  saveError?: string;
  children?: React.ReactNode;
}

export const SharkKeypad: React.FC<SharkKeypadProps> = ({
  tagsText = '', onTagsChange, bookName = '日常账本',
  initialAmount, initialRemark = '', remark: controlledRemark, onRemarkChange, date, onOpenDatePicker, onSave,
  categoryName = '请选择分类', categoryIcon = 'pricetag-outline', remarkCandidates = [],
  onRemarkEditingChange, isEditing = false, notice = '', saveError = '', children,
}) => {
  const { triggerHaptic, preferences = DEFAULT_PREFERENCES } = useBookkeeping();
  const { height, width } = useWindowDimensions();
  const compact = height < 650;
  const landscape = width > height && height < 500;
  const tagInput = useRef<TextInput>(null);
  const remarkInput = useRef<TextInput>(null);
  const submitLocked = useRef(false);
  const [remarkEditing, setRemarkEditing] = useState(false);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [localRemark, setLocalRemark] = useState(initialRemark);
  const remark = controlledRemark ?? localRemark;
  const setRemark = (value: string) => { setLocalRemark(value); onRemarkChange?.(value); };
  const [amountError, setAmountError] = useState('');
  const [expression, setExpression] = useState(initialAmount && initialAmount > 0 ? initialAmount.toString() : '0');
  const result = calculateAmount(expression);
  const hasOperator = /[+-]/.test(expression);
  const dateLabel = (() => {
    if (date === localDateString()) return '今天';
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (date === localDateString(yesterday)) return '昨天';
    return date.replace(/-/g, '/');
  })();

  const finishRemark = () => {
    remarkInput.current?.blur();
    Keyboard.dismiss();
    setRemarkEditing(false);
    onRemarkEditingChange?.(false);
  };
  const handleKeyPress = (key: string) => {
    finishRemark();
    const next = pressAmountKey(expression, key);
    setExpression(next.expression);
    setAmountError(next.error);
    if (next.expression !== expression) submitLocked.current = false;
    triggerHaptic(next.error ? 'warning' : 'impact');
  };
  const handleSave = (continueEntry: boolean) => {
    if (submitLocked.current) return;
    if (result.cents === null || result.cents <= 0) {
      setAmountError(result.error || '请输入大于 0 的金额');
      triggerHaptic('warning');
      return;
    }
    finishRemark();
    submitLocked.current = true;
    const saved = onSave(result.cents / 100, remark.trim(), date, saveAsTemplate, continueEntry);
    if (!saved) {
      submitLocked.current = false;
      return;
    }
    if (continueEntry) {
      setExpression('0');
      setRemark('');
      onTagsChange?.('');
      setSaveAsTemplate(false);
      setAmountError('');
      // Keep the guard until the next amount key or a reuse selection changes the draft.
    }
  };
  const openDatePicker = () => {
    finishRemark();
    triggerHaptic('selection');
    onOpenDatePicker();
  };
  const suggestions = remarkEditing ? matchRemarks(remarkCandidates, remark) : [];
  const keyRows = [
    ['7', '8', '9', '日期'],
    ['4', '5', '6', '+'],
    ['1', '2', '3', '-'],
    ['清除', '0', '.', '='],
  ];

  return <View style={styles.surface}>
    <View style={[styles.entryBody, landscape && styles.landscapeBody]}>
      <View style={styles.draftColumn}>
    <View style={[styles.amountPanel, compact && styles.compactAmount]}>
      <View style={styles.amountHeading}>
        <Text style={styles.amountLabel} numberOfLines={1}>金额 · {bookName}</Text>
        <TouchableOpacity style={styles.dateButton} onPress={openDatePicker} accessibilityRole="button" accessibilityLabel={`记账日期 ${date}，选择日期`}>
          <Ionicons name="calendar-outline" size={16} color={Colors.textRegular} />
          <Text style={styles.dateText}>{dateLabel}</Text>
          <Ionicons name="chevron-down" size={13} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <View style={[styles.amountLine, compact && { minHeight: 44 }]}>
        <Text style={styles.currency}>¥</Text>
        <Text testID="entry-amount" style={[styles.amountValue, compact && { fontSize: 34, lineHeight: 44 }]} numberOfLines={1} adjustsFontSizeToFit>{expression}</Text>
        <TouchableOpacity style={styles.backspaceButton} onPress={() => handleKeyPress('⌫')} accessibilityRole="button" accessibilityLabel="删除一位">
          <Ionicons name="backspace-outline" size={23} color="#777D84" />
        </TouchableOpacity>
      </View>
      {hasOperator && result.cents !== null ? <Text style={styles.calculation} accessibilityLiveRegion="polite">合计 ¥{(result.cents / 100).toFixed(2)}</Text> : null}
      <View style={[styles.metaRow, compact && { minHeight: 30 }]}>
        <View style={styles.categorySummary}>
          <View style={styles.categoryIcon}><Ionicons name={categoryIcon as any} size={17} color={Colors.textDark} /></View>
          <Text style={styles.categoryName} numberOfLines={1}>{categoryName}</Text>
        </View>
        <TouchableOpacity style={styles.templateToggle} accessibilityRole="button" accessibilityLabel="填写记账标签" onPress={() => { setRemarkEditing(true); setTimeout(() => tagInput.current?.focus(), 0); }}>
          <Text style={styles.templateText} numberOfLines={1}>{tagsText ? '# ' + tagsText : '＋ 标签'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.templateToggle} onPress={() => setSaveAsTemplate(value => !value)}
          accessibilityRole="checkbox" accessibilityLabel="存为常用" accessibilityState={{ checked: saveAsTemplate }}>
          <Ionicons name={saveAsTemplate ? 'bookmark' : 'bookmark-outline'} size={17} color={saveAsTemplate ? '#987200' : Colors.textSecondary} />
          <Text style={styles.templateText}>存为常用</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.remarkFrame, compact && { minHeight: 36 }, remarkEditing && styles.remarkFocused]}>
        <Ionicons name="create-outline" size={17} color={Colors.textSecondary} />
        <TextInput ref={remarkInput} testID="entry-remark-input"
          style={[styles.remarkInput, compact && !remarkEditing && { height: 34 }, remarkEditing && styles.remarkInputExpanded]}
          placeholder="添加备注（选填）" placeholderTextColor="#94999F"
          selectionColor="#D8AB16" underlineColorAndroid="transparent"
          value={remark} onChangeText={setRemark} maxLength={120}
          multiline numberOfLines={2} submitBehavior="blurAndSubmit" accessibilityLabel="备注" returnKeyType="done"
          onFocus={() => { setRemarkEditing(true); onRemarkEditingChange?.(true); }}
          onSubmitEditing={finishRemark} />
        {remark ? <TouchableOpacity style={styles.clearRemark} onPress={() => { setRemark(''); remarkInput.current?.focus(); }}
          accessibilityRole="button" accessibilityLabel="清空备注"><Ionicons name="close-circle" size={19} color="#A0A5AC" /></TouchableOpacity> : null}
      </View>
    </View>
        {remarkEditing ? <ScrollView style={styles.remarkSpace} keyboardShouldPersistTaps="handled">
      <View style={styles.remarkHeader}>
        <Text style={styles.remarkTitle}>备注 · 选填</Text>
        <TouchableOpacity style={styles.finishRemark} onPress={finishRemark} accessibilityRole="button" accessibilityLabel="完成备注"><Text style={styles.finishText}>完成</Text></TouchableOpacity>
      </View>
      {suggestions.length ? <>
        <Text style={styles.suggestionsLabel}>{categoryName} · 历史备注</Text>
        <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestions}>
          {suggestions.map(note => <TouchableOpacity key={note} style={styles.suggestionChip}
            onPress={() => { setRemark(note); finishRemark(); triggerHaptic('selection'); }}
            accessibilityRole="button" accessibilityLabel={`使用备注 ${note}`}><Text style={styles.suggestionText} numberOfLines={1}>{note}</Text></TouchableOpacity>)}
        </ScrollView>
      </> : null}
      <Text style={styles.characterCount}>{remark.length} / 120</Text>
      <Text style={styles.suggestionsLabel}>标签 · 空格分隔，最多 8 个</Text>
      <TextInput ref={tagInput} style={styles.tagsInput} value={tagsText} onChangeText={onTagsChange} placeholder="例如：旅行 家庭 可报销" accessibilityLabel="记账标签" maxLength={160} returnKeyType="done" onSubmitEditing={finishRemark} />
    </ScrollView> : <View style={styles.selectorSlot}>{children}</View>}
      </View>
      {!remarkEditing ? <View style={[styles.keypadColumn, landscape && styles.landscapeKeys]}>
      <View style={styles.keysGrid} testID="amount-keypad">
        {keyRows.map((row, index) => <View key={index} style={styles.keyRow}>
          {row.map(key => <TouchableOpacity key={key} style={[styles.keyBtn, compact && { height: 40 }, ['+', '-', '清除', '='].includes(key) && styles.functionKey, key === '=' && styles.equalKey, key === '日期' && styles.dateKey]}
            onPress={key === '日期' ? openDatePicker : () => handleKeyPress(key)} accessibilityRole="button"
            testID={key === '日期' ? 'keypad-date-button' : undefined}
            accessibilityLabel={key === '日期' ? `键盘选择日期 ${date}` : key === '清除' ? '清除金额' : key === '=' ? '计算结果' : key === '+' ? '加号' : key === '-' ? '减号' : key === '.' ? '小数点' : `数字 ${key}`}>
            {key === '日期' ? <>
              <View style={styles.dateKeyHeading}><Ionicons name="calendar-outline" size={14} color="#8B6B11" /><Text style={styles.dateKeyLabel}>日期</Text></View>
              <Text style={styles.dateKeyValue} numberOfLines={1}>{dateLabel === '今天' || dateLabel === '昨天' ? dateLabel : date.slice(5).replace('-', '/')}</Text>
            </> : <Text style={[styles.keyText, key === '=' && styles.equalText]}>{key === '清除' ? 'C' : key}</Text>}
          </TouchableOpacity>)}
        </View>)}
      </View>
      </View> : null}
    </View>
    {amountError || saveError ? <Text accessibilityRole="alert" style={styles.error}>{amountError || saveError}</Text> : notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    <View style={[styles.actions, compact && { paddingTop: 5, paddingBottom: 5 }]}>
      {!isEditing ? <TouchableOpacity style={[styles.continueButton, compact && { minHeight: 44 }]} onPress={() => handleSave(true)}
        accessibilityRole="button" accessibilityLabel="保存并继续记账"><Text style={styles.continueText}>保存再记</Text></TouchableOpacity> : null}
      <TouchableOpacity style={[styles.saveButton, { backgroundColor: preferences.accent }, compact && { minHeight: 44 }]} onPress={() => handleSave(false)}
        accessibilityRole="button" accessibilityLabel="保存账单"><Text style={styles.saveText}>{isEditing ? '保存修改' : '保存'}</Text></TouchableOpacity>
    </View>
  </View>;
};

const styles = StyleSheet.create({
  entryBody: { flex: 1, minHeight: 0 },
  landscapeBody: { flexDirection: 'row' },
  draftColumn: { flex: 1, minHeight: 0, minWidth: 0 },
  keypadColumn: { flexShrink: 0 },
  landscapeKeys: { flex: 1, justifyContent: 'flex-end' },
  compactAmount: { paddingTop: 2, paddingBottom: 4, paddingHorizontal: 12 },
  tagsInput: { minHeight: 42, fontSize: 16, color: Colors.textDark, backgroundColor: '#F5F6F8', borderRadius: 8, paddingHorizontal: 10, marginVertical: 8 },
  surface: { flex: 1, minHeight: 0, backgroundColor: '#FFFFFF' },
  amountPanel: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#F1F1F1' },
  amountHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  amountLabel: { flex: 1, minWidth: 0, marginRight: 8, fontSize: 13, color: Colors.textSecondary },
  dateButton: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: '#F5F5F2' },
  dateText: { fontSize: 13, color: Colors.textRegular, fontWeight: '500' },
  amountLine: { flexDirection: 'row', alignItems: 'baseline', minHeight: 54, overflow: 'hidden' },
  currency: { fontSize: 24, fontWeight: '600', color: Colors.textDark, marginRight: 8 },
  amountValue: { flex: 1, minWidth: 0, fontSize: 40, lineHeight: 52, fontWeight: '700', color: Colors.textDark, fontVariant: ['tabular-nums'] },
  backspaceButton: { width: 44, height: 44, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  calculation: { fontSize: 12, color: '#856600', textAlign: 'right', marginTop: -4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 38, gap: 8 },
  categorySummary: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 },
  categoryIcon: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#FFF4BF' },
  categoryName: { flexShrink: 1, color: Colors.textRegular, fontSize: 13 },
  templateToggle: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 5, flexShrink: 1, maxWidth: 120 },
  templateText: { fontSize: 12, color: Colors.textSecondary },
  remarkFrame: { flexDirection: 'row', alignItems: 'center', minHeight: 42, paddingLeft: 12, borderRadius: 10, backgroundColor: '#F6F7F8', borderWidth: 1, borderColor: '#F6F7F8' },
  remarkFocused: { alignItems: 'flex-start', backgroundColor: '#FFFDF3', borderColor: '#EAD78A', paddingTop: 12 },
  remarkInput: { flex: 1, minWidth: 0, fontSize: 16, color: Colors.textDark, height: 40, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 0 },
  remarkInputExpanded: { height: 86, paddingTop: 0, textAlignVertical: 'top' },
  clearRemark: { width: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  selectorSlot: { flex: 1, minHeight: 0 },
  keysGrid: { padding: 6, gap: 4, backgroundColor: '#F2F3F4', flexShrink: 0 },
  keyRow: { flexDirection: 'row', gap: 4 },
  keyBtn: { flex: 1, height: 47, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: '#FFFFFF' },
  functionKey: { backgroundColor: '#E8EBEE' }, equalKey: { backgroundColor: '#FFF2AF' },
  dateKey: { backgroundColor: '#FFF5CB', gap: 1 },
  dateKeyHeading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dateKeyLabel: { fontSize: 12, fontWeight: '600', color: '#8B6B11' },
  dateKeyValue: { fontSize: 11, color: '#8B6B11', fontVariant: ['tabular-nums'] },
  keyText: { fontSize: 22, fontWeight: '500', color: Colors.textDark }, equalText: { fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 9, paddingBottom: 7, borderTopWidth: 1, borderTopColor: '#ECECEC', backgroundColor: '#FFFFFF', flexShrink: 0 },
  continueButton: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F4F1', borderRadius: 12 },
  continueText: { color: Colors.textDark, fontSize: 15, fontWeight: '600' },
  saveButton: { flex: 1.25, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primaryYellow, borderRadius: 12 },
  saveText: { color: Colors.textDark, fontSize: 16, fontWeight: '700' },
  error: { backgroundColor: '#FFF1F0', color: '#B42318', fontSize: 12, paddingHorizontal: 14, paddingVertical: 5 },
  notice: { backgroundColor: '#FFFBE6', color: '#7B6200', fontSize: 12, paddingHorizontal: 14, paddingVertical: 5 },
  remarkSpace: { flex: 1, minHeight: 0, paddingHorizontal: 18 },
  remarkHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  remarkTitle: { fontSize: 14, color: Colors.textSecondary },
  finishRemark: { minHeight: 40, minWidth: 70, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#FFF2AF' },
  finishText: { fontSize: 14, fontWeight: '600', color: Colors.textDark },
  suggestionsLabel: { fontSize: 12, color: Colors.textSecondary, marginTop: 6 },
  suggestions: { gap: 6, paddingVertical: 8 },
  suggestionChip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#F3F4F6', maxWidth: 160 },
  suggestionText: { fontSize: 13, color: Colors.textRegular },
  characterCount: { textAlign: 'right', fontSize: 11, color: Colors.textSecondary },
});
