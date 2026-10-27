import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TransactionType } from '../types';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import * as db from '../database/db';
import { DonutPieChart } from '../components/charts/DonutPieChart';
import { TrendLineChart } from '../components/charts/TrendLineChart';
import { RankingList } from '../components/charts/RankingList';
import { aggregateMonthlyTrend, shiftPeriod } from '../utils/ledger';
import { localDateString } from '../utils/calendar';

type PeriodType = 'week' | 'month' | 'year';
type ViewMode = 'pie' | 'trend';

export const ChartsScreen: React.FC = () => {
  const { dataVersion, triggerHaptic, currentYear, currentMonth } = useBookkeeping();

  const [activeType, setActiveType] = useState<TransactionType>('expense');
  const [activePeriod, setActivePeriod] = useState<PeriodType>('month');
  const [viewMode, setViewMode] = useState<ViewMode>('pie'); // Default to pie chart per user's request!

  const [dateRef, setDateRef] = useState(() => `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`);
  const navigatePeriod = (delta: number) => {
    triggerHaptic('selection');
    setDateRef(value => shiftPeriod(value, activePeriod, delta));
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
    return categoryStats.reduce((acc, cur) => acc + cur.amount, 0);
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
      return `${dateRef.slice(0, 4)}年 ${parseInt(dateRef.slice(5, 7), 10)}月`;
    }
    return `${dateRef.slice(0, 4)} 年度`;
  }, [activePeriod, dateRef]);

  return (
    <View style={styles.container}>
      {/* Signature Yellow Top Header matching Screenshot 2 */}
      <View style={styles.header}>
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
              <Ionicons name="caret-down" size={14} color={Colors.textDark} style={styles.caret} />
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
                  name="pie-chart"
                  size={14}
                  color={viewMode === 'pie' ? Colors.textDark : '#665500'}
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
                  size={14}
                  color={viewMode === 'trend' ? Colors.textDark : '#665500'}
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
            <TouchableOpacity onPress={() => navigatePeriod(-1)} accessibilityRole="button" accessibilityLabel="查看上一期" style={styles.periodArrow}><Ionicons name="chevron-back" size={20} color={Colors.textDark} /></TouchableOpacity>
            <Text style={[styles.rangeText, { flex: 1, textAlign: 'center' }]}>{rangeLabel}</Text>
            <TouchableOpacity onPress={() => navigatePeriod(1)} accessibilityRole="button" accessibilityLabel="查看下一期" style={styles.periodArrow}><Ionicons name="chevron-forward" size={20} color={Colors.textDark} /></TouchableOpacity>
            <TouchableOpacity onPress={() => setDateRef(localDateString())} accessibilityRole="button" accessibilityLabel="回到当前周期" style={styles.periodArrow}><Text style={styles.rangeText}>今天</Text></TouchableOpacity>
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
        <RankingList data={categoryStats} type={activeType} />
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
    paddingBottom: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  typeDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  typeText: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textDark,
  },
  caret: {
    marginLeft: 4,
    marginTop: 2,
  },
  viewModeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    borderRadius: 16,
    padding: 3,
    gap: 2,
  },
  viewModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    gap: 4,
  },
  viewModeBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  viewModeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#665500',
  },
  viewModeTextActive: {
    color: Colors.textDark,
    fontWeight: '700',
  },
  periodTabs: {
    flexDirection: 'row',
    backgroundColor: '#262626',
    borderRadius: 8,
    padding: 3,
    marginTop: 8,
  },
  periodTabItem: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 6,
  },
  periodTabItemActive: {
    backgroundColor: Colors.primaryYellow,
  },
  periodTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#A0A0A0',
  },
  periodTabTextActive: {
    color: Colors.textDark,
    fontWeight: '700',
  },
  periodArrow: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  rangeSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  rangeText: {
    fontSize: 13,
    color: '#665500',
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
});
