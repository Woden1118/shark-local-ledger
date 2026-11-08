import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { Typography, Colors, Layout } from '../../constants/theme';
import { CalendarDate, calendarDateString, clampCalendarDate, daysInMonth, localDateString } from '../../utils/calendar';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { DateWheel } from './DateWheel';

interface Props {
  value: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}

// Keep the date as a draft until confirmation; render inside the entry sheet.
export function TransactionDatePicker({ value, onSelect, onClose }: Props) {
  const { triggerHaptic } = useBookkeeping();
  const { height } = useWindowDimensions();
  const short = height < 480;
  const rowHeight = height < 650 ? 36 : 44;
  const visibleRows = short ? 3 : 5;
  const [parts, setParts] = useState<CalendarDate>(() => {
    const [year, month, day] = value.split('-').map(Number);
    return clampCalendarDate(year, month, day);
  });
  const [year, month, day] = parts;
  const selectedDate = calendarDateString(parts);
  const today = localDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const weekday = new Date(2000, 0, 1, 12);
  weekday.setFullYear(year, month - 1, day);
  const change = (index: number, next: number) => {
    setParts(previous => {
      const updated: CalendarDate = [...previous];
      updated[index] = next;
      return clampCalendarDate(...updated);
    });
    triggerHaptic('selection');
  };
  return <View style={styles.overlay} accessibilityViewIsModal>
    <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} accessibilityRole="button" accessibilityLabel="取消日期选择" />
    <View style={[styles.sheet, short && styles.shortSheet]} testID="date-picker-sheet">
      <View style={styles.handle} />
      <View style={styles.header}>
        <Text style={styles.title}>选择日期</Text>
        <TouchableOpacity onPress={onClose} style={styles.cancel} accessibilityRole="button" accessibilityLabel="关闭日期选择"><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
      </View>
      {!short ? <View style={styles.summary}>
        <Text style={styles.preview} testID="date-picker-preview">{year}年{month}月{day}日</Text>
        <Text style={styles.hint}>星期{'日一二三四五六'[weekday.getDay()]} · 上下滑动选择</Text>
      </View> : null}
      <View style={[styles.quickRow, short && styles.shortQuickRow]}>
        {[['今天', today], ['昨天', localDateString(yesterday)]].map(([label, date]) => <TouchableOpacity key={label}
          style={[styles.quick, selectedDate === date && styles.quickSelected]} accessibilityRole="button" accessibilityLabel={`选择${label}`} accessibilityState={{ selected: selectedDate === date }}
          onPress={() => { const [y, m, d] = date.split('-').map(Number); setParts([y, m, d]); triggerHaptic('selection'); }}>
          <Text style={[styles.quickText, selectedDate === date && styles.quickTextSelected]}>{label}</Text>
        </TouchableOpacity>)}
      </View>
      <View style={styles.labels}>{['年', '月', '日'].map(label => <Text key={label} style={styles.label}>{label}</Text>)}</View>
      <View style={[styles.wheels, { height: rowHeight * visibleRows }]}>
        <View pointerEvents="none" style={[styles.selection, { top: rowHeight * Math.floor(visibleRows / 2), height: rowHeight }]} />
        <DateWheel unit="year" label="年" min={1} max={9999} value={year} rowHeight={rowHeight} visibleRows={visibleRows} onChange={next => change(0, next)} />
        <DateWheel unit="month" label="月" min={1} max={12} value={month} rowHeight={rowHeight} visibleRows={visibleRows} onChange={next => change(1, next)} />
        <DateWheel unit="day" label="日" min={1} max={daysInMonth(year, month)} value={day} rowHeight={rowHeight} visibleRows={visibleRows} onChange={next => change(2, next)} />
      </View>
      <TouchableOpacity style={[styles.confirm, short && styles.shortConfirm]} onPress={() => onSelect(selectedDate)} accessibilityRole="button" accessibilityLabel={`确定日期 ${selectedDate}`}>
        <Text style={styles.confirmText}>确定</Text>
      </TouchableOpacity>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(27, 29, 33, 0.32)' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: { width: '100%', maxWidth: 480, backgroundColor: '#FFFFFF', borderTopLeftRadius: Layout.cardRadius, borderTopRightRadius: Layout.cardRadius, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, overflow: 'hidden' },
  shortSheet: { paddingTop: 6, paddingBottom: 10, paddingHorizontal: 16 },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: Colors.borderRegular, marginBottom: 8 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...Typography.title, color: Colors.textDark },
  cancel: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  cancelText: { fontSize: 14, color: Colors.textSecondary },
  summary: { alignItems: 'center', marginTop: 2, marginBottom: 16 },
  preview: { ...Typography.stat, color: Colors.textDark, fontVariant: ['tabular-nums'] },
  hint: { color: Colors.textSecondary, fontSize: 12, lineHeight: 20 },
  quickRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 12 }, shortQuickRow: { marginBottom: 6 },
  quick: { minHeight: 36, minWidth: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: Colors.background, paddingHorizontal: 18 },
  quickSelected: { backgroundColor: Colors.primaryYellowLight },
  quickText: { ...Typography.label, color: Colors.textSecondary }, quickTextSelected: { color: '#8D6A00', fontWeight: '500' },
  labels: { height: 22, flexDirection: 'row' }, label: { flex: 1, textAlign: 'center', color: Colors.textSecondary, ...Typography.caption },
  wheels: { flexDirection: 'row', position: 'relative', overflow: 'hidden' },
  selection: { position: 'absolute', left: 0, right: 0, backgroundColor: Colors.primaryYellowLight, borderRadius: 12 },
  confirm: { minHeight: 48, marginTop: 16, backgroundColor: Colors.primaryYellow, borderRadius: Layout.controlRadius, alignItems: 'center', justifyContent: 'center' },
  shortConfirm: { marginTop: 8, minHeight: 44 },
  confirmText: { fontSize: 16, fontWeight: '500', color: Colors.textDark },
});
