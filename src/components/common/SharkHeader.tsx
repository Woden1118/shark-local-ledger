import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface SharkHeaderProps {
  onOpenMonthPicker: () => void;
  onOpenBudgetModal: () => void;
  onOpenExportModal: () => void;
}

export const SharkHeader: React.FC<SharkHeaderProps> = ({
  onOpenMonthPicker,
  onOpenBudgetModal,
  onOpenExportModal,
}) => {
  const { currentYear, currentMonth, monthlySummary, budget, triggerHaptic } = useBookkeeping();

  const spentPercent = budget > 0 ? Math.min(Math.round((monthlySummary.totalExpense / budget) * 100), 100) : 0;
  const remainingBudget = Math.max(0, budget - monthlySummary.totalExpense);

  return (
    <View style={styles.headerContainer}>
      <SafeAreaView style={styles.safeArea}>
        {/* Title Bar */}
        <View style={styles.titleBar}>
          <TouchableOpacity
            style={styles.logoRow}
            activeOpacity={0.8}
            onPress={() => triggerHaptic('selection')}
            accessibilityRole="button"
            accessibilityLabel="鲨鱼记账"
          >
            <View style={styles.sharkAvatar}>
              <Ionicons name="fish-outline" size={18} color={Colors.textDark} />
            </View>
            <Text style={styles.appTitle}>鲨鱼记账</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.exportBtn}
            onPress={onOpenExportModal}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="打开设置与导出"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="cloud-upload-outline" size={20} color={Colors.textDark} />
          </TouchableOpacity>
        </View>

        {/* Month Selector & Overview Summary */}
        <View style={styles.overviewRow}>
          {/* Year/Month Switcher */}
          <TouchableOpacity
            style={styles.monthSelector}
            onPress={onOpenMonthPicker}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`选择账单月份 ${currentYear}年${currentMonth}月`}
          >
            <Text style={styles.yearText}>{currentYear}年</Text>
            <View style={styles.monthDropdownRow}>
              <Text style={styles.monthBigText}>
                {currentMonth.toString().padStart(2, '0')}月
              </Text>
              <Ionicons name="caret-down" size={14} color={Colors.textDark} style={styles.caretIcon} />
            </View>
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.vDivider} />

          {/* Income Column */}
          <View style={styles.statColumn}>
            <Text style={styles.statLabel}>收入</Text>
            <Text style={styles.statAmount} numberOfLines={1}>
              {monthlySummary.totalIncome.toFixed(2)}
            </Text>
          </View>

          {/* Expense Column */}
          <View style={styles.statColumn}>
            <Text style={styles.statLabel}>支出</Text>
            <Text style={[styles.statAmount, styles.expenseAmount]} numberOfLines={1}>
              {monthlySummary.totalExpense.toFixed(2)}
            </Text>
          </View>
        </View>

        {/* Quick Functional Bar */}
        <View style={styles.quickBar}>
          {/* Budget Widget Card */}
          <TouchableOpacity
            style={styles.budgetCard}
            onPress={onOpenBudgetModal}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={budget > 0 ? `月度预算，剩余 ${remainingBudget.toFixed(2)} 元` : '设置本月预算'}
          >
            <View style={styles.budgetTopRow}>
              <View style={styles.budgetLabelGroup}>
                <Ionicons name="wallet-outline" size={14} color={Colors.textDark} />
                <Text style={styles.budgetTitle}>月度预算</Text>
              </View>
              <Text style={styles.budgetRemainingText}>
                {budget > 0 ? `剩余 ¥${remainingBudget.toFixed(2)}` : '点击设置预算'}
              </Text>
            </View>
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  {
                    width: `${spentPercent}%`,
                    backgroundColor: spentPercent > 90 ? Colors.dangerRed : Colors.textDark,
                  },
                ]}
              />
            </View>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    backgroundColor: Colors.primaryYellow,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
  },
  safeArea: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  titleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sharkAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFE978',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  appTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textDark,
    letterSpacing: 0.5,
  },
  exportBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#FFE978',
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 6,
  },
  monthSelector: {
    paddingRight: 14,
  },
  yearText: {
    fontSize: 12,
    color: '#665500',
    fontWeight: '500',
  },
  monthDropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  monthBigText: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.textDark,
  },
  caretIcon: {
    marginLeft: 4,
    marginTop: 4,
  },
  vDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#E6C026',
    marginRight: 16,
  },
  statColumn: {
    flex: 1,
  },
  statLabel: {
    fontSize: 12,
    color: '#665500',
    fontWeight: '500',
  },
  statAmount: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textDark,
    marginTop: 3,
  },
  expenseAmount: {
    color: Colors.textDark,
  },
  quickBar: {
    marginTop: 10,
  },
  budgetCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  budgetTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  budgetLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  budgetTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textDark,
  },
  budgetRemainingText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textDark,
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
});
