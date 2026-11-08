import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TransactionType } from '../types';
import { Colors, Typography, Layout, IconSizes } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import * as db from '../database/db';
import { DonutPieChart } from '../components/charts/DonutPieChart';
import { TrendLineChart } from '../components/charts/TrendLineChart';
import { RankingList } from '../components/charts/RankingList';
import { aggregateMonthlyTrend, billingMonthAnchor, billingMonthReference, shiftPeriod } from '../utils/ledger';
import { localDateString } from '../utils/calendar';
import { billingRange } from '../utils/advanced';
import { fromCents, toCents } from '../database/money';

type PeriodType = 'week' | 'month' | 'year';
type ViewMode = 'pie' | 'trend';

export const ChartsScreen: React.FC = () => {
  const { dataVersion, triggerHaptic, currentYear, currentMonth, activeBookId, recentTransactions, preferences, money } = useBookkeeping();

  const [activeType, setActiveType] = useState<TransactionType>('expense');
  const [activePeriod, setActivePeriod] = useState<PeriodType>('month');
  const [viewMode, setViewMode] = useState<ViewMode>('pie'); // Default to pie chart per user's request!

  const [selectedDate, setSelectedDate] = useState(() => billingMonthAnchor(currentYear, currentMonth, preferences.startDay));
  useEffect(() => {
    const timer = setTimeout(() => setSelectedDate(billingMonthAnchor(currentYear, currentMonth, preferences.startDay)), 0);
    return () => clearTimeout(timer);
  }, [currentYear, currentMonth, activeBookId, preferences.startDay]);
  const dateRef = activePeriod === 'month' ? billingMonthReference(selectedDate, preferences.startDay) : selectedDate;
  const navigatePeriod = (delta: number) => {
    triggerHaptic('selection');
    const next = shiftPeriod(dateRef, activePeriod, delta);
    if (activePeriod === 'month') {
      const [year, month] = next.split('-').map(Number);
      setSelectedDate(billingRange(year, month, preferences.startDay).start);
    } else setSelectedDate(next);
  };

  const handleTypeToggle = () => {
    triggerHaptic('selection');
    setActiveType((prev) => (prev === 'expense' ? 'income' : 'expense'));
  };

  const handlePeriodChange = (p: PeriodType) => {
    triggerHaptic('selection');
    setActivePeriod(p);
  };

  const handleViewModeChange = (mode: ViewMode) => {
    triggerHaptic('selection');
    setViewMode(mode);
  };

  // Fetch category stats for ranking & pie chart
  const categoryStats = useMemo(() => {
    void dataVersion;
    try {
      return db.getCategoryStats(activeType, activePeriod, dateRef);
    } catch {
      return [];
    }
  }, [activeType, activePeriod, dateRef, dataVersion]);

  // Fetch trend data for trend line
  const trendData = useMemo(() => {
    void dataVersion;
    try {
      const data = db.getTrendData(activeType, activePeriod, dateRef);
      if (activePeriod !== 'year') return data;
      const points = aggregateMonthlyTrend(data.points);
      return { ...data, points, avg: Math.round(data.total * 100 / Math.max(1, points.length)) / 100 };
    } catch {
      return { points: [], total: 0, avg: 0 };
    }
  }, [activeType, activePeriod, dateRef, dataVersion]);

  const totalAmount = useMemo(() => {
    return fromCents(categoryStats.reduce((acc, cur) => acc + toCents(cur.amount), 0));
  }, [categoryStats]);

  // Date range label
  const rangeLabel = useMemo(() => {
    const r = db.getDateRangeForPeriod(activePeriod, dateRef);
    if (activePeriod === 'week') {
      const s = r.start.slice(5).replace('-', '月') + '日';
      const e = r.end.slice(5).replace('-', '月') + '日';
      return `${s} ~ ${e}`;
    }
    if (activePeriod === 'month') {
      return preferences.startDay === 1 ? `${dateRef.slice(0, 4)}年 ${parseInt(dateRef.slice(5, 7), 10)}月` : `${r.start} 至 ${r.end}`;
    }
    return `${dateRef.slice(0, 4)} 年度`;
  }, [activePeriod, dateRef, preferences.startDay]);

  const range = db.getDateRangeForPeriod(activePeriod, dateRef);
  const previousRange = db.getDateRangeForPeriod(activePeriod, shiftPeriod(dateRef, activePeriod, -1));
  const periodRows = recentTransactions.filter(row => row.type === activeType && row.date >= range.start && row.date <= range.end);
  const previousTotal = recentTransactions.filter(row => row.type === activeType && row.date >= previousRange.start && row.date <= previousRange.end).reduce((sum, row) => sum + toCents(row.amount), 0);
  const currentTotal = periodRows.reduce((sum, row) => sum + toCents(row.amount), 0);
  const highestAmount = periodRows.reduce((highest, row) => Math.max(highest, row.amount), 0);
  const comparison = previousTotal ? `${currentTotal >= previousTotal ? '+' : ''}${((currentTotal - previousTotal) / previousTotal * 100).toFixed(1)}%` : '上期无记录';
  const openCategory = (categoryId: string) => router.push({ pathname: '/', params: { categoryId, transactionType: activeType, filterStart: range.start, filterEnd: range.end } });
  return (
    <View style={styles.container}>
      {/* Signature Yellow Top Header matching Screenshot 2 */}
      <View style={[styles.header, { backgroundColor: preferences.accent }]}>
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
          {/* Top Row: Type Dropdown */}
          <View style={styles.topRow}>
            <TouchableOpacity
              style={styles.typeDropdown}
              onPress={handleTypeToggle}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`当前查看${activeType === 'expense' ? '支出' : '收入'}，点击切换`}
            >
              <Text style={styles.typeText}>
                {activeType === 'expense' ? '支出' : '收入'}
              </Text>
              <Ionicons name="chevron-down" size={IconSizes.small} color={Colors.textDark} style={styles.caret} />
            </TouchableOpacity>

            {/* View Mode Toggle: Pie vs Trend */}
            <View style={styles.viewModeToggle}>
              <TouchableOpacity
                style={[styles.viewModeBtn, viewMode === 'pie' && styles.viewModeBtnActive]}
                onPress={() => handleViewModeChange('pie')}
                accessibilityRole="tab"
                accessibilityState={{ selected: viewMode === 'pie' }}
                accessibilityLabel="饼图视图"
              >
                <Ionicons
                  name="pie-chart-outline"
                  size={IconSizes.small}
                  color={viewMode === 'pie' ? Colors.textDark : Colors.textRegular}
                />
                <Text
                  style={[
                    styles.viewModeText,
                    viewMode === 'pie' && styles.viewModeTextActive,
                  ]}
                >
                  饼图
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.viewModeBtn, viewMode === 'trend' && styles.viewModeBtnActive]}
                onPress={() => handleViewModeChange('trend')}
                accessibilityRole="tab"
                accessibilityState={{ selected: viewMode === 'trend' }}
                accessibilityLabel="走势视图"
              >
                <Ionicons
                  name="trending-up"
                  size={IconSizes.small}
                  color={viewMode === 'trend' ? Colors.textDark : Colors.textRegular}
                />
                <Text
                  style={[
                    styles.viewModeText,
                    viewMode === 'trend' && styles.viewModeTextActive,
                  ]}
                >
                  走势
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Segmented Period Tabs: 周 / 月 / 年 (Screenshot 2) */}
          <View style={styles.periodTabs}>
            {(['week', 'month', 'year'] as PeriodType[]).map((p) => {
              const labelMap: Record<PeriodType, string> = {
                week: '周',
                month: '月',
                year: '年',
              };
              const isSelected = activePeriod === p;
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.periodTabItem, isSelected && styles.periodTabItemActive]}
                  onPress={() => handlePeriodChange(p)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`按${labelMap[p]}查看`}
                >
                  <Text
                    style={[
                      styles.periodTabText,
                      isSelected && styles.periodTabTextActive,
                    ]}
                  >
                    {labelMap[p]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Time Range Sub-bar */}
          <View style={styles.rangeSubBar}>
            <TouchableOpacity onPress={() => navigatePeriod(-1)} accessibilityRole="button" accessibilityLabel="查看上一期" style={styles.periodArrow}><Ionicons name="chevron-back" size={IconSizes.control} color={Colors.textDark} /></TouchableOpacity>
            <Text style={[styles.rangeText, { flex: 1, textAlign: 'center' }]}>{rangeLabel}</Text>
            <TouchableOpacity onPress={() => navigatePeriod(1)} accessibilityRole="button" accessibilityLabel="查看下一期" style={styles.periodArrow}><Ionicons name="chevron-forward" size={IconSizes.control} color={Colors.textDark} /></TouchableOpacity>
            <TouchableOpacity onPress={() => setSelectedDate(localDateString())} accessibilityRole="button" accessibilityLabel="回到当前周期" style={styles.periodArrow}><Text style={styles.rangeText}>今天</Text></TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>

      {/* Main Content Area */}
      <SafeAreaView edges={['left', 'right']} style={styles.scrollView}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ margin: Layout.page, padding: Layout.page, borderRadius: Layout.cardRadius, backgroundColor: Colors.cardBackground, flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
          <View><Text style={{ color: Colors.textSecondary, ...Typography.caption }}>账单笔数</Text><Text style={{ ...Typography.stat, color: Colors.textDark, marginTop: 5 }}>{periodRows.length}</Text></View>
          <View><Text style={{ color: Colors.textSecondary, ...Typography.caption }}>较上期总额</Text><Text style={{ ...Typography.stat, color: Colors.textDark, marginTop: 5 }}>{preferences.hideAmounts ? '••••' : comparison}</Text></View>
          <View><Text style={{ color: Colors.textSecondary, ...Typography.caption }}>单笔最高</Text><Text style={{ ...Typography.stat, color: Colors.textDark, marginTop: 5 }}>¥{money(highestAmount)}</Text></View>
        </View>
        {/* Chart View (Pie Chart or Trend Line) */}
        {viewMode === 'pie' ? (
          <DonutPieChart
            data={categoryStats}
            totalAmount={totalAmount}
            type={activeType}
          />
        ) : (
          <TrendLineChart
            points={trendData.points}
            total={trendData.total}
            avg={trendData.avg}
            averageLabel={activePeriod === 'year' ? '月均' : '日均'}
            type={activeType}
          />
        )}

        {/* Category Ranking List */}
        <RankingList data={categoryStats} type={activeType} onCategoryPress={openCategory} />
      </ScrollView>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    backgroundColor: Colors.primaryYellow,
  },
  safeArea: {
    paddingHorizontal: Layout.page,
    paddingBottom: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
  },
  typeDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Layout.touch,
  },
  typeText: {
    ...Typography.title,
    fontWeight: '500',
    color: Colors.textDark,
  },
  caret: {
    marginLeft: 4,
    marginTop: 2,
  },
  viewModeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    borderRadius: Layout.controlRadius,
    padding: 3,
    gap: 2,
  },
  viewModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: Layout.controlRadius,
    gap: 4,
  },
  viewModeBtnActive: {
    backgroundColor: Colors.cardBackground,
  },
  viewModeText: {
    ...Typography.caption,
    fontWeight: '500',
    color: Colors.textRegular,
  },
  viewModeTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  periodTabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.45)',
    borderRadius: Layout.controlRadius,
    padding: 3,
    marginTop: 8,
  },
  periodTabItem: {
    flex: 1,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Layout.controlRadius,
  },
  periodTabItemActive: {
    backgroundColor: Colors.cardBackground,
  },
  periodTabText: {
    ...Typography.body,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  periodTabTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  periodArrow: { minWidth: Layout.touch, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  rangeSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  rangeText: {
    ...Typography.body,
    color: Colors.textRegular,
    fontWeight: '500',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
});
