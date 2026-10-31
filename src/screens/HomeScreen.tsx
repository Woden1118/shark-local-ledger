import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { PwaInstallHint } from '../components/common/PwaSupport';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import { SharkHeader } from '../components/common/SharkHeader';
import { TransactionDayGroup } from '../components/home/TransactionDayGroup';
import { MonthPickerModal } from '../components/home/MonthPickerModal';
import { BudgetModal } from '../components/home/BudgetModal';
import { getAllTransactions } from '../database/db';
import { dailyBudget, filterTransactions, groupTransactions, summarizeTransactions } from '../utils/ledger';
import { TransactionType } from '../types';

interface HomeScreenProps { onOpenSettings: () => void; }

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenSettings }) => {
  const { refreshData, openAddModal, currentYear, currentMonth, monthlySummary, budget, dataVersion, saveFeedback, dismissSaveFeedback } = useBookkeeping();
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isMonthPickerVisible, setIsMonthPickerVisible] = useState(false);
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TransactionType | 'all'>('all');
  const [categoryId, setCategoryId] = useState('');
  const [allMonths, setAllMonths] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const rows = useMemo(() => { void dataVersion; return getAllTransactions(); }, [dataVersion]);
  const filtered = useMemo(() => filterTransactions(rows, {
    query, type, categoryId, month: allMonths ? '' : `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
  }), [rows, query, type, categoryId, allMonths, currentYear, currentMonth]);
  const groups = useMemo(() => groupTransactions(filtered), [filtered]);
  const totals = useMemo(() => summarizeTransactions(filtered), [filtered]);
  const usedCategories = useMemo(() => [...new Map(rows.filter(row => type === 'all' || row.type === type)
    .map(row => [row.categoryId, { id: row.categoryId, name: row.categoryName }])).values()], [rows, type]);
  const remainingDaily = dailyBudget(budget, monthlySummary.totalExpense, currentYear, currentMonth);
  const remaining = budget - monthlySummary.totalExpense;
  const hasFilter = !!query.trim() || type !== 'all' || !!categoryId || allMonths;
  const reset = () => { setQuery(''); setType('all'); setCategoryId(''); setAllMonths(false); };

  return (
    <View style={styles.container}>
      <SafeAreaView edges={['left', 'right']} style={styles.scroll}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setOpenSwipeId(null)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true); refreshData(); setTimeout(() => setRefreshing(false), 200);
          }} tintColor={Colors.primaryYellowDark} />}>
          <SharkHeader onOpenMonthPicker={() => setIsMonthPickerVisible(true)}
            onOpenBudgetModal={() => setIsBudgetModalVisible(true)} onOpenExportModal={onOpenSettings}
            onOpenBooks={() => router.push('/books')} onOpenCharts={() => router.push('/charts')} />
          <PwaInstallHint />
          {saveFeedback ? <View style={styles.savedNotice} accessibilityLiveRegion="polite">
            <Ionicons name="checkmark-circle" size={20} color="#806200" />
            <Text style={styles.savedNoticeText}>{saveFeedback} · 账单已更新</Text>
            <TouchableOpacity onPress={dismissSaveFeedback} accessibilityRole="button" accessibilityLabel="关闭保存提示" style={styles.closeNotice}>
              <Ionicons name="close" size={18} color={Colors.textRegular} />
            </TouchableOpacity>
          </View> : null}
          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
              <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="搜索备注、分类、金额" accessibilityLabel="搜索账单" returnKeyType="search" />
              {query ? <TouchableOpacity onPress={() => setQuery('')} style={styles.clear} accessibilityRole="button" accessibilityLabel="清空搜索"><Ionicons name="close-circle" size={18} color={Colors.textSecondary} /></TouchableOpacity> : null}
            </View>
            <TouchableOpacity style={[styles.filterButton, (filtersOpen || hasFilter) && styles.active]} onPress={() => setFiltersOpen(!filtersOpen)} accessibilityRole="button" accessibilityLabel="展开账单筛选" accessibilityState={{ expanded: filtersOpen }}>
              <Ionicons name="options-outline" size={18} color={Colors.textDark} /><Text style={styles.small}>筛选</Text>
            </TouchableOpacity>
          </View>
          {filtersOpen ? <View style={styles.filters}>
            <View style={styles.chips}>
              {[false, true].map(all => <TouchableOpacity key={String(all)} onPress={() => setAllMonths(all)} style={[styles.chip, allMonths === all && styles.active]} accessibilityRole="button" accessibilityLabel={all ? '筛选全部月份' : '筛选所选月份'} accessibilityState={{ selected: allMonths === all }}><Text style={styles.small}>{all ? '全部月份' : `${currentMonth}月`}</Text></TouchableOpacity>)}
              {(['all', 'expense', 'income'] as const).map(value => <TouchableOpacity key={value} onPress={() => { setType(value); setCategoryId(''); }} style={[styles.chip, type === value && styles.active]} accessibilityRole="button" accessibilityLabel={`筛选${value === 'all' ? '全部收支' : value === 'expense' ? '支出' : '收入'}`} accessibilityState={{ selected: type === value }}><Text style={styles.small}>{value === 'all' ? '全部收支' : value === 'expense' ? '支出' : '收入'}</Text></TouchableOpacity>)}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryChips}>
              {[{ id: '', name: '全部分类' }, ...usedCategories].map(cat => <TouchableOpacity key={cat.id} onPress={() => setCategoryId(cat.id)} style={[styles.chip, categoryId === cat.id && styles.active]} accessibilityRole="button" accessibilityLabel={`筛选分类 ${cat.name}`} accessibilityState={{ selected: categoryId === cat.id }}><Text style={styles.small}>{cat.name}</Text></TouchableOpacity>)}
            </ScrollView>
          </View> : null}
          <View style={styles.resultRow}>
            <Text style={styles.resultText}>{allMonths ? '全部月份' : `${currentYear}年${currentMonth}月`} · {totals.count} 笔{hasFilter ? '（筛选结果）' : ''}</Text>
            {hasFilter ? <TouchableOpacity onPress={reset} accessibilityRole="button" accessibilityLabel="重置所有筛选" style={styles.reset}><Text style={styles.small}>重置</Text></TouchableOpacity> : null}
          </View>
          {hasFilter ? <View style={styles.filterTotals}>
            <Text style={styles.resultText}>支出 ¥{totals.expense.toFixed(2)}</Text>
            <Text style={styles.resultText}>收入 ¥{totals.income.toFixed(2)}</Text>
          </View> : <TouchableOpacity style={styles.budget} onPress={() => setIsBudgetModalVisible(true)} accessibilityRole="button" accessibilityLabel="查看和设置本月预算">
            <View style={styles.budgetRow}><Text style={styles.small}>{budget > 0 ? (remaining < 0 ? '预算已超出' : '预算剩余') : '设置月预算'}</Text><Text style={[styles.budgetAmount, remaining < 0 && budget > 0 && { color: Colors.dangerRed }]}>{budget > 0 ? `¥${Math.abs(remaining).toFixed(2)}` : '去设置 ›'}</Text></View>
            {budget > 0 ? <><View style={styles.track}><View style={[styles.progress, { width: `${Math.min(100, monthlySummary.totalExpense / budget * 100)}%`, backgroundColor: remaining < 0 ? Colors.dangerRed : Colors.primaryYellow }]} /></View>
              <Text style={styles.resultText}>{remainingDaily !== null ? `按剩余天数，日均可用 ¥${remainingDaily.toFixed(2)}` : `本月预算 ¥${budget.toFixed(2)}`}</Text></> : null}
          </TouchableOpacity>}
          {groups.length ? <Text style={styles.swipeHint}>左滑账单可删除 · 点按查看详情</Text> : null}
          {groups.length ? groups.map(group => <TransactionDayGroup key={group.date} group={group} openSwipeId={openSwipeId} onSwipeChange={setOpenSwipeId} />) : <View style={styles.empty}>
            <Ionicons name={hasFilter ? 'search-outline' : 'receipt-outline'} size={34} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>{hasFilter ? '没有符合条件的账单' : `${currentMonth}月还没有账单`}</Text>
            <Text style={styles.emptyHint}>{hasFilter ? '试试其他关键词，或展开筛选查看全部月份。' : '记下每笔收支，让生活心中有数。'}</Text>
            <TouchableOpacity onPress={hasFilter ? reset : () => openAddModal()} style={styles.add} accessibilityRole="button" accessibilityLabel={hasFilter ? '清除筛选条件' : '立即记一笔'}><Text style={styles.addText}>{hasFilter ? '清除筛选条件' : '＋ 立即记一笔'}</Text></TouchableOpacity>
          </View>}
        </ScrollView>
      </SafeAreaView>
      <MonthPickerModal visible={isMonthPickerVisible} onClose={() => setIsMonthPickerVisible(false)} />
      <BudgetModal visible={isBudgetModalVisible} onClose={() => setIsBudgetModalVisible(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  savedNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12, paddingLeft: 12, minHeight: 42, borderRadius: 10, backgroundColor: '#FFF8D8' },
  savedNoticeText: { flex: 1, color: Colors.textDark, fontSize: 13 }, closeNotice: { width: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  swipeHint: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 12, color: Colors.textMuted },
  container: { flex: 1, backgroundColor: '#FFFFFF', minHeight: 0 },
  scroll: { flex: 1, minHeight: 0 }, content: { paddingBottom: 24 },
  searchRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  searchBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, backgroundColor: '#F4F5F6', borderRadius: 8 },
  input: { flex: 1, minWidth: 0, fontSize: 16, padding: 10, color: Colors.textDark }, clear: { padding: 8 },
  filterButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 8, minHeight: 44 },
  small: { fontSize: 13, color: Colors.textDark }, filters: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, categoryChips: { gap: 6 },
  chip: { paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 18, backgroundColor: '#F4F5F6' }, active: { backgroundColor: '#FFF3B5' },
  resultRow: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36, gap: 8 },
  resultText: { fontSize: 12, lineHeight: 18, color: Colors.textSecondary }, reset: { minHeight: 36, paddingHorizontal: 8, justifyContent: 'center' },
  filterTotals: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: 16, paddingBottom: 12 },
  budget: { marginHorizontal: 16, marginTop: 4, marginBottom: 12, padding: 12, backgroundColor: '#FAFAF8', borderRadius: 10, gap: 8 },
  budgetRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }, budgetAmount: { fontSize: 14, color: Colors.textDark, fontWeight: '600' },
  track: { height: 4, backgroundColor: '#E7E7E3', borderRadius: 4, overflow: 'hidden' }, progress: { height: 4 },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32, gap: 12 },
  emptyTitle: { fontSize: 16, color: Colors.textDark, fontWeight: '600' }, emptyHint: { fontSize: 13, lineHeight: 20, textAlign: 'center', color: Colors.textSecondary },
  add: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 22, backgroundColor: Colors.primaryYellow, borderRadius: 22, marginTop: 4 }, addText: { color: Colors.textDark, fontSize: 14, fontWeight: '600' },
});
