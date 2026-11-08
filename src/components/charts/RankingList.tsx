import { useBookkeeping } from '../../context/BookkeepingContext';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CategoryStat } from '../../types';
import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';

interface RankingListProps {
  data: CategoryStat[];
  type: 'expense' | 'income';
  onCategoryPress?: (id: string) => void;
}

export const RankingList: React.FC<RankingListProps> = ({ data, type, onCategoryPress }) => {
  const { money } = useBookkeeping();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {type === 'expense' ? '支出排行榜' : '收入排行榜'}
      </Text>

      {data.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>当前时间段暂无排行数据</Text>
        </View>
      ) : (
        data.map((item) => {
          const isExpense = type === 'expense';
          return (
            <TouchableOpacity key={item.categoryId} style={styles.rankItem} onPress={() => onCategoryPress?.(item.categoryId)} accessibilityRole="button" accessibilityLabel={`查看分类明细 ${item.categoryName}`}>
              {/* Category Icon */}
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: isExpense ? Colors.primaryYellowLight : Colors.background },
                ]}
              >
                <Ionicons
                  name={(item.categoryIcon || 'pricetag-outline') as any}
                  size={IconSizes.control}
                  color={isExpense ? Colors.textRegular : Colors.incomeGreen}
                />
              </View>

              {/* Progress & Info */}
              <View style={styles.infoCol}>
                <View style={styles.nameRow}>
                  <Text style={styles.categoryName} numberOfLines={2}>{item.categoryName}</Text>
                  <Text style={styles.percentText}>{item.percentage.toFixed(1)}%</Text>
                  <Text style={styles.amountText}>¥{money(item.amount)}</Text>
                </View>

                {/* Progress bar */}
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(Math.max(item.percentage, 0), 100)}%`,
                        backgroundColor: isExpense
                          ? Colors.primaryYellow
                          : Colors.incomeGreen,
                      },
                    ]}
                  />
                </View>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    marginHorizontal: Layout.page,
    marginTop: 14,
    marginBottom: 24,
    padding: 16,
  },
  title: {
    ...Typography.section,
    fontWeight: '500',
    color: Colors.textDark,
    marginBottom: 16,
  },
  emptyBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    ...Typography.body,
    color: Colors.textMuted,
  },
  rankItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  infoCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  categoryName: {
    ...Typography.body,
    fontWeight: '500',
    color: Colors.textDark,
    flex: 1,
    minWidth: 0,
  },
  percentText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginLeft: 10,
    width: 54,
    textAlign: 'right',
    marginRight: 10,
  },
  amountText: {
    ...Typography.body,
    fontWeight: '500',
    color: Colors.textDark,
  },
  progressTrack: {
    height: 6,
    backgroundColor: Colors.background,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
});
