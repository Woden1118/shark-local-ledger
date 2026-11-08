import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Typography, Colors, IconSizes } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface SharkHeaderProps {
  onOpenMonthPicker: () => void;
  onToggleSearch: () => void;
  searchOpen: boolean;
}

export const SharkHeader: React.FC<SharkHeaderProps> = ({ onOpenMonthPicker, onToggleSearch, searchOpen }) => {
  const { currentYear, currentMonth, monthlySummary, preferences, money } = useBookkeeping();

  return <View style={[styles.header, { backgroundColor: preferences.accent }]}>
    <SafeAreaView edges={['top', 'left', 'right']}>
      <View style={styles.titleBar}>
        <View style={styles.titleSpacer} />
        <Text style={styles.title} numberOfLines={1}>Woden 记账本</Text>
        <TouchableOpacity style={styles.search} onPress={onToggleSearch} accessibilityRole="button"
          accessibilityLabel={searchOpen ? '收起账单搜索' : '打开账单搜索'} accessibilityState={{ expanded: searchOpen }}>
          <Ionicons name={searchOpen ? 'close-outline' : 'search-outline'} size={IconSizes.control} color={Colors.textDark} />
        </TouchableOpacity>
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
  titleSpacer: { width: 44 }, search: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', ...Typography.title, color: Colors.textDark, letterSpacing: 0 },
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
