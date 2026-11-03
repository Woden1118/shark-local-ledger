import * as db from './db';
import { CategoryBudget, DEFAULT_BOOK, LedgerBook, LedgerPreferences, RecurringRule, nextOccurrence, isLedgerDate, parseArray, parsePreferences } from '../utils/advanced';
import { Transaction } from '../types';
import { localDateString } from '../utils/calendar';
import { toCents } from './money';

export function getBooks(): LedgerBook[] {
  const saved = parseArray<LedgerBook>(db.getSetting('ledger.books')).filter(book => book && typeof book.id === 'string' && typeof book.name === 'string');
  const ids = new Set(saved.map(book => book.id));
  const orphanBooks = db.getAllTransactions(true).map(row => row.bookId || 'default').filter(id => !ids.has(id) && id !== 'default');
  return [saved.find(book => book.id === 'default') || DEFAULT_BOOK, ...saved.filter(book => book.id !== 'default'),
    ...[...new Set(orphanBooks)].map((id, index) => ({ id, name: '导入账本 ' + (index + 1), color: DEFAULT_BOOK.color, createdAt: 0 }))];
}
export function saveBook(name: string, id?: string): LedgerBook {
  const books = getBooks(); const trimmed = name.trim();
  if (!trimmed || trimmed.length > 20) throw new Error('账本名称需为 1–20 个字');
  if (books.some(book => book.id !== id && book.name === trimmed)) throw new Error('已有同名账本');
  const old = books.find(book => book.id === id);
  const book = { ...DEFAULT_BOOK, ...old, id: id || 'book_' + Date.now().toString(36), name: trimmed, createdAt: old?.createdAt || Date.now() };
  db.setSetting('ledger.books', JSON.stringify([...books.filter(item => item.id !== book.id), book])); return book;
}
export function deleteBook(id: string): void {
  if (id === 'default') throw new Error('日常账本可改名，不能删除');
  if (db.getAllTransactions(true).some(row => (row.bookId || 'default') === id) || getRecurringRules().some(rule => rule.bookId === id)) throw new Error('账本有账单或定时规则，保留账本可避免丢失记录');
  db.setSetting('ledger.books', JSON.stringify(getBooks().filter(book => book.id !== id)));
  if (db.getActiveBookId() === id) db.setSetting('ledger.activeBook', 'default');
}
export function getPreferences(): LedgerPreferences { return parsePreferences(db.getSetting('ledger.preferences')); }
export function savePreferences(value: Partial<LedgerPreferences>): void { db.setSetting('ledger.preferences', JSON.stringify(parsePreferences(JSON.stringify({ ...getPreferences(), ...value })))); }
export function getCategoryBudgets(): CategoryBudget[] { return parseArray<CategoryBudget>(db.getSetting('ledger.categoryBudgets')).filter(item => item && typeof item.categoryId === 'string' && typeof item.bookId === 'string' && Number.isFinite(item.amount) && item.amount > 0); }
export function setCategoryBudget(categoryId: string, yearMonth: string, amount: number): void {
  if (!/^\d{4}-\d{2}$/.test(yearMonth) || !Number.isFinite(amount) || amount < 0) throw new Error('预算金额或月份无效');
  toCents(amount);
  const bookId = db.getActiveBookId();
  const budgets = getCategoryBudgets().filter(item => !(item.bookId === bookId && item.yearMonth === yearMonth && item.categoryId === categoryId));
  if (amount > 0) budgets.push({ bookId, yearMonth, categoryId, amount });
  db.setSetting('ledger.categoryBudgets', JSON.stringify(budgets));
}
export function getRecurringRules(): RecurringRule[] {
  return parseArray<RecurringRule>(db.getSetting('ledger.recurring')).filter(rule => rule && typeof rule.id === 'string' && isLedgerDate(rule.startDate) && isLedgerDate(rule.nextDate) && ['daily', 'weekly', 'monthly', 'yearly'].includes(rule.frequency) && rule.content && typeof rule.content.amount === 'number' && Number.isFinite(rule.content.amount) && rule.content.amount > 0 && ['expense', 'income'].includes(rule.content.type) && typeof rule.content.categoryId === 'string');
}
export function saveRecurringRule(rule: RecurringRule): void {
  if (!rule.name.trim() || !rule.content.categoryId || !(rule.content.amount > 0) || !isLedgerDate(rule.startDate) || !isLedgerDate(rule.nextDate) || (rule.endDate && (!isLedgerDate(rule.endDate) || rule.endDate < rule.startDate))) throw new Error('请填写名称、金额、分类和有效日期');
  db.setSetting('ledger.recurring', JSON.stringify([...getRecurringRules().filter(item => item.id !== rule.id), rule]));
}
export function deleteRecurringRule(id: string): void { db.setSetting('ledger.recurring', JSON.stringify(getRecurringRules().filter(rule => rule.id !== id))); }
export function runDueRecurring(today = localDateString()): number {
  const rules = getRecurringRules(); let changed = false; let count = 0;
  const existing = new Set(db.getAllTransactions(true).map(row => row.id));
  const pending: Transaction[] = [];
  const categories = db.getCategories();
  const nextRules = rules.map(rule => {
    if (!rule.enabled) return rule;
    const category = categories.find(item => item.id === rule.content.categoryId && item.type === rule.content.type);
    if (!category) { changed = true; return { ...rule, enabled: false }; }
    const content = { ...rule.content, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color };
    if (content.categoryName !== rule.content.categoryName || content.categoryIcon !== rule.content.categoryIcon || content.categoryColor !== rule.content.categoryColor) changed = true;
    let nextDate = rule.nextDate; let steps = 0; let enabled: boolean = rule.enabled;
    while (nextDate <= today && (!rule.endDate || nextDate <= rule.endDate) && steps < 1000) {
      const id = `recurring_${rule.id}_${nextDate}`;
      if (!existing.has(id)) {
        // A retry reuses the deterministic ID if a later rule/settings write fails.
        pending.push({ ...content, bookId: rule.bookId || 'default', date: nextDate, id, createdAt: Date.now(), updatedAt: Date.now() });
        existing.add(id); count++;
      }
      const following = nextOccurrence(rule, nextDate); steps++; changed = true;
      if (following <= nextDate) { enabled = false; break; }
      nextDate = following;
    }
    return { ...rule, content, nextDate, enabled };
  });
  if (pending.length) db.restoreTransactions(pending);
  if (changed) db.setSetting('ledger.recurring', JSON.stringify(nextRules));
  return count;
}
