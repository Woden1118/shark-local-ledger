import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface SharkHeaderProps {
  onOpenMonthPicker: () => void;
  onOpenBudgetModal: () => void;
  onOpenExportModal: () => void;
  onOpenBooks: () => void;
  onOpenCharts: () => void;
}

export const SharkHeader: React.FC<SharkHeaderProps> = ({
  onOpenMonthPicker, onOpenBudgetModal, onOpenExportModal, onOpenBooks, onOpenCharts,
}) => {
  const { currentYear, currentMonth, monthlySummary, budget, preferences, updatePreferences, money } = useBookkeeping();
  const actions = [
    { label: '账单', icon: 'receipt-outline' as const, onPress: onOpenMonthPicker, hint: '选择账单月份' },
    { label: '预算', icon: 'wallet-outline' as const, onPress: onOpenBudgetModal, hint: budget > 0 ? `本月预算 ${money(budget)} 元` : '设置本月预算' },
    { label: '账本', icon: 'albums-outline' as const, onPress: onOpenBooks, hint: '查看月度账本' },
    { label: '统计', icon: 'pie-chart-outline' as const, onPress: onOpenCharts, hint: '查看收支图表' },
    { label: '更多', icon: 'ellipsis-horizontal' as const, onPress: onOpenExportModal, hint: '打开设置与导出' },
  ];

  return (
    <View style={[styles.header, { backgroundColor: preferences.accent }]}>
      <SafeAreaView edges={['top', 'left', 'right']}>
        <View style={styles.titleBar}>
          <TouchableOpacity style={styles.profile} onPress={onOpenExportModal} accessibilityRole="button" accessibilityLabel="打开我的与设置">
            <Ionicons name="happy-outline" size={24} color={Colors.textDark} />
          </TouchableOpacity>
          <Text style={styles.title}>鲨鱼记账</Text>
          <TouchableOpacity style={styles.profile} onPress={() => updatePreferences({ hideAmounts: !preferences.hideAmounts })} accessibilityRole="button" accessibilityLabel={preferences.hideAmounts ? '显示金额' : '隐藏金额'}><Ionicons name={preferences.hideAmounts ? 'eye-off-outline' : 'eye-outline'} size={22} color="#555555" /></TouchableOpacity>
        </View>
        <View style={styles.overview}>
          <TouchableOpacity style={styles.monthColumn} onPress={onOpenMonthPicker} accessibilityRole="button" accessibilityLabel={`选择账单月份 ${currentYear}年${currentMonth}月`}>
            <Text style={styles.label}>{currentYear}年</Text>
            <View style={styles.monthRow}>
              <Text style={styles.month}>{currentMonth}<Text style={styles.monthUnit}>月</Text></Text>
              <Ionicons name="caret-down" size={12} color={Colors.textDark} />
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
        <View style={styles.tools}>
          {actions.map(action => (
            <TouchableOpacity key={action.label} style={styles.tool} onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.hint}>
              <View style={styles.toolIcon}><Ionicons name={action.icon} size={25} color={Colors.textDark} /></View>
              <Text style={styles.toolLabel}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { backgroundColor: Colors.primaryYellow, paddingBottom: 10 },
  titleBar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  profile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 23, fontWeight: '400', color: Colors.textDark, letterSpacing: 1 },
  overview: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18 },
  monthColumn: { minWidth: 72 },
  label: { color: '#7A6B27', fontSize: 12, marginBottom: 9 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32 },
  month: { fontSize: 30, lineHeight: 36, fontWeight: '300', color: Colors.textDark },
  monthUnit: { fontSize: 16, fontWeight: '400' },
  divider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: 'rgba(90, 75, 0, 0.25)', marginHorizontal: 16, marginBottom: 1 },
  stat: { flex: 1, minWidth: 0, paddingLeft: 12 },
  amount: { fontSize: 23, lineHeight: 32, fontWeight: '400', color: Colors.textDark, fontVariant: ['tabular-nums'] },
  tools: { flexDirection: 'row', marginHorizontal: 10, backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 9 },
  tool: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 5 },
  toolIcon: { width: 34, height: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFBEA', borderRadius: 6 },
  toolLabel: { fontSize: 11, color: '#888888' },
});
