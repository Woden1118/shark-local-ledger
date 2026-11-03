import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Transaction } from '../../types';
import { monthDays, localDateString } from '../../utils/calendar';
import { useBookkeeping } from '../../context/BookkeepingContext';

export function DailyCalendar({ rows, year, month, selectedDate, onSelect, onAdd }: { rows: Transaction[]; year: number; month: number; selectedDate: string; onSelect: (date: string) => void; onAdd: () => void }) {
  const { money, preferences } = useBookkeeping();
  const totals = useMemo(() => {
    const result = new Map<string, { expense: number; income: number }>();
    for (const row of rows) { const current = result.get(row.date) || { expense: 0, income: 0 }; current[row.type] += Math.round(row.amount * 100); result.set(row.date, current); }
    return result;
  }, [rows]);
  const compact = (amount: number) => preferences.hideAmounts ? '••' : amount >= 1000000 ? (amount / 1000000).toFixed(1) + '万' : amount >= 100000 ? (amount / 100000).toFixed(1) + '千' : (amount / 100).toFixed(amount % 100 ? 1 : 0);
  return <View style={styles.card} testID="ledger-daily-calendar">
    <View style={styles.weekdays}>{['日', '一', '二', '三', '四', '五', '六'].map(day => <Text key={day} style={styles.weekday}>{day}</Text>)}</View>
    <View style={styles.days}>{monthDays(year, month).map((day, index) => {
      if (day === null) return <View key={'blank' + index} style={styles.day} />;
      const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const total = totals.get(date); const selected = date === selectedDate;
      return <TouchableOpacity key={date} style={[styles.day, selected && { backgroundColor: preferences.accent }, date === localDateString() && styles.today]} onPress={() => onSelect(date)} accessibilityRole="button" accessibilityLabel={`查看日历 ${date}，支出${money((total?.expense || 0) / 100)}，收入${money((total?.income || 0) / 100)}`} accessibilityState={{ selected }}>
        <Text style={[styles.dayNumber, selected && { fontWeight: '700' }]}>{day}</Text>
        {total?.expense ? <Text style={styles.expense} numberOfLines={1}>−{compact(total.expense)}</Text> : <Text style={styles.spacer}> </Text>}
        {total?.income ? <Text style={styles.income} numberOfLines={1}>+{compact(total.income)}</Text> : null}
      </TouchableOpacity>;
    })}</View>
    <View style={styles.footer}><Text style={styles.date}>{selectedDate}</Text><TouchableOpacity style={[styles.add, { backgroundColor: preferences.accent }]} onPress={onAdd} accessibilityRole="button" accessibilityLabel={`补记 ${selectedDate}`}><Text style={styles.date}>＋ 补记这一天</Text></TouchableOpacity></View>
  </View>;
}
const styles = StyleSheet.create({
  card: { margin: 12, borderRadius: 14, padding: 10, backgroundColor: '#FAFAF8' }, weekdays: { flexDirection: 'row', paddingVertical: 8 }, weekday: { width: '14.285714%', textAlign: 'center', color: '#999999', fontSize: 12 },
  days: { flexDirection: 'row', flexWrap: 'wrap' }, day: { width: '14.285714%', minHeight: 64, alignItems: 'center', paddingTop: 7, borderRadius: 10, borderWidth: 1, borderColor: 'transparent' }, today: { borderColor: '#C5A82E' }, dayNumber: { fontSize: 15, color: '#333333' },
  expense: { fontSize: 10, color: '#777777', marginTop: 3 }, income: { fontSize: 10, color: '#16835D', marginTop: 2 }, spacer: { fontSize: 10, marginTop: 3 }, footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 }, date: { fontSize: 12, color: '#555555' }, add: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center' },
});
