import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { PwaInstallHint } from '../components/common/PwaSupport';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import { SharkHeader } from '../components/common/SharkHeader';
import { TransactionDayGroup } from '../components/home/TransactionDayGroup';
import { MonthPickerModal } from '../components/home/MonthPickerModal';
import { BudgetModal } from '../components/home/BudgetModal';
import { getAllTransactions } from '../database/db';
import { dailyBudget, filterTransactions, groupTransactions, summarizeTransactions } from '../utils/ledger';
import { DailyCalendar } from '../components/home/DailyCalendar';
import { localDateString } from '../utils/calendar';
import { billingRange } from '../utils/advanced';
import { TransactionType } from '../types';

interface HomeScreenProps { onOpenSettings: () => void; }

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenSettings }) => {
  const { refreshData, openAddModal, currentYear, currentMonth, monthlySummary, budget, dataVersion, saveFeedback, dismissSaveFeedback, books, activeBookId, preferences, money } = useBookkeeping();
  const params = useLocalSearchParams<{ categoryId?: string; transactionType?: string; filterStart?: string; filterEnd?: string }>();
  const [drillRange, setDrillRange] = useState<{ start: string; end: string } | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [selectedDay, setSelectedDay] = useState('');
  const [visibleCount, setVisibleCount] = useState(200);
  const [reminderDismissed, setReminderDismissed] = useState('');
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setClock(new Date()), 60000); return () => clearInterval(timer); }, []);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isMonthPickerVisible, setIsMonthPickerVisible] = useState(false);
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TransactionType | 'all'>('all');
  const [categoryId, setCategoryId] = useState('');
  const [allMonths, setAllMonths] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    if (!params.categoryId || !params.filterStart || !params.filterEnd) return;
    const timer = setTimeout(() => { setCategoryId(params.categoryId || ''); setType(params.transactionType === 'income' ? 'income' : 'expense'); setDrillRange({ start: params.filterStart!, end: params.filterEnd! }); setAllMonths(true); setViewMode('list'); setFiltersOpen(true); setQuery(''); setVisibleCount(200); }, 0);
    return () => clearTimeout(timer);
  }, [params.categoryId, params.transactionType, params.filterStart, params.filterEnd]);
  const rows = useMemo(() => { void dataVersion; return getAllTransactions(); }, [dataVersion]);
  const yearMonth = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
  const range = billingRange(currentYear, currentMonth, preferences.startDay);
  const activeDay = selectedDay.startsWith(yearMonth) ? selectedDay : localDateString().startsWith(yearMonth) ? localDateString() : yearMonth + '-01';
  const matchingRows = useMemo(() => filterTransactions(rows, {
    query, type, categoryId, month: viewMode === 'calendar' ? yearMonth : '',
    startDate: drillRange?.start || (viewMode === 'calendar' || allMonths ? undefined : range.start),
    endDate: drillRange?.end || (viewMode === 'calendar' || allMonths ? undefined : range.end),
  }), [rows, query, type, categoryId, allMonths, viewMode, yearMonth, range.start, range.end, drillRange]);
  const filtered = viewMode === 'calendar' ? matchingRows.filter(row => row.date === activeDay) : matchingRows;
  const groups = useMemo(() => groupTransactions(filtered.slice(0, visibleCount)), [filtered, visibleCount]);
  const totals = useMemo(() => summarizeTransactions(filtered), [filtered]);
  const usedCategories = useMemo(() => [...new Map(rows.filter(row => type === 'all' || row.type === type)
    .map(row => [row.categoryId, { id: row.categoryId, name: row.categoryName }])).values()], [rows, type]);
  const remainingDaily = dailyBudget(budget, monthlySummary.totalExpense, currentYear, currentMonth, new Date(), preferences.startDay);
  const remaining = budget - monthlySummary.totalExpense;
  const today = localDateString(clock);
  const reminderDue = preferences.reminderEnabled && clock.toTimeString().slice(0, 5) >= preferences.reminderTime && reminderDismissed !== today && !rows.some(row => row.date === today);
  const hasFilter = viewMode === 'calendar' || !!query.trim() || type !== 'all' || !!categoryId || allMonths;
  const reset = () => { setQuery(''); setType('all'); setCategoryId(''); setAllMonths(false); setViewMode('list'); setVisibleCount(200); setDrillRange(null); router.setParams({ categoryId: '', transactionType: '', filterStart: '', filterEnd: '' }); };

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
          <View style={styles.viewRow}>
            <TouchableOpacity onPress={() => router.push('/books')} style={styles.bookSwitch} accessibilityRole="button" accessibilityLabel="切换或管理账本"><Ionicons name="book-outline" size={16} color="#777777" /><Text style={[styles.small, { flexShrink: 1 }]} numberOfLines={1}>{books.find(book => book.id === activeBookId)?.name || '日常账本'} ▾</Text></TouchableOpacity>
            {(['list', 'calendar'] as const).map(mode => <TouchableOpacity key={mode} style={[styles.chip, viewMode === mode && styles.active]} accessibilityRole="tab" accessibilityLabel={mode === 'list' ? '明细列表' : '收支日历'} onPress={() => { setViewMode(mode); setAllMonths(false); setDrillRange(null); setVisibleCount(200); }}><Text style={styles.small}>{mode === 'list' ? '列表' : '日历'}</Text></TouchableOpacity>)}
          </View>
          {reminderDue ? <View style={styles.savedNotice}><Text style={styles.savedNoticeText}>到记账时间了，今天的收支还没记下。</Text><TouchableOpacity style={styles.reset} onPress={() => openAddModal()} accessibilityRole="button" accessibilityLabel="提醒后立即记账"><Text style={styles.small}>记一笔</Text></TouchableOpacity><TouchableOpacity style={styles.closeNotice} onPress={() => setReminderDismissed(today)} accessibilityRole="button" accessibilityLabel="今天不再提醒"><Ionicons name="close" size={17} color="#888888" /></TouchableOpacity></View> : null}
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
              <TextInput style={styles.input} value={query} onChangeText={value => { setQuery(value); setVisibleCount(200); }} placeholder="搜索备注、分类、标签、金额" accessibilityLabel="搜索账单" returnKeyType="search" />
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
              {filtered.length > visibleCount ? <TouchableOpacity style={styles.add} onPress={() => setVisibleCount(count => count + 200)} accessibilityRole="button" accessibilityLabel="显示更多账单"><Text style={styles.small}>再显示 200 笔 · 共 {filtered.length} 笔</Text></TouchableOpacity> : null}
        </ScrollView>
          </View> : null}
          <View style={styles.resultRow}>
            <Text style={styles.resultText}>{drillRange ? `${drillRange.start} 至 ${drillRange.end}` : viewMode === 'calendar' ? activeDay : allMonths ? '全部月份' : `${currentYear}年${currentMonth}月`} · {totals.count} 笔{hasFilter ? '（筛选结果）' : ''}</Text>
            {hasFilter ? <TouchableOpacity onPress={reset} accessibilityRole="button" accessibilityLabel="重置所有筛选" style={styles.reset}><Text style={styles.small}>重置</Text></TouchableOpacity> : null}
          </View>
          {hasFilter ? <View style={styles.filterTotals}>
            <Text style={styles.resultText}>支出 ¥{money(totals.expense)}</Text>
            <Text style={styles.resultText}>收入 ¥{money(totals.income)}</Text>
          </View> : <TouchableOpacity style={styles.budget} onPress={() => setIsBudgetModalVisible(true)} accessibilityRole="button" accessibilityLabel="查看和设置本月预算">
            <View style={styles.budgetRow}><Text style={styles.small}>{budget > 0 ? (remaining < 0 ? '预算已超出' : '预算剩余') : '设置月预算'}</Text><Text style={[styles.budgetAmount, remaining < 0 && budget > 0 && { color: Colors.dangerRed }]}>{budget > 0 ? `¥${money(Math.abs(remaining))}` : '去设置 ›'}</Text></View>
            {budget > 0 ? <><View style={styles.track}><View style={[styles.progress, { width: `${Math.min(100, monthlySummary.totalExpense / budget * 100)}%`, backgroundColor: remaining < 0 ? Colors.dangerRed : Colors.primaryYellow }]} /></View>
              <Text style={styles.resultText}>{remainingDaily !== null ? `按剩余天数，日均可用 ¥${money(remainingDaily)}` : `本月预算 ¥${money(budget)}`}</Text></> : null}
          </TouchableOpacity>}
          {viewMode === 'calendar' ? <DailyCalendar rows={matchingRows} year={currentYear} month={currentMonth} selectedDate={activeDay} onSelect={setSelectedDay} onAdd={() => openAddModal(undefined, activeDay)} /> : null}
          {preferences.startDay !== 1 && viewMode === 'list' && !allMonths ? <Text style={styles.resultText}>　账期 {range.start} 至 {range.end}</Text> : null}
          {groups.length ? <Text style={styles.swipeHint}>左滑账单可删除 · 点按查看详情</Text> : null}
          {groups.length ? groups.map(group => <TransactionDayGroup key={group.date} group={group} openSwipeId={openSwipeId} onSwipeChange={setOpenSwipeId} />) : <View style={styles.empty}>
            <Ionicons name={hasFilter ? 'search-outline' : 'receipt-outline'} size={34} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>{viewMode === 'calendar' ? '这一天还没有账单' : hasFilter ? '没有符合条件的账单' : `${currentMonth}月还没有账单`}</Text>
            <Text style={styles.emptyHint}>{hasFilter ? '试试其他关键词，或展开筛选查看全部月份。' : '记下每笔收支，让生活心中有数。'}</Text>
            <TouchableOpacity onPress={viewMode === 'calendar' ? () => openAddModal(undefined, activeDay) : hasFilter ? reset : () => openAddModal()} style={styles.add} accessibilityRole="button" accessibilityLabel={viewMode === 'calendar' ? '补记选中日期' : hasFilter ? '清除筛选条件' : '立即记一笔'}><Text style={styles.addText}>{viewMode === 'calendar' ? '＋ 补记这一天' : hasFilter ? '清除筛选条件' : '＋ 立即记一笔'}</Text></TouchableOpacity>
          </View>}
          {filtered.length > visibleCount ? <TouchableOpacity style={styles.add} onPress={() => setVisibleCount(count => count + 200)} accessibilityRole="button" accessibilityLabel="显示更多账单"><Text style={styles.small}>再显示 200 笔 · 共 {filtered.length} 笔</Text></TouchableOpacity> : null}
        </ScrollView>
      </SafeAreaView>
      <MonthPickerModal visible={isMonthPickerVisible} onClose={() => setIsMonthPickerVisible(false)} />
      <BudgetModal visible={isBudgetModalVisible} onClose={() => setIsBudgetModalVisible(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  viewRow: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  bookSwitch: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: 'row', gap: 6, alignItems: 'center' },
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
