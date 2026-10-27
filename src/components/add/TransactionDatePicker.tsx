import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Colors } from '../../constants/theme';
import { localDateString, monthDays, shiftMonth } from '../../utils/calendar';

interface Props {
  value: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}

// Render in the existing transaction sheet to avoid stacking native modals.
export function TransactionDatePicker({ value, onSelect, onClose }: Props) {
  const [[year, month], setMonth] = useState<[number, number]>(() => {
    const [y, m] = value.split('-').map(Number);
    return [y, m];
  });
  const today = localDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const navigate = (delta: number) => setMonth(shiftMonth(year, month, delta));
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <View style={styles.sheet}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.card} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>选择记账日期</Text>
            <TouchableOpacity onPress={onClose} style={styles.button} accessibilityRole="button" accessibilityLabel="取消日期选择">
              <Text>取消</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.hint}>当前日期：{value} · 点击日期即可选择</Text>
          <View style={styles.navigation}>
            {([-12, -1] as const).map(delta => (
              <TouchableOpacity key={delta} onPress={() => navigate(delta)} style={styles.button} accessibilityRole="button" accessibilityLabel={delta === -12 ? '上一年' : '上个月'}>
                <Text>{delta === -12 ? '«' : '‹'}</Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.month}>{year} 年 {month} 月</Text>
            {([1, 12] as const).map(delta => (
              <TouchableOpacity key={delta} onPress={() => navigate(delta)} style={styles.button} accessibilityRole="button" accessibilityLabel={delta === 12 ? '下一年' : '下个月'}>
                <Text>{delta === 12 ? '»' : '›'}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.grid}>
            {['日', '一', '二', '三', '四', '五', '六'].map(day => <Text key={day} style={styles.weekday}>{day}</Text>)}
            {monthDays(year, month).map((day, index) => {
              const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              if (day === null) return <View key={index} style={styles.day} />;
              const selected = date === value;
              return (
                <TouchableOpacity key={index} style={[styles.day, selected && styles.selected, date === today && styles.today]} onPress={() => onSelect(date)} accessibilityRole="button" accessibilityLabel={`${year}年${month}月${day}日${date === today ? '，今天' : ''}`} accessibilityState={{ selected }}>
                  <Text style={styles.dayText}>{day}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.quickRow}>
            {[['今天', today], ['昨天', localDateString(yesterday)]].map(([label, date]) => (
              <TouchableOpacity key={label} style={styles.quick} onPress={() => onSelect(date)} accessibilityRole="button" accessibilityLabel={`选择${label}`}>
                <Text>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, justifyContent: 'flex-end', alignItems: 'center', paddingTop: 8, backgroundColor: 'rgba(0, 0, 0, 0.2)' },
  sheet: { maxHeight: '100%', width: '100%', maxWidth: 480, backgroundColor: '#FFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: '#DDD', overflow: 'hidden', flexShrink: 1, elevation: 10 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  card: { padding: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '700', color: Colors.textDark },
  hint: { fontSize: 12, color: Colors.textSecondary, marginBottom: 4 },
  navigation: { flexDirection: 'row', alignItems: 'center' },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  month: { flex: 1, textAlign: 'center', fontWeight: '700', color: Colors.textDark },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.285714%', textAlign: 'center', paddingVertical: 8, color: Colors.textSecondary },
  day: { width: '14.285714%', height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  dayText: { fontSize: 15, color: Colors.textDark },
  selected: { backgroundColor: Colors.primaryYellow },
  today: { borderWidth: 1, borderColor: Colors.primaryYellowDark },
  quickRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  quick: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#F0F2F5' },
});
