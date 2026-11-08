import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Typography, Layout, IconSizes } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import { getMonthlySummary } from '../database/db';
import { BudgetModal } from '../components/home/BudgetModal';
import { LedgerTools, ToolSection } from '../components/features/LedgerTools';
import { MonthPickerModal } from '../components/home/MonthPickerModal';

interface BooksScreenProps {
  onOpenDetails: () => void;
}

export const BooksScreen: React.FC<BooksScreenProps> = ({ onOpenDetails }) => {
  const {
    currentYear,
    currentMonth,
    monthlySummary,
    budget,
    dataVersion,
    setCurrentYearMonth,
    triggerHaptic, books, activeBookId, preferences, money,
  } = useBookkeeping();
  const [toolSection, setToolSection] = useState<ToolSection | null>(null);
  const [monthPickerVisible, setMonthPickerVisible] = useState(false);
  const [budgetVisible, setBudgetVisible] = useState(false);

  const monthlyBooks = useMemo(() => {
    // Re-read saved summaries after adding, editing, deleting, or importing data.
    void dataVersion;
    return Array.from({ length: 6 }, (_, offset) => {
      const date = new Date(currentYear, currentMonth - 1 - offset, 1);
      return getMonthlySummary(date.getFullYear(), date.getMonth() + 1);
    });
  }, [currentYear, currentMonth, dataVersion]);

  const budgetDifference = budget - monthlySummary.totalExpense;
  const budgetProgress = budget > 0
    ? Math.min(monthlySummary.totalExpense / budget, 1)
    : 0;

  const openMonthDetails = (year: number, month: number) => {
    setCurrentYearMonth(year, month);
    onOpenDetails();
  };

  return (
    <View style={styles.container}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.header, { backgroundColor: preferences.accent }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TouchableOpacity style={styles.bookSelector} onPress={() => setToolSection('books')} accessibilityRole="button" accessibilityLabel="管理和切换账本"><Text style={styles.title} numberOfLines={1}>{books.find(book => book.id === activeBookId)?.name || '日常账本'}</Text><Ionicons name="chevron-down" size={IconSizes.small} color={Colors.textDark} /></TouchableOpacity>
            <Text style={styles.subtitle}>{books.length} 个独立账本 · 点击名称管理</Text>
          </View>
          <TouchableOpacity
            style={styles.monthButton}
            onPress={() => {
              triggerHaptic('selection');
              setMonthPickerVisible(true);
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="选择账本月份"
          >
            <Ionicons name="calendar-outline" size={IconSizes.control} color={Colors.textDark} />
            <Text style={styles.monthButtonLabel}>选月份</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['left', 'right']} style={styles.scroll}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.overviewCard}>
          <View style={styles.cardHeading}>
            <View style={styles.bookIcon}>
              <Ionicons name="wallet-outline" size={IconSizes.control} color={Colors.textDark} />
            </View>
            <View style={styles.bookHeading}>
              <Text style={styles.bookTitle}>{currentYear}年{currentMonth}月账本</Text>
              <Text style={styles.caption}>月度收支概览</Text>
            </View>
            <View style={styles.monthBadge}>
              <Text style={styles.monthBadgeText}>月账本</Text>
            </View>
          </View>
          <Text style={styles.balanceLabel}>本月结余</Text>
          <Text
            style={[styles.balance, monthlySummary.balance < 0 && styles.negative]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            ¥ {money(monthlySummary.balance)}
          </Text>
          <View style={styles.totalsRow}>
            <View style={styles.totalColumn}>
              <Text style={styles.caption}>收入</Text>
              <Text style={[styles.total, styles.income]} numberOfLines={1} adjustsFontSizeToFit>
                ¥ {money(monthlySummary.totalIncome)}
              </Text>
            </View>
            <View style={styles.totalDivider} />
            <View style={styles.totalColumn}>
              <Text style={styles.caption}>支出</Text>
              <Text style={styles.total} numberOfLines={1} adjustsFontSizeToFit>
                ¥ {money(monthlySummary.totalExpense)}
              </Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={styles.budgetCard}
          activeOpacity={0.8}
          onPress={() => setBudgetVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="设置账本月度预算"
        >
          <View style={styles.budgetHeading}>
            <Text style={styles.sectionTitle}>月度预算</Text>
            <View style={styles.budgetAction}>
              <Text style={styles.caption}>
                {budget > 0 ? `预算 ¥${money(budget)}` : '去设置'}
              </Text>
              <Ionicons name="chevron-forward" size={IconSizes.small} color={Colors.textSecondary} />
            </View>
          </View>
          <Text style={[styles.budgetStatus, budget > 0 && budgetDifference < 0 && styles.negative]}>
            {budget > 0
              ? `${budgetDifference < 0 ? '已超出' : '还可支出'} ¥${money(Math.abs(budgetDifference))}`
              : '给这个月的花费定个小目标'}
          </Text>
          <View style={styles.progressTrack}>
            <View style={[
              styles.progressFill,
              {
                width: `${budgetProgress * 100}%`,
                backgroundColor: budgetDifference < 0 ? Colors.dangerRed : Colors.primaryYellow,
              },
            ]} />
          </View>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
          <TouchableOpacity style={[styles.budgetCard, { flex: 1, marginBottom: 0 }]} accessibilityRole="button" accessibilityLabel="打开分类预算" onPress={() => setToolSection('budgets')}><Ionicons name="pie-chart-outline" size={IconSizes.control} color={Colors.textRegular} /><Text style={styles.sectionTitle}>分类预算</Text><Text style={styles.caption}>逐类掌握花费</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.budgetCard, { flex: 1, marginBottom: 0 }]} accessibilityRole="button" accessibilityLabel="打开定时记账" onPress={() => setToolSection('recurring')}><Ionicons name="repeat-outline" size={IconSizes.control} color={Colors.textRegular} /><Text style={styles.sectionTitle}>定时记账</Text><Text style={styles.caption}>到期自动补记</Text></TouchableOpacity>
        </View>
        <View style={styles.historyHeading}>
          <Text style={styles.sectionTitle}>月度账本</Text>
          <Text style={styles.caption}>点击月份查看明细</Text>
        </View>
        <View style={styles.historyCard}>
          {monthlyBooks.map((book, index) => (
            <TouchableOpacity
              key={`${book.year}-${book.month}`}
              style={[styles.historyRow, index > 0 && styles.rowDivider]}
              activeOpacity={0.7}
              onPress={() => openMonthDetails(book.year, book.month)}
              accessibilityRole="button"
              accessibilityLabel={`查看${book.year}年${book.month}月账本`}
            >
              <View style={[styles.monthTile, index === 0 && styles.currentMonthTile]}>
                <Text style={styles.monthTileText}>{String(book.month).padStart(2, '0')}</Text>
                <Text style={styles.monthTileUnit}>月</Text>
              </View>
              <View style={styles.historyInfo}>
                <Text style={styles.historyTitle}>{book.year}年{book.month}月</Text>
                <Text style={styles.historySummary} numberOfLines={1}>
                  收入 {money(book.totalIncome)} · 支出 {money(book.totalExpense)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={IconSizes.small} color={Colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      </SafeAreaView>

      {toolSection ? <LedgerTools section={toolSection} onClose={() => setToolSection(null)} /> : null}
      <MonthPickerModal visible={monthPickerVisible} onClose={() => setMonthPickerVisible(false)} />
      <BudgetModal visible={budgetVisible} onClose={() => setBudgetVisible(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.primaryYellow },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Layout.page, paddingVertical: 14, minHeight: 56,
  },
  bookSelector: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { ...Typography.title, color: Colors.textDark, flexShrink: 1 },
  subtitle: { ...Typography.caption, lineHeight: 18, marginTop: 6, color: Colors.textRegular },
  monthButton: {
    minHeight: Layout.touch, paddingHorizontal: 12, borderRadius: Layout.controlRadius,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  monthButtonLabel: { ...Typography.caption, fontWeight: '500', color: Colors.textDark },
  scroll: { flex: 1 },
  content: { padding: Layout.page, paddingBottom: 32, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  overviewCard: { backgroundColor: Colors.cardBackground, borderRadius: Layout.cardRadius, padding: Layout.page },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bookIcon: {
    width: 44, height: 44, borderRadius: Layout.cardRadius, backgroundColor: Colors.primaryYellowLight,
    alignItems: 'center', justifyContent: 'center',
  },
  bookHeading: { flex: 1 },
  bookTitle: { ...Typography.section, fontWeight: '500', color: Colors.textDark, marginBottom: 4 },
  caption: { ...Typography.caption, lineHeight: 18, color: Colors.textSecondary },
  monthBadge: { backgroundColor: Colors.background, paddingHorizontal: 8, paddingVertical: 4, borderRadius: Layout.controlRadius },
  monthBadgeText: { ...Typography.caption, color: Colors.textSecondary },
  balanceLabel: { ...Typography.caption, color: Colors.textSecondary, marginTop: 24 },
  balance: { ...Typography.stat, color: Colors.textDark, marginTop: 4 },
  negative: { color: Colors.dangerRed },
  totalsRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 18, marginTop: 18, borderTopWidth: 1, borderTopColor: Colors.borderLight },
  totalColumn: { flex: 1 },
  total: { ...Typography.stat, color: Colors.textDark, marginTop: 4 },
  income: { color: Colors.incomeGreen },
  totalDivider: { width: 1, height: 34, backgroundColor: Colors.borderLight, marginRight: 20 },
  budgetCard: { backgroundColor: Colors.cardBackground, borderRadius: Layout.cardRadius, padding: Layout.page },
  budgetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  budgetAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionTitle: { ...Typography.section, color: Colors.textDark },
  budgetStatus: { ...Typography.body, color: Colors.textRegular, marginTop: 12 },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: Colors.background, overflow: 'hidden', marginTop: 12 },
  progressFill: { height: '100%', borderRadius: 3 },
  historyHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, paddingHorizontal: 2 },
  historyCard: { backgroundColor: Colors.cardBackground, borderRadius: Layout.cardRadius, paddingHorizontal: Layout.page },
  historyRow: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: Colors.borderLight },
  monthTile: { width: 42, height: 48, borderRadius: Layout.controlRadius, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  currentMonthTile: { backgroundColor: Colors.primaryYellowLight },
  monthTileText: { ...Typography.section, fontWeight: '500', color: Colors.textDark },
  monthTileUnit: { ...Typography.caption, color: Colors.textSecondary, marginTop: 1 },
  historyInfo: { flex: 1, minWidth: 0 },
  historyTitle: { ...Typography.body, fontWeight: '500', color: Colors.textDark },
  historySummary: { ...Typography.caption, color: Colors.textSecondary, marginTop: 5 },
});
