import { Transaction } from '../types';
import { calendarDateString, daysInMonth, localDateString } from './calendar';
import { fromCents, toCents } from '../database/money';

export interface LedgerBook { id: string; name: string; color: string; createdAt: number; }
export const DEFAULT_HEADER_TITLE = 'Woden 记账本';
export const MAX_HEADER_TITLE_LENGTH = 20;
export interface LedgerPreferences { hideAmounts: boolean; categorySort: 'recent' | 'manual'; startDay: number; accent: string; reminderTime: string; reminderEnabled: boolean; headerTitle: string; }
export interface CategoryBudget { bookId: string; yearMonth: string; categoryId: string; amount: number; }
export interface RecurringRule { id: string; name: string; bookId: string; frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; startDate: string; nextDate: string; endDate?: string; enabled: boolean; completed?: boolean; content: Omit<Transaction, 'id' | 'createdAt'>; }
export const DEFAULT_BOOK: LedgerBook = { id: 'default', name: '日常账本', color: '#FFDF3F', createdAt: 0 };
export const DEFAULT_PREFERENCES: LedgerPreferences = { hideAmounts: false, categorySort: 'recent', startDay: 1, accent: '#FFDF3F', reminderTime: '21:00', reminderEnabled: false, headerTitle: DEFAULT_HEADER_TITLE };
export const ACCENTS = ['#FFDF3F', '#A7E8CD', '#F8C7DC', '#B8DCFF'];
export function parseArray<T>(raw: string): T[] { try { const value = JSON.parse(raw); return Array.isArray(value) ? value : []; } catch { return []; } }
export function cleanTags(value: unknown): string[] {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\s,，#]+/) : [];
  return [...new Set(values.filter((tag): tag is string => typeof tag === 'string').map(tag => tag.trim().slice(0, 20)).filter(Boolean))].slice(0, 8);
}
export function normalizeHeaderTitle(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_HEADER_TITLE;
  const trimmed = Array.from(value.replace(/[\r\n]+/g, ' ').trim()).slice(0, MAX_HEADER_TITLE_LENGTH).join('').trim();
  return trimmed || DEFAULT_HEADER_TITLE;
}
export function parsePreferences(raw: string): LedgerPreferences {
  try { const value = JSON.parse(raw); return { ...DEFAULT_PREFERENCES, hideAmounts: value.hideAmounts === true, categorySort: value.categorySort === 'manual' ? 'manual' : 'recent',
    startDay: Math.max(1, Math.min(28, Math.trunc(Number(value.startDay) || 1))), accent: ACCENTS.includes(value.accent) ? value.accent : ACCENTS[0],
    reminderTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(value.reminderTime) ? value.reminderTime : '21:00', reminderEnabled: value.reminderEnabled === true,
    headerTitle: normalizeHeaderTitle(value.headerTitle) };
  } catch { return { ...DEFAULT_PREFERENCES }; }
}
export function billingRange(year: number, month: number, startDay = 1): { start: string; end: string } {
  const start = new Date(2000, 0, 1, 12); start.setFullYear(year, month - 1, startDay);
  const end = new Date(start); end.setMonth(end.getMonth() + 1); end.setDate(end.getDate() - 1);
  return { start: localDateString(start), end: localDateString(end) };
}
export function nextOccurrence(rule: Pick<RecurringRule, 'frequency' | 'startDate'>, from: string): string {
  const [y, m, d] = from.split('-').map(Number);
  const [, anchorMonth, anchorDay] = rule.startDate.split('-').map(Number);
  const date = new Date(2000, 0, 1, 12); date.setFullYear(y, m - 1, d);
  if (rule.frequency === 'daily' || rule.frequency === 'weekly') { date.setDate(date.getDate() + (rule.frequency === 'daily' ? 1 : 7)); return date.getFullYear() > 9999 ? '9999-12-31' : localDateString(date); }
  const year = rule.frequency === 'yearly' ? y + 1 : m === 12 ? y + 1 : y;
  const month = rule.frequency === 'yearly' ? anchorMonth : m === 12 ? 1 : m + 1;
  if (year > 9999) return '9999-12-31';
  return calendarDateString([year, month, Math.min(anchorDay, daysInMonth(year, month))]);
}
/** Seek without replaying years of paused daily rules. Keep the original date anchor. */
export function occurrenceOnOrAfter(rule: Pick<RecurringRule, 'frequency' | 'startDate' | 'nextDate'>, from: string): string {
  if (rule.nextDate >= from) return rule.nextDate;
  const [year, month] = from.split('-').map(Number);
  const [nextYear, nextMonth] = rule.nextDate.split('-').map(Number);
  const [, anchorMonth, anchorDay] = rule.startDate.split('-').map(Number);
  let candidate: string;
  if (rule.frequency === 'daily' || rule.frequency === 'weekly') {
    const start = new Date(rule.nextDate + 'T12:00:00Z');
    const gap = Math.ceil((new Date(from + 'T12:00:00Z').getTime() - start.getTime()) / 86400000);
    const interval = rule.frequency === 'daily' ? 1 : 7;
    start.setUTCDate(start.getUTCDate() + Math.ceil(gap / interval) * interval);
    return start.getUTCFullYear() > 9999 ? '9999-12-31' : calendarDateString([start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()]);
  }
  const targetYear = Math.max(nextYear, year);
  const targetMonth = rule.frequency === 'yearly' ? anchorMonth : year === nextYear ? Math.max(nextMonth, month) : month;
  candidate = calendarDateString([targetYear, targetMonth, Math.min(anchorDay, daysInMonth(targetYear, targetMonth))]);
  if (candidate < from) candidate = nextOccurrence(rule, candidate);
  return candidate;
}
export function isRecurringFinished(rule: RecurringRule): boolean {
  return rule.completed === true || Boolean(rule.endDate && rule.nextDate > rule.endDate);
}
export function categoryBudgetProgress(rows: Transaction[], budgets: CategoryBudget[], bookId: string, yearMonth: string, startDay = 1) {
  const [y, m] = yearMonth.split('-').map(Number); const range = billingRange(y, m, startDay);
  return budgets.filter(item => item.bookId === bookId && item.yearMonth === yearMonth).map(item => {
    const spent = rows.filter(row => (row.bookId || 'default') === bookId && row.type === 'expense' && row.categoryId === item.categoryId && row.date >= range.start && row.date <= range.end)
      .reduce((sum, row) => sum + toCents(row.amount), 0);
    return { ...item, spent: fromCents(spent), remaining: fromCents(toCents(item.amount) - spent) };
  });
}
export function mergeLedgerSetting(key: string, current: string, incoming: string): string {
  if (key === 'ledger.deletedCategories') return JSON.stringify([...new Set([...parseArray<string>(current), ...parseArray<string>(incoming)])].filter(value => typeof value === 'string'));
  if (key === 'ledger.books' || key === 'ledger.recurring' || key === 'ledger.categoryBudgets') {
    const identify = (value: any) => key === 'ledger.categoryBudgets' ? `${value.bookId}:${value.yearMonth}:${value.categoryId}` : value.id;
    return JSON.stringify([...new Map([...parseArray<any>(current), ...parseArray<any>(incoming)].filter(value => value && typeof value === 'object').map(value => [identify(value), value])).values()]);
  }
  if (key === 'ledger.preferences') return JSON.stringify(parsePreferences(incoming));
  return current || incoming;
}
export function reminderCalendar(time: string): string {
  const today = localDateString().replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Local Ledger//Daily Reminder//ZH', 'BEGIN:VEVENT', 'UID:daily-bookkeeping@local-ledger',
    `DTSTART:${today}T${time.replace(':', '')}00`, 'RRULE:FREQ=DAILY', 'SUMMARY:记一笔今天的收支', 'DESCRIPTION:打开Woden 记账本，补齐今天的账单。',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:记账提醒', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

export function isLedgerDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return year >= 1 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}
export function billingMonthForDate(value: string, startDay = 1): [number, number] {
  const [year, month, day] = value.split('-').map(Number);
  if (day >= startDay) return [year, month];
  return month === 1 ? (year === 1 ? [1, 1] : [year - 1, 12]) : [year, month - 1];
}
