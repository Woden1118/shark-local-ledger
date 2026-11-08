import { useBookkeeping } from '../../context/BookkeepingContext';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { DayGroup } from '../../types';
import { Colors, Typography, Layout } from '../../constants/theme';
import { TransactionItem } from './TransactionItem';

interface TransactionDayGroupProps {
  group: DayGroup;
  openSwipeId: string | null;
  onSwipeChange: (id: string | null) => void;
}

export const TransactionDayGroup: React.FC<TransactionDayGroupProps> = ({ group, openSwipeId, onSwipeChange }) => {
  const { money } = useBookkeeping();
  return (
    <View style={styles.groupContainer}>
      {/* Group Header */}
      <View style={styles.headerRow}>
        <View style={styles.dateCol}>
          <Text style={styles.dateText}>{group.displayDate}</Text>
          <Text style={styles.dayOfWeekText}>{group.dayOfWeek}</Text>
        </View>

        <View style={styles.totalCol}>
          {group.totalExpense > 0 ? (
            <Text style={styles.totalText}>
              支出: {money(group.totalExpense)}
            </Text>
          ) : null}
          {group.totalIncome > 0 ? (
            <Text style={[styles.totalText, styles.totalIncomeText]}>
              收入: {money(group.totalIncome)}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Item Rows */}
      <View style={styles.itemsWrapper}>
        {group.transactions.map((tx) => (
          <TransactionItem key={tx.id} transaction={tx} open={openSwipeId === tx.id} onOpenChange={open => onSwipeChange(open ? tx.id : null)} />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  groupContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderLight,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Layout.page,
    paddingTop: 14,
    paddingBottom: 4,
    backgroundColor: Colors.cardBackground,
  },
  dateCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '400',
  },
  dayOfWeekText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  totalCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    flexShrink: 1,
    paddingLeft: 8,
    gap: 12,
  },
  totalText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '400',
  },
  totalIncomeText: {
    color: Colors.incomeGreen,
  },
  itemsWrapper: {
    backgroundColor: Colors.cardBackground,
  },
});
