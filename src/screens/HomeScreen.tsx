import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import { SharkHeader } from '../components/common/SharkHeader';
import { TransactionDayGroup } from '../components/home/TransactionDayGroup';
import { MonthPickerModal } from '../components/home/MonthPickerModal';
import { BudgetModal } from '../components/home/BudgetModal';

interface HomeScreenProps {
  onOpenSettings: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenSettings }) => {
  const {
    groupedTransactions,
    refreshData,
    openAddModal,
    currentYear,
    currentMonth,
  } = useBookkeeping();

  const [refreshing, setRefreshing] = useState(false);
  const [isMonthPickerVisible, setIsMonthPickerVisible] = useState(false);
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);

  const onRefresh = () => {
    setRefreshing(true);
    refreshData();
    setTimeout(() => setRefreshing(false), 300);
  };

  return (
    <View style={styles.container}>
      {/* Signature Yellow Shark Header */}
      <SharkHeader
        onOpenMonthPicker={() => setIsMonthPickerVisible(true)}
        onOpenBudgetModal={() => setIsBudgetModalVisible(true)}
        onOpenExportModal={onOpenSettings}
      />

      {/* Transaction Stream grouped by Day */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primaryYellowDark}
          />
        }
      >
        {groupedTransactions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="receipt-outline" size={36} color={Colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>
              {currentYear}年{currentMonth}月 暂无记账
            </Text>
            <Text style={styles.emptySubtitle}>
              点击下方黄色“+”号，记下今天的第一笔开销吧！
            </Text>
            <TouchableOpacity
              style={styles.emptyAddBtn}
              onPress={() => openAddModal()}
              activeOpacity={0.8}
            >
              <Text style={styles.emptyAddBtnText}>立即记一笔</Text>
            </TouchableOpacity>
          </View>
        ) : (
          groupedTransactions.map((group) => (
            <TransactionDayGroup key={group.date} group={group} />
          ))
        )}
      </ScrollView>

      {/* Modals */}
      <MonthPickerModal
        visible={isMonthPickerVisible}
        onClose={() => setIsMonthPickerVisible(false)}
      />

      <BudgetModal
        visible={isBudgetModalVisible}
        onClose={() => setIsBudgetModalVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EBECEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textRegular,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyAddBtn: {
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 20,
    backgroundColor: Colors.primaryYellow,
    shadowColor: Colors.primaryYellowDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 2,
  },
  emptyAddBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textDark,
  },
});
