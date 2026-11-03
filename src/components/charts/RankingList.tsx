import { useBookkeeping } from '../../context/BookkeepingContext';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CategoryStat } from '../../types';
import { Colors } from '../../constants/theme';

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
        data.map((item, index) => {
          const isExpense = type === 'expense';
          return (
            <TouchableOpacity key={item.categoryId} style={styles.rankItem} onPress={() => onCategoryPress?.(item.categoryId)} accessibilityRole="button" accessibilityLabel={`查看分类明细 ${item.categoryName}`}>
              {/* Category Icon */}
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: isExpense ? '#FFF9DB' : '#E8F5E9' },
                ]}
              >
                <Ionicons
                  name={(item.categoryIcon || 'pricetag-outline') as any}
                  size={20}
                  color={isExpense ? '#D4A017' : Colors.incomeGreen}
                />
              </View>

              {/* Progress & Info */}
              <View style={styles.infoCol}>
                <View style={styles.nameRow}>
                  <Text style={styles.categoryName}>{item.categoryName}</Text>
                  <Text style={styles.percentText}>{item.percentage.toFixed(1)}%</Text>
                  <Text style={styles.amountText}>{money(item.amount)}</Text>
                </View>

                {/* Progress bar */}
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(Math.max(item.percentage, 3), 100)}%`,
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
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 24,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textDark,
    marginBottom: 16,
  },
  emptyBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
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
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textDark,
    minWidth: 50,
  },
  percentText: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginLeft: 10,
    flex: 1,
  },
  amountText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textDark,
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#F3F4F6',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
});
