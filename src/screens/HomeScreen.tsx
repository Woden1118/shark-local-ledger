import React, { useMemo, useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors, Typography, Layout, IconSizes } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import { SharkHeader } from '../components/common/SharkHeader';
import { TransactionDayGroup } from '../components/home/TransactionDayGroup';
import { MonthPickerModal } from '../components/home/MonthPickerModal';
import { VoiceBookkeepingModal } from '../components/voice/VoiceBookkeepingModal';
import { getAllTransactions } from '../database/db';
import { filterTransactions, visibleTransactionGroups, summarizeTransactions } from '../utils/ledger';
import { DailyCalendar } from '../components/home/DailyCalendar';
import { localDateString } from '../utils/calendar';
import { billingRange } from '../utils/advanced';
import { TransactionType } from '../types';
import { FormInput } from '../components/common/FormInput';

interface HomeScreenProps { onOpenSettings: () => void; }

export const HomeScreen: React.FC<HomeScreenProps> = () => {
  const { refreshData, openAddModal, currentYear, currentMonth, dataVersion, saveFeedback, canUndoDelete, undoRemoveTransaction, dismissSaveFeedback, books, activeBookId, preferences, money } = useBookkeeping();
  const params = useLocalSearchParams<{ categoryId?: string; transactionType?: string; filterStart?: string; filterEnd?: string }>();
  const [drillRange, setDrillRange] = useState<{ start: string; end: string } | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [selectedDay, setSelectedDay] = useState('');
  const [visibleCount, setVisibleCount] = useState(200);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isMonthPickerVisible, setIsMonthPickerVisible] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    if (!saveFeedback) return;
    const timer = setTimeout(dismissSaveFeedback, canUndoDelete ? 4000 : 2800);
    return () => clearTimeout(timer);
  }, [saveFeedback, canUndoDelete, dismissSaveFeedback]);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TransactionType | 'all'>('all');
  const [categoryId, setCategoryId] = useState('');
  const [allMonths, setAllMonths] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const scopeRef = useRef({ year: currentYear, month: currentMonth, book: activeBookId });
  useEffect(() => {
    const previous = scopeRef.current;
    scopeRef.current = { year: currentYear, month: currentMonth, book: activeBookId };
    if (previous.year === currentYear && previous.month === currentMonth && previous.book === activeBookId) return;
    const timer = setTimeout(() => {
      setDrillRange(null); setAllMonths(false); setVisibleCount(200); setOpenSwipeId(null);
      if (previous.book !== activeBookId) { setCategoryId(''); setQuery(''); setType('all'); }
      router.setParams({ categoryId: '', transactionType: '', filterStart: '', filterEnd: '' });
    }, 0);
    return () => clearTimeout(timer);
  }, [currentYear, currentMonth, activeBookId]);
  useEffect(() => {
    if (!params.categoryId || !params.filterStart || !params.filterEnd) return;
    const timer = setTimeout(() => { setCategoryId(params.categoryId || ''); setType(params.transactionType === 'income' ? 'income' : 'expense'); setDrillRange({ start: params.filterStart!, end: params.filterEnd! }); setAllMonths(true); setViewMode('list'); setSearchOpen(true); setFiltersOpen(true); setQuery(''); setVisibleCount(200); }, 0);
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
  const groups = useMemo(() => visibleTransactionGroups(filtered, visibleCount), [filtered, visibleCount]);
  const totals = useMemo(() => summarizeTransactions(filtered), [filtered]);
  const usedCategories = useMemo(() => [...new Map(rows.filter(row => type === 'all' || row.type === type)
    .map(row => [row.categoryId, { id: row.categoryId, name: row.categoryName }])).values()], [rows, type]);
  const hasFilter = viewMode === 'calendar' || !!query.trim() || type !== 'all' || !!categoryId || allMonths || !!drillRange;
  const clearDrillRange = () => { setDrillRange(null); setVisibleCount(200); router.setParams({ categoryId: '', transactionType: '', filterStart: '', filterEnd: '' }); };
  const reset = () => { setQuery(''); setType('all'); setCategoryId(''); setAllMonths(false); setViewMode('list'); setVisibleCount(200); setDrillRange(null); router.setParams({ categoryId: '', transactionType: '', filterStart: '', filterEnd: '' }); };

  return (
    <View style={styles.container}>
      <SafeAreaView edges={['left', 'right']} style={styles.scroll}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setOpenSwipeId(null)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true); refreshData(); setTimeout(() => setRefreshing(false), 200);
          }} tintColor={Colors.primaryYellowDark} />}>
          <SharkHeader onOpenMonthPicker={() => setIsMonthPickerVisible(true)} searchOpen={searchOpen}
            onOpenVoice={() => setVoiceOpen(true)} voiceOpen={voiceOpen}
            onToggleSearch={() => { if (searchOpen) { reset(); setFiltersOpen(false); } setSearchOpen(!searchOpen); }} />
          {searchOpen ? <View style={styles.searchPanel}>
          <View style={styles.viewRow}>
            <TouchableOpacity onPress={() => router.push('/books')} style={styles.bookSwitch} accessibilityRole="button" accessibilityLabel="切换或管理账本"><Ionicons name="book-outline" size={IconSizes.small} color={Colors.textSecondary} /><Text style={[styles.small, { flexShrink: 1 }]} numberOfLines={1}>{books.find(book => book.id === activeBookId)?.name || '日常账本'} ▾</Text></TouchableOpacity>
            {(['list', 'calendar'] as const).map(mode => <TouchableOpacity key={mode} style={[styles.chip, viewMode === mode && styles.active]} accessibilityRole="tab" aria-selected={viewMode === mode} accessibilityState={{ selected: viewMode === mode }} accessibilityLabel={mode === 'list' ? '明细列表' : '收支日历'} onPress={() => { setViewMode(mode); setAllMonths(false); clearDrillRange(); }}><Text style={styles.small}>{mode === 'list' ? '列表' : '日历'}</Text></TouchableOpacity>)}
          </View>
          <View style={styles.searchRow}>
            <FormInput compact accent={preferences.accent} containerStyle={styles.searchBox}
              leading={<Ionicons name="search-outline" size={IconSizes.control} color={Colors.textSecondary} />}
              trailing={query ? <TouchableOpacity onPress={() => setQuery('')} style={styles.clear} accessibilityRole="button" accessibilityLabel="清空搜索"><Ionicons name="close-circle-outline" size={IconSizes.control} color={Colors.textSecondary} /></TouchableOpacity> : null}
              value={query} onChangeText={value => { setQuery(value); setVisibleCount(200); }} placeholder="搜索账单" accessibilityLabel="搜索账单" returnKeyType="search" />
            <TouchableOpacity style={[styles.filterButton, (filtersOpen || hasFilter) && styles.active]} onPress={() => setFiltersOpen(!filtersOpen)} accessibilityRole="button" accessibilityLabel="展开账单筛选" accessibilityState={{ expanded: filtersOpen }}>
              <Ionicons name="options-outline" size={IconSizes.control} color={Colors.textDark} /><Text style={styles.small}>筛选</Text>
            </TouchableOpacity>
          </View>
          {filtersOpen ? <View style={styles.filters}>
            <View style={styles.chips}>
              {[false, true].map(all => <TouchableOpacity key={String(all)} onPress={() => { clearDrillRange(); setAllMonths(all); if (all) setViewMode('list'); }} style={[styles.chip, !drillRange && allMonths === all && styles.active]} accessibilityRole="button" accessibilityLabel={all ? '筛选全部月份' : '筛选所选月份'} accessibilityState={{ selected: !drillRange && allMonths === all }}><Text style={styles.small}>{all ? '全部月份' : `${currentMonth}月`}</Text></TouchableOpacity>)}
              {(['all', 'expense', 'income'] as const).map(value => <TouchableOpacity key={value} onPress={() => { setType(value); setCategoryId(''); setVisibleCount(200); }} style={[styles.chip, type === value && styles.active]} accessibilityRole="button" accessibilityLabel={`筛选${value === 'all' ? '全部收支' : value === 'expense' ? '支出' : '收入'}`} accessibilityState={{ selected: type === value }}><Text style={styles.small}>{value === 'all' ? '全部收支' : value === 'expense' ? '支出' : '收入'}</Text></TouchableOpacity>)}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryChips}>
              {[{ id: '', name: '全部分类' }, ...usedCategories].map(cat => <TouchableOpacity key={cat.id} onPress={() => { setCategoryId(cat.id); setVisibleCount(200); }} style={[styles.chip, categoryId === cat.id && styles.active]} accessibilityRole="button" accessibilityLabel={`筛选分类 ${cat.name}`} accessibilityState={{ selected: categoryId === cat.id }}><Text style={styles.small}>{cat.name}</Text></TouchableOpacity>)}
        </ScrollView>
          </View> : null}
          {hasFilter ? <View style={styles.resultRow}>
            <Text style={styles.resultText}>{drillRange ? `${drillRange.start} 至 ${drillRange.end}` : viewMode === 'calendar' ? activeDay : allMonths ? '全部月份' : `${currentYear}年${currentMonth}月`} · {totals.count} 笔{hasFilter ? '（筛选结果）' : ''}</Text>
            {hasFilter ? <TouchableOpacity onPress={reset} accessibilityRole="button" accessibilityLabel="重置所有筛选" style={styles.reset}><Text style={styles.small}>重置</Text></TouchableOpacity> : null}
          </View> : null}
          {hasFilter ? <View style={styles.filterTotals}>
            <Text style={styles.resultText}>支出 ¥{money(totals.expense)}</Text>
            <Text style={styles.resultText}>收入 ¥{money(totals.income)}</Text>
            <Text style={styles.resultText}>结余 ¥{money(totals.balance)}</Text>
          </View> : null}
          </View> : null}
          {viewMode === 'calendar' ? <DailyCalendar rows={matchingRows} year={currentYear} month={currentMonth} selectedDate={activeDay} onSelect={setSelectedDay} onAdd={() => openAddModal(undefined, activeDay)} /> : null}
          {searchOpen && preferences.startDay !== 1 && viewMode === 'list' && !allMonths ? <Text style={styles.resultText}>　账期 {range.start} 至 {range.end}</Text> : null}
          {groups.length ? groups.map(group => <TransactionDayGroup key={group.date} group={group} openSwipeId={openSwipeId} onSwipeChange={setOpenSwipeId} />) : <View style={styles.empty}>
            <View style={styles.emptyIcon}><Ionicons name={hasFilter ? 'search-outline' : 'create-outline'} size={IconSizes.category} color={Colors.textMuted} /></View>
            <Text style={styles.emptyTitle}>{viewMode === 'calendar' ? '这一天还没有账单' : hasFilter ? '没有符合条件的账单' : '记下第一笔'}</Text>
            <Text style={styles.emptyHint}>{hasFilter ? '试试其他关键词，或展开筛选查看全部月份。' : '从一笔小小的收支开始。'}</Text>
            <TouchableOpacity onPress={viewMode === 'calendar' ? () => openAddModal(undefined, activeDay) : hasFilter ? reset : () => openAddModal()} style={styles.add} accessibilityRole="button" accessibilityLabel={viewMode === 'calendar' ? '补记选中日期' : hasFilter ? '清除筛选条件' : '立即记一笔'}><Text style={styles.addText}>{viewMode === 'calendar' ? '＋ 补记这一天' : hasFilter ? '清除筛选条件' : '记一笔'}</Text></TouchableOpacity>
          </View>}
          {filtered.length > visibleCount ? <TouchableOpacity style={styles.add} onPress={() => setVisibleCount(count => count + 200)} accessibilityRole="button" accessibilityLabel="显示更多账单"><Text style={styles.small}>再显示 200 笔 · 共 {filtered.length} 笔</Text></TouchableOpacity> : null}
        </ScrollView>
      </SafeAreaView>
      <MonthPickerModal visible={isMonthPickerVisible} onClose={() => setIsMonthPickerVisible(false)} />
      <VoiceBookkeepingModal visible={voiceOpen} onClose={() => setVoiceOpen(false)} />
      {saveFeedback ? <View style={styles.savedNotice} accessibilityLiveRegion="polite">
        <Ionicons name="checkmark-circle-outline" size={IconSizes.control} color={Colors.cardBackground} />
        <Text style={styles.savedNoticeText}>{saveFeedback}</Text>
        {canUndoDelete ? <TouchableOpacity onPress={undoRemoveTransaction} accessibilityRole="button" accessibilityLabel="撤销" style={styles.undoNotice}>
          <Text style={[styles.undoNoticeText, { color: preferences.accent }]}>撤销</Text>
        </TouchableOpacity> : null}
        <TouchableOpacity onPress={dismissSaveFeedback} accessibilityRole="button" accessibilityLabel="关闭保存提示" style={styles.closeNotice}>
          <Ionicons name="close-outline" size={IconSizes.small} color={Colors.cardBackground} />
        </TouchableOpacity>
      </View> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  searchPanel: { paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight },
  viewRow: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: Layout.page, paddingTop: 8 },
  bookSwitch: { flex: 1, minWidth: 0, minHeight: Layout.touch, flexDirection: 'row', gap: 6, alignItems: 'center' },
  savedNotice: { position: 'absolute', bottom: 14, alignSelf: 'center', maxWidth: '90%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, borderRadius: Layout.cardRadius, backgroundColor: Colors.textDark },
  savedNoticeText: { flexShrink: 1, color: Colors.cardBackground, ...Typography.body },
  undoNotice: { minHeight: Layout.touch, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  undoNoticeText: { ...Typography.bodyStrong },
  closeNotice: { width: Layout.touch, height: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, backgroundColor: Colors.cardBackground, minHeight: 0 },
  scroll: { flex: 1, minHeight: 0 }, content: { paddingBottom: 24, flexGrow: 1 },
  searchRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Layout.page, paddingTop: 8, paddingBottom: 8 },
  searchBox: { flex: 1, minWidth: 0, paddingRight: 4 },
  clear: { width: 36, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  filterButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 10, borderRadius: Layout.controlRadius, minHeight: 44 },
  small: { ...Typography.body, color: Colors.textDark }, filters: { paddingHorizontal: Layout.page, paddingBottom: 8, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, categoryChips: { gap: 6 },
  chip: { paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: Layout.controlRadius, backgroundColor: Colors.background }, active: { backgroundColor: Colors.primaryYellowLight },
  resultRow: { paddingHorizontal: Layout.page, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36, gap: 8 },
  resultText: { ...Typography.caption, lineHeight: 18, color: Colors.textSecondary }, reset: { minHeight: 36, paddingHorizontal: 8, justifyContent: 'center' },
  filterTotals: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: Layout.page, paddingBottom: 12 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Layout.page, paddingVertical: 64, gap: 12 },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  emptyTitle: { ...Typography.section, color: Colors.textRegular }, emptyHint: { ...Typography.body, textAlign: 'center', color: Colors.textMuted },
  add: { minHeight: Layout.touch, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30, backgroundColor: Colors.primaryYellow, borderRadius: Layout.controlRadius, marginTop: 12 }, addText: { color: Colors.textDark, ...Typography.body, fontWeight: '500' },
});
