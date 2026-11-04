import * as db from './db';
import { CategoryBudget, DEFAULT_BOOK, LedgerBook, LedgerPreferences, RecurringRule, nextOccurrence, occurrenceOnOrAfter, isRecurringFinished, isLedgerDate, parseArray, parsePreferences, cleanTags } from '../utils/advanced';
import { Transaction, TransactionType } from '../types';
import { localDateString } from '../utils/calendar';
import { fromCents, toCents } from './money';

export { isRecurringFinished } from '../utils/advanced';
const validMonth = (value: string) => /^\d{4}-\d{2}$/.test(value) && isLedgerDate(value + '-01');
const validAmount = (value: number) => Number.isFinite(value) && value >= 0 && value <= 999999999.99 && Math.abs(value * 100 - Math.round(value * 100)) < 0.0001;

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
export function getCategoryBudgets(): CategoryBudget[] { return parseArray<CategoryBudget>(db.getSetting('ledger.categoryBudgets')).filter(item => item && typeof item.categoryId === 'string' && typeof item.bookId === 'string' && validMonth(item.yearMonth) && validAmount(item.amount) && item.amount > 0); }
export function setCategoryBudget(categoryId: string, yearMonth: string, amount: number): void {
  if (!validMonth(yearMonth) || !validAmount(amount)) throw new Error('预算月份或金额无效，金额最多两位小数');
  if (amount > 0 && !db.getCategories('expense').some(category => category.id === categoryId)) throw new Error('请选择有效的支出分类');
  const bookId = db.getActiveBookId();
  const budgets = getCategoryBudgets().filter(item => !(item.bookId === bookId && item.yearMonth === yearMonth && item.categoryId === categoryId));
  if (amount > 0) budgets.push({ bookId, yearMonth, categoryId, amount: fromCents(toCents(amount)) });
  db.setSetting('ledger.categoryBudgets', JSON.stringify(budgets));
}
/** Copy only missing categories in one write, so quota/storage errors cannot partially copy. */
export function copyCategoryBudgets(fromMonth: string, toMonth: string): number {
  if (!validMonth(fromMonth) || !validMonth(toMonth)) throw new Error('预算月份无效');
  const bookId = db.getActiveBookId();
  const budgets = getCategoryBudgets();
  const existing = new Set(budgets.filter(item => item.bookId === bookId && item.yearMonth === toMonth).map(item => item.categoryId));
  const categories = new Set(db.getCategories('expense').map(item => item.id));
  const additions: CategoryBudget[] = [];
  for (const item of budgets) {
    if (item.bookId !== bookId || item.yearMonth !== fromMonth || existing.has(item.categoryId) || !categories.has(item.categoryId)) continue;
    additions.push({ ...item, yearMonth: toMonth }); existing.add(item.categoryId);
  }
  if (additions.length) db.setSetting('ledger.categoryBudgets', JSON.stringify([...budgets, ...additions]));
  return additions.length;
}
function validRecurringRule(rule: RecurringRule): boolean {
  return Boolean(rule && typeof rule.id === 'string' && rule.id.trim() && rule.id.length <= 200 && typeof rule.name === 'string' && rule.name.trim() && rule.name.length <= 30 && typeof rule.bookId === 'string' && rule.bookId &&
    isLedgerDate(rule.startDate) && isLedgerDate(rule.nextDate) && rule.nextDate >= rule.startDate && (!rule.endDate || (isLedgerDate(rule.endDate) && rule.endDate >= rule.startDate)) &&
    ['daily', 'weekly', 'monthly', 'yearly'].includes(rule.frequency) && typeof rule.enabled === 'boolean' && rule.content && validAmount(rule.content.amount) && rule.content.amount > 0 && ['expense', 'income'].includes(rule.content.type) && typeof rule.content.categoryId === 'string' && rule.content.categoryId);
}
export function getRecurringRules(): RecurringRule[] {
  return parseArray<RecurringRule>(db.getSetting('ledger.recurring')).filter(validRecurringRule);
}
export function saveRecurringRule(rule: RecurringRule): void {
  if (!validRecurringRule(rule)) throw new Error('请填写有效的名称、金额、分类、重复周期和日期');
  const category = db.getCategories().find(item => item.id === rule.content.categoryId && item.type === rule.content.type);
  if (!category || !getBooks().some(book => book.id === rule.bookId)) throw new Error('请选择有效的账本和收支分类');
  const normalized = { ...rule, name: rule.name.trim(), enabled: rule.enabled && !isRecurringFinished(rule), content: { ...rule.content, bookId: rule.bookId, amount: fromCents(toCents(rule.content.amount)), date: rule.startDate,
    categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color, remark: typeof rule.content.remark === 'string' ? rule.content.remark.trim().slice(0, 120) : '', tags: cleanTags(rule.content.tags) } };
  db.setSetting('ledger.recurring', JSON.stringify([...getRecurringRules().filter(item => item.id !== rule.id), normalized]));
}
export function deleteRecurringRule(id: string): void { db.setSetting('ledger.recurring', JSON.stringify(getRecurringRules().filter(rule => rule.id !== id))); }
export function skipRecurringOccurrence(id: string): RecurringRule {
  const rule = getRecurringRules().find(item => item.id === id);
  if (!rule || !rule.enabled || isRecurringFinished(rule)) throw new Error('只能跳过进行中的定时规则');
  const nextDate = nextOccurrence(rule, rule.nextDate);
  const updated = { ...rule, nextDate, completed: nextDate <= rule.nextDate };
  updated.enabled = !isRecurringFinished(updated);
  saveRecurringRule(updated);
  return updated;
}
export function setRecurringEnabled(id: string, enabled: boolean, today = localDateString()): void {
  if (!isLedgerDate(today)) throw new Error('日期无效');
  const rule = getRecurringRules().find(item => item.id === id);
  if (!rule) throw new Error('定时规则不存在');
  if (enabled && isRecurringFinished(rule)) throw new Error('规则已结束，请修改日期后重新保存');
  const updated = { ...rule, enabled, nextDate: enabled ? occurrenceOnOrAfter(rule, today) : rule.nextDate };
  if (isRecurringFinished(updated)) updated.enabled = false;
  saveRecurringRule(updated);
}
export interface UpcomingRecurringOccurrence { ruleId: string; name: string; bookId: string; date: string; amount: number; type: TransactionType; categoryName: string; }
export function getUpcomingRecurring({ bookId = db.getActiveBookId(), from = localDateString(), days = 30, limit = 100 }: { bookId?: string; from?: string; days?: number; limit?: number } = {}): UpcomingRecurringOccurrence[] {
  if (!isLedgerDate(from) || !Number.isInteger(days) || days < 1 || days > 366 || !Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('预览日期或范围无效');
  const end = new Date(from + 'T12:00:00Z'); end.setUTCDate(end.getUTCDate() + days - 1);
  const endDate = end.getUTCFullYear() > 9999 ? '9999-12-31' : end.toISOString().slice(0, 10);
  const categories = db.getCategories();
  const results: UpcomingRecurringOccurrence[] = [];
  for (const rule of getRecurringRules()) {
    if (!rule.enabled || isRecurringFinished(rule) || rule.bookId !== bookId) continue;
    const category = categories.find(item => item.id === rule.content.categoryId && item.type === rule.content.type);
    if (!category) continue;
    let date = occurrenceOnOrAfter(rule, from); let count = 0;
    while (date <= endDate && (!rule.endDate || date <= rule.endDate) && count++ < limit) {
      results.push({ ruleId: rule.id, name: rule.name, bookId, date, amount: rule.content.amount, type: rule.content.type, categoryName: category.name });
      const next = nextOccurrence(rule, date); if (next <= date) break; date = next;
    }
  }
  return results.sort((a, b) => a.date.localeCompare(b.date) || a.ruleId.localeCompare(b.ruleId)).slice(0, limit);
}
export function runDueRecurring(today = localDateString()): number {
  if (!isLedgerDate(today)) throw new Error('日期无效');
  const rules = getRecurringRules(); let changed = false; let count = 0;
  const existing = new Set(db.getAllTransactions(true).map(row => row.id));
  const pending: Transaction[] = [];
  const categories = db.getCategories();
  const nextRules = rules.map(rule => {
    if (!rule.enabled) return rule;
    if (isRecurringFinished(rule)) { changed = true; return { ...rule, enabled: false }; }
    const category = categories.find(item => item.id === rule.content.categoryId && item.type === rule.content.type);
    if (!category) { changed = true; return { ...rule, enabled: false }; }
    const content = { ...rule.content, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color };
    if (content.categoryName !== rule.content.categoryName || content.categoryIcon !== rule.content.categoryIcon || content.categoryColor !== rule.content.categoryColor) changed = true;
    let nextDate = rule.nextDate; let steps = 0; let enabled: boolean = rule.enabled; let completed = rule.completed;
    while (nextDate <= today && (!rule.endDate || nextDate <= rule.endDate) && steps < 1000) {
      const id = `recurring_${rule.id}_${nextDate}`;
      if (!existing.has(id)) {
        // A retry reuses the deterministic ID if a later rule/settings write fails.
        pending.push({ ...content, bookId: rule.bookId || 'default', date: nextDate, id, createdAt: Date.now(), updatedAt: Date.now() });
        existing.add(id); count++;
      }
      const following = nextOccurrence(rule, nextDate); steps++; changed = true;
      if (following <= nextDate) { enabled = false; completed = true; break; }
      nextDate = following;
    }
    if (rule.endDate && nextDate > rule.endDate) { enabled = false; changed = true; }
    return { ...rule, content, nextDate, enabled, completed };
  });
  if (pending.length) db.restoreTransactions(pending);
  if (changed) db.setSetting('ledger.recurring', JSON.stringify(nextRules));
  return count;
}
