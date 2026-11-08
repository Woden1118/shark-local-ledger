import { DayGroup, Transaction, TransactionType, TrendPoint } from '../types';
import { fromCents, toCents } from '../database/money';
import { billingMonthForDate, billingRange } from './advanced';
import { localDateString } from './calendar';

export interface LedgerFilter {
  query: string;
  type: TransactionType | 'all';
  categoryId: string;
  month: string;
  startDate?: string;
  endDate?: string;
}

export function filterTransactions(rows: Transaction[], filter: LedgerFilter): Transaction[] {
  const words = filter.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    const text = `${row.remark} ${row.categoryName} ${row.date} ${row.amount.toFixed(2)} ${(row.tags || []).join(' ')}`.toLocaleLowerCase();
    return (!filter.month || row.date.startsWith(filter.month + '-')) &&
      (!filter.startDate || row.date >= filter.startDate) && (!filter.endDate || row.date <= filter.endDate) &&
      (filter.type === 'all' || row.type === filter.type) &&
      (!filter.categoryId || row.categoryId === filter.categoryId) &&
      words.every(word => text.includes(word));
  }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export function summarizeTransactions(rows: Transaction[]) {
  const expense = rows.filter(row => row.type === 'expense').reduce((sum, row) => sum + toCents(row.amount), 0);
  const income = rows.filter(row => row.type === 'income').reduce((sum, row) => sum + toCents(row.amount), 0);
  return { count: rows.length, expense: fromCents(expense), income: fromCents(income), balance: fromCents(income - expense) };
}

export function groupTransactions(rows: Transaction[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const row of rows) {
    if (!groups.has(row.date)) {
      const [y, m, d] = row.date.split('-').map(Number);
      groups.set(row.date, { date: row.date, displayDate: `${y}年${m}月${d}日`,
        dayOfWeek: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(y, m - 1, d).getDay()],
        totalExpense: 0, totalIncome: 0, transactions: [] });
    }
    const group = groups.get(row.date)!;
    group.transactions.push(row);
    const field = row.type === 'expense' ? 'totalExpense' : 'totalIncome';
    group[field] = fromCents(toCents(group[field]) + toCents(row.amount));
  }
  return [...groups.values()];
}

/** Limit rendered rows without turning a partially visible day's total into a partial total. */
export function visibleTransactionGroups(rows: Transaction[], limit: number): DayGroup[] {
  let remaining = Math.max(0, Math.floor(limit));
  const visible: DayGroup[] = [];
  for (const group of groupTransactions(rows)) {
    if (remaining <= 0) break;
    const transactions = group.transactions.slice(0, remaining);
    visible.push({ ...group, transactions });
    remaining -= transactions.length;
  }
  return visible;
}

// Annual charts use twelve monthly totals instead of hundreds of overlapping days.
export function aggregateMonthlyTrend(points: TrendPoint[]): TrendPoint[] {
  const months = new Map<string, number>();
  for (const point of points) {
    const month = point.date.slice(0, 7);
    months.set(month, (months.get(month) || 0) + toCents(point.amount));
  }
  return [...months].map(([date, cents]) => ({ date: date + '-01', dateLabel: `${Number(date.slice(5))}月`, amount: fromCents(cents) }));
}

export function chartLabelIndices(count: number, width: number): Set<number> {
  if (count < 1) return new Set();
  const labels = Math.min(count, Math.max(2, Math.floor((width - 48) / 54) + 1));
  return new Set(Array.from({ length: labels }, (_, i) => Math.round(i * (count - 1) / Math.max(1, labels - 1))));
}

export function shiftPeriod(date: string, period: 'week' | 'month' | 'year', delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(y, m - 1, d, 12);
  if (period === 'week') value.setDate(value.getDate() + 7 * delta);
  else if (period === 'month') value.setFullYear(y, m - 1 + delta, 1);
  else value.setFullYear(y + delta, 0, 1);
  return localDateString(value);
}

/** Monthly queries use a billing-month label, while week/year queries use an actual date. */
export function billingMonthReference(date: string, startDay = 1): string {
  const [year, month] = billingMonthForDate(date, startDay);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

/** Start with today in the current billing month, or its first day when browsing history. */
export function billingMonthAnchor(year: number, month: number, startDay = 1, today = localDateString()): string {
  const range = billingRange(year, month, startDay);
  return today >= range.start && today <= range.end ? today : range.start;
}

export function dailyBudget(budget: number, expense: number, year: number, month: number, today = new Date(), startDay = 1): number | null {
  const range = billingRange(year, month, startDay);
  const current = localDateString(today);
  if (!budget || range.end < current) return null;
  const start = current < range.start ? range.start : current;
  const count = Math.max(1, Math.round((new Date(range.end + 'T12:00:00').getTime() - new Date(start + 'T12:00:00').getTime()) / 86400000) + 1);
  return fromCents(Math.floor(Math.max(0, toCents(budget) - toCents(expense)) / count));
}
