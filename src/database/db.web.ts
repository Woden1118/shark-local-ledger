import {
  AppSetting,
  Category,
  CategoryStat,
  DayGroup,
  MonthlySummary,
  Transaction,
  TransactionTemplate,
  TransactionType,
  TrendPoint,
} from '../types';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from '../constants/categories';
import { fromCents, parseImportedCents, toCents } from './money';
import { transactionsCSV } from '../utils/csv';
import { validateCategoryName } from '../utils/categoryManagement';
import { billingRange, isLedgerDate, cleanTags, mergeLedgerSetting, parseArray, parsePreferences } from '../utils/advanced';
import { applyCategoryOrder, promoteMedicalOverBeauty } from '../utils/categoryOrder';

const STORAGE_KEY = 'shark-bookkeeping:web:v3';
const CATEGORY_SCHEMA_VERSION = 1;

type StoredTransaction = Omit<Transaction, 'amount'> & { amountCents: number };
type StoredTemplate = Omit<TransactionTemplate, 'amount'> & { amountCents: number };

interface WebState {
  version: 3;
  categorySchemaVersion?: number;
  transactions: StoredTransaction[];
  categories: Category[];
  templates: StoredTemplate[];
  budgets: Record<string, number>;
  settings: Record<string, AppSetting>;
}

export interface ImportPreview {
  transactions: number;
  categories: number;
  templates: number;
  budgets: number;
  settings: number;
  skipped: number;
}

let memoryState: WebState | null = null;
let storageListenerReady = false;

function createInitialState(): WebState {
  return {
    version: 3,
    categorySchemaVersion: CATEGORY_SCHEMA_VERSION,
    transactions: [],
    categories: [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES].map((item) => ({
      ...item,
      isCustom: false,
    })),
    templates: [],
    budgets: {},
    settings: {},
  };
}

function getStorage(): Storage | null {
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
}

function readState(): WebState {
  if (!storageListenerReady && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', event => { if (event.key === STORAGE_KEY) memoryState = null; });
    storageListenerReady = true;
  }
  if (memoryState) return memoryState;

  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WebState>;
        const hasStoredCategories = Array.isArray(parsed.categories);
        const currentCategorySchema =
          typeof parsed.categorySchemaVersion === 'number' ? parsed.categorySchemaVersion : 0;
        let categories = hasStoredCategories
          ? parsed.categories!
          : createInitialState().categories;
        let needsSave = false;
        if (hasStoredCategories && currentCategorySchema < CATEGORY_SCHEMA_VERSION) {
          categories = promoteMedicalOverBeauty(categories).categories;
          needsSave = true;
        }
        memoryState = {
          version: 3,
          categorySchemaVersion: CATEGORY_SCHEMA_VERSION,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          categories,
          templates: Array.isArray(parsed.templates) ? parsed.templates : [],
          budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : {},
          settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
        };
        if (needsSave) {
          try {
            saveState(memoryState);
          } catch {
            // Preserve migrated in-memory state if storage is temporarily unavailable during read.
          }
        }
        return memoryState;
      }
    } catch (error) {
      console.warn('Failed to read browser bookkeeping data:', error);
      throw new Error('本机账本暂时无法读取，请保留网站数据并重试。');
    }
  }

  memoryState = createInitialState();
  return memoryState;
}

function saveState(state = readState()) {
  const storage = getStorage();
  if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state));
  memoryState = state;
}

function toTransaction(item: StoredTransaction): Transaction {
  const { amountCents, ...rest } = item;
  return { ...rest, amount: fromCents(amountCents) };
}

function toTemplate(item: StoredTemplate): TransactionTemplate {
  const { amountCents, ...rest } = item;
  return { ...rest, amount: fromCents(amountCents) };
}

function toStoredTransaction(item: Transaction): StoredTransaction {
  const { amount, ...rest } = item;
  return { ...rest, amountCents: toCents(amount) };
}

function toStoredTemplate(item: TransactionTemplate): StoredTemplate {
  const { amount, ...rest } = item;
  return { ...rest, amountCents: toCents(amount) };
}

export async function prepareDatabase(): Promise<void> {
  readState();
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function formatDayDisplay(dateStr: string): { displayDate: string; dayOfWeek: string } {
  const [year, month, day] = dateStr.split('-').map((value) => parseInt(value, 10));
  const date = new Date(year, month - 1, day);
  return {
    displayDate: month.toString().padStart(2, '0') + '月' + day.toString().padStart(2, '0') + '日',
    dayOfWeek: WEEKDAYS[date.getDay()] || '',
  };
}

export function getCategories(type?: TransactionType): Category[] {
  return readState()
    .categories.filter((item) => !type || item.type === type)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((item) => ({ ...item }));
}

export function addCategory(
  data: Omit<Category, 'id' | 'isCustom'> & { isCustom?: boolean }
): Category {
  const state = readState();
  const category: Category = {
    ...data,
    name: validateCategoryName(state.categories, data.name, data.type),
    sortOrder: data.sortOrder || 100,
    id: 'custom_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
    isCustom: true,
  };
  saveState({ ...state, categories: [...state.categories, category] });
  return { ...category };
}

export function updateCategory(data: Pick<Category, 'id' | 'name' | 'icon' | 'color'>): Category {
  const state = readState();
  const existing = state.categories.find(category => category.id === data.id);
  if (!existing) throw new Error('分类已被删除');
  const category = { ...existing, name: validateCategoryName(state.categories, data.name, existing.type, data.id), icon: data.icon, color: data.color };
  const updateSnapshot = <T extends { categoryId: string }>(item: T): T => item.categoryId === category.id
    ? { ...item, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color } : item;
  saveState({
    ...state,
    categories: state.categories.map(item => item.id === category.id ? category : item),
    transactions: state.transactions.map(updateSnapshot),
    templates: state.templates.map(updateSnapshot),
  });
  return { ...category };
}

export function deleteCategory(id: string): void {
  const state = readState();
  const key = 'ledger.deletedCategories';
  const deleted = [...new Set([...parseArray<string>(state.settings[key]?.value || ''), id])];
  saveState({ ...state, categories: state.categories.filter(item => item.id !== id), settings: { ...state.settings, [key]: { key, value: JSON.stringify(deleted), updatedAt: Date.now() } } });
}

export function saveCategoryOrder(type: TransactionType, orderedIds: string[]): void {
  const state = readState();
  saveState({ ...state, categories: applyCategoryOrder(state.categories, type, orderedIds) });
}

export function addTransaction(data: Omit<Transaction, 'id' | 'createdAt'>): Transaction {
  const now = Date.now();
  const transaction: Transaction = {
    ...data,
    bookId: data.bookId || getActiveBookId(),
    tags: cleanTags(data.tags),
    amount: fromCents(toCents(data.amount)),
    id: now.toString(36) + '_' + Math.random().toString(36).slice(2, 8),
    createdAt: now,
    updatedAt: now,
  };
  const state = readState();
  saveState({ ...state, transactions: [...state.transactions, toStoredTransaction(transaction)] });
  return transaction;
}

export function updateTransaction(transaction: Transaction): void {
  const state = readState();
  const index = state.transactions.findIndex((item) => item.id === transaction.id);
  if (index < 0) throw new Error('这笔账单已被删除，请返回明细后重新记账。');
  const transactions = state.transactions.slice();
  transactions[index] = toStoredTransaction({ ...transaction, amount: fromCents(toCents(transaction.amount)), tags: cleanTags(transaction.tags), updatedAt: Date.now() });
  saveState({ ...state, transactions });
}

export function getAllTransactions(allBooks = false): Transaction[] {
  return readState().transactions.filter(item => allBooks || (item.bookId || 'default') === getActiveBookId()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).map(toTransaction);
}

export function getTransaction(id: string): Transaction | null {
  const item = readState().transactions.find((transaction) => transaction.id === id);
  return item ? toTransaction(item) : null;
}

export function deleteTransaction(id: string): void {
  const state = readState();
  saveState({ ...state, transactions: state.transactions.filter(item => item.id !== id) });
}

export function restoreTransaction(transaction: Transaction): void {
  const state = readState();
  const transactions = state.transactions.filter((item) => item.id !== transaction.id);
  saveState({ ...state, transactions: [...transactions, toStoredTransaction(transaction)] });
}

export function getMonthlySummary(year: number, month: number): MonthlySummary {
  const range = billingRange(year, month, getCycleStartDay());
  let expenseCents = 0;
  let incomeCents = 0;
  for (const item of readState().transactions.filter(row => (row.bookId || 'default') === getActiveBookId())) {
    if (item.date < range.start || item.date > range.end) continue;
    if (item.type === 'expense') expenseCents += item.amountCents;
    else incomeCents += item.amountCents;
  }
  return {
    year,
    month,
    totalExpense: fromCents(expenseCents),
    totalIncome: fromCents(incomeCents),
    balance: fromCents(incomeCents - expenseCents),
  };
}

export function getGroupedTransactions(year: number, month: number): DayGroup[] {
  const range = billingRange(year, month, getCycleStartDay());
  const transactions = readState()
    .transactions.filter(item => (item.bookId || 'default') === getActiveBookId() && item.date >= range.start && item.date <= range.end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .map(toTransaction);
  const groups = new Map<string, DayGroup>();

  for (const transaction of transactions) {
    if (!groups.has(transaction.date)) {
      const labels = formatDayDisplay(transaction.date);
      groups.set(transaction.date, {
        date: transaction.date,
        displayDate: labels.displayDate,
        dayOfWeek: labels.dayOfWeek,
        totalExpense: 0,
        totalIncome: 0,
        transactions: [],
      });
    }
    const group = groups.get(transaction.date)!;
    group.transactions.push(transaction);
    if (transaction.type === 'expense') {
      group.totalExpense = fromCents(toCents(group.totalExpense) + toCents(transaction.amount));
    } else {
      group.totalIncome = fromCents(toCents(group.totalIncome) + toCents(transaction.amount));
    }
  }

  return Array.from(groups.values());
}

export function getCategoryStats(
  type: TransactionType,
  period: 'week' | 'month' | 'year',
  dateRef: string
): CategoryStat[] {
  const range = getDateRangeForPeriod(period, dateRef);
  const totals = new Map<string, { transaction: StoredTransaction; amountCents: number; count: number }>();

  for (const item of readState().transactions.filter(row => (row.bookId || 'default') === getActiveBookId())) {
    if (item.type !== type || item.date < range.start || item.date > range.end) continue;
    const current = totals.get(item.categoryId);
    if (current) {
      current.amountCents += item.amountCents;
      current.count += 1;
    } else {
      totals.set(item.categoryId, { transaction: item, amountCents: item.amountCents, count: 1 });
    }
  }

  const totalCents = Array.from(totals.values()).reduce((sum, item) => sum + item.amountCents, 0);
  return Array.from(totals.entries())
    .map(([categoryId, item]) => ({
      categoryId,
      categoryName: item.transaction.categoryName,
      categoryIcon: item.transaction.categoryIcon,
      categoryColor: item.transaction.categoryColor,
      type,
      amount: fromCents(item.amountCents),
      percentage: totalCents > 0 ? Math.round((item.amountCents / totalCents) * 1000) / 10 : 0,
      count: item.count,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function getTrendData(
  type: TransactionType,
  period: 'week' | 'month' | 'year',
  dateRef: string
): { points: TrendPoint[]; total: number; avg: number } {
  const range = getDateRangeForPeriod(period, dateRef);
  const byDate = new Map<string, number>();
  for (const item of readState().transactions.filter(row => (row.bookId || 'default') === getActiveBookId())) {
    if (item.type === type && item.date >= range.start && item.date <= range.end) {
      byDate.set(item.date, (byDate.get(item.date) || 0) + item.amountCents);
    }
  }

  const points: TrendPoint[] = [];
  let totalCents = 0;
  const [startYear, startMonth, startDay] = range.start.split('-').map(Number);
  const [endYear, endMonth, endDay] = range.end.split('-').map(Number);
  const start = new Date(startYear, startMonth - 1, startDay);
  const end = new Date(endYear, endMonth - 1, endDay);
  const today = new Date();
  const todayStr =
    today.getFullYear() +
    '-' +
    (today.getMonth() + 1).toString().padStart(2, '0') +
    '-' +
    today.getDate().toString().padStart(2, '0');

  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    const date =
      cursor.getFullYear() +
      '-' +
      (cursor.getMonth() + 1).toString().padStart(2, '0') +
      '-' +
      cursor.getDate().toString().padStart(2, '0');
    const amountCents = byDate.get(date) || 0;
    totalCents += amountCents;
    points.push({
      date,
      dateLabel: date === todayStr ? '今天' : date.slice(5),
      amount: fromCents(amountCents),
    });
  }

  return {
    points,
    total: fromCents(totalCents),
    avg: points.length > 0 ? fromCents(Math.round(totalCents / points.length)) : 0,
  };
}

export function getDateRangeForPeriod(
  period: 'week' | 'month' | 'year',
  dateRef: string
): { start: string; end: string } {
  const [year, month, day] = dateRef.split('-').map(Number);
  const base = new Date(year, month - 1, day);
  const format = (date: Date) =>
    date.getFullYear() +
    '-' +
    (date.getMonth() + 1).toString().padStart(2, '0') +
    '-' +
    date.getDate().toString().padStart(2, '0');

  if (period === 'week') {
    const monday = new Date(base);
    monday.setDate(base.getDate() + (base.getDay() === 0 ? -6 : 1 - base.getDay()));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { start: format(monday), end: format(sunday) };
  }
  if (period === 'month') {
    return billingRange(year, month, getCycleStartDay());
  }
  return { start: year + '-01-01', end: year + '-12-31' };
}

export function getBudget(yearMonth: string): number {
  return fromCents(readState().budgets[scopedBudgetKey(yearMonth)] || 0);
}

export function setBudget(yearMonth: string, amount: number): void {
  const state = readState();
  yearMonth = scopedBudgetKey(yearMonth);
  const amountCents = Math.max(0, toCents(amount));
  const budgets = { ...state.budgets };
  if (amountCents === 0) delete budgets[yearMonth];
  else budgets[yearMonth] = amountCents;
  saveState({ ...state, budgets });
}

export function getTemplates(type?: TransactionType, allBooks = false): TransactionTemplate[] {
  return readState()
    .templates.filter(item => (allBooks || (item.bookId || 'default') === getActiveBookId()) && (!type || item.type === type))
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
    .map(toTemplate);
}

export function addTemplate(
  data: Omit<TransactionTemplate, 'id' | 'createdAt'>
): TransactionTemplate {
  const now = Date.now();
  const template: TransactionTemplate = {
    ...data,
    name: data.name.trim(),
    bookId: data.bookId || getActiveBookId(),
    tags: cleanTags(data.tags),
    amount: fromCents(toCents(data.amount)),
    id: 'template_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 7),
    createdAt: now,
    updatedAt: now,
  };
  const state = readState();
  saveState({ ...state, templates: [...state.templates, toStoredTemplate(template)] });
  return template;
}

export function deleteTemplate(id: string): void {
  const state = readState();
  saveState({ ...state, templates: state.templates.filter(item => item.id !== id) });
}

export function getSetting(key: string, fallback = ''): string {
  return readState().settings[key]?.value ?? fallback;
}

export function setSetting(key: string, value: string): void {
  const state = readState();
  saveState({ ...state, settings: { ...state.settings, [key]: { key, value, updatedAt: Date.now() } } });
}

export function getAppSettings(): AppSetting[] {
  return Object.values(readState().settings).sort((a, b) => a.key.localeCompare(b.key));
}

export function exportToJSON(): string {
  const state = readState();
  return JSON.stringify(
    {
      version: '4.0',
      exportDate: new Date().toISOString(),
      transactions: state.transactions.map(toTransaction),
      categories: getCategories(),
      templates: getTemplates(undefined, true),
      settings: getAppSettings().filter(item => item.key.startsWith('ledger.')),
      budgets: Object.entries(state.budgets)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([yearMonth, amountCents]) => ({ yearMonth, amount: fromCents(amountCents) })),
    },
    null,
    2
  );
}

export function exportToCSV(): string {
  return transactionsCSV(getAllTransactions());
}

function validTransaction(value: any): boolean {
  return Boolean(
    value &&
      typeof value.id === 'string' &&
      (value.type === 'expense' || value.type === 'income') &&
      typeof value.categoryId === 'string' &&
      isLedgerDate(value.date) &&
      parseImportedCents(value.amount, value.amountCents) !== null
  );
}

function validTemplate(value: any): boolean {
  return Boolean(
    value &&
      typeof value.id === 'string' &&
      typeof value.name === 'string' &&
      (value.type === 'expense' || value.type === 'income') &&
      typeof value.categoryId === 'string' &&
      parseImportedCents(value.amount, value.amountCents) !== null
  );
}

export function previewImportJSON(jsonString: string): ImportPreview {
  try {
    const data = JSON.parse(jsonString);
    const transactions = Array.isArray(data.transactions) ? data.transactions : [];
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const templates = Array.isArray(data.templates) ? data.templates : [];
    const budgets = Array.isArray(data.budgets) ? data.budgets : [];
    return {
      transactions: transactions.filter(validTransaction).length,
      settings: (Array.isArray(data.settings) ? data.settings : []).filter((item: any) => item && typeof item.key === 'string' && item.key.startsWith('ledger.') && typeof item.value === 'string').length,
      categories: categories.filter(
        (item: any) => item && typeof item.id === 'string' && typeof item.name === 'string'
      ).length,
      templates: templates.filter(validTemplate).length,
      budgets: budgets.filter(
        (item: any) =>
          item &&
          typeof item.yearMonth === 'string' &&
          parseImportedCents(item.amount, item.amountCents) !== null
      ).length,
      skipped:
        transactions.filter((item: any) => !validTransaction(item)).length +
        templates.filter((item: any) => !validTemplate(item)).length,
    };
  } catch {
    return { transactions: 0, categories: 0, templates: 0, budgets: 0, settings: 0, skipped: 0 };
  }
}

export function importFromJSON(jsonString: string): boolean {
  try {
    const data = JSON.parse(jsonString);
    const state = JSON.parse(JSON.stringify(readState())) as WebState;
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const transactions = Array.isArray(data.transactions) ? data.transactions : [];
    const templates = Array.isArray(data.templates) ? data.templates : [];
    const budgets = Array.isArray(data.budgets) ? data.budgets : [];

    for (const item of categories) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const category: Category = {
        id: item.id,
        name: item.name,
        icon: item.icon || 'ellipsis-horizontal-outline',
        iconFamily: item.iconFamily === 'MaterialCommunityIcons' ? 'MaterialCommunityIcons' : 'Ionicons',
        type: item.type === 'income' ? 'income' : 'expense',
        color: item.color || '#78909C',
        sortOrder: Number(item.sortOrder || 100),
        isCustom: Boolean(item.isCustom),
      };
      state.categories = state.categories.filter((existing) => existing.id !== category.id);
      state.categories.push(category);
    }

    for (const item of transactions) {
      if (!validTransaction(item)) continue;
      const amountCents = parseImportedCents(item.amount, item.amountCents)!;
      const transaction: StoredTransaction = {
        id: item.id,
        bookId: typeof item.bookId === 'string' ? item.bookId : getActiveBookId(),
        tags: cleanTags(item.tags),
        amountCents,
        type: item.type,
        categoryId: item.categoryId,
        categoryName: item.categoryName || '其它',
        categoryIcon: item.categoryIcon || 'ellipsis-horizontal-outline',
        categoryColor: item.categoryColor || '#78909C',
        remark: item.remark || '',
        date: item.date,
        createdAt: Number(item.createdAt || Date.now()),
        updatedAt: Number(item.updatedAt || Date.now()),
      };
      state.transactions = state.transactions.filter((existing) => existing.id !== transaction.id);
      state.transactions.push(transaction);
    }

    for (const item of templates) {
      if (!validTemplate(item)) continue;
      const amountCents = parseImportedCents(item.amount, item.amountCents)!;
      const template: StoredTemplate = {
        id: item.id,
        bookId: typeof item.bookId === 'string' ? item.bookId : getActiveBookId(),
        tags: cleanTags(item.tags),
        name: item.name,
        amountCents,
        type: item.type,
        categoryId: item.categoryId,
        categoryName: item.categoryName || '其它',
        categoryIcon: item.categoryIcon || 'ellipsis-horizontal-outline',
        categoryColor: item.categoryColor || '#78909C',
        remark: item.remark || '',
        createdAt: Number(item.createdAt || Date.now()),
        updatedAt: Number(item.updatedAt || Date.now()),
      };
      state.templates = state.templates.filter((existing) => existing.id !== template.id);
      state.templates.push(template);
    }

    for (const item of budgets) {
      if (!item || typeof item.yearMonth !== 'string') continue;
      const amountCents = parseImportedCents(item.amount, item.amountCents);
      if (amountCents !== null && amountCents > 0) state.budgets[item.yearMonth] = amountCents;
    }

    for (const item of Array.isArray(data.settings) ? data.settings : []) {
      if (!item || typeof item.key !== 'string' || !item.key.startsWith('ledger.') || typeof item.value !== 'string') continue;
      state.settings[item.key] = { key: item.key, value: mergeLedgerSetting(item.key, state.settings[item.key]?.value || '', item.value), updatedAt: Date.now() };
    }
    const deleted = new Set(parseArray<string>(state.settings['ledger.deletedCategories']?.value || ''));
    state.categories = state.categories.filter(category => !deleted.has(category.id));
    saveState(state);
    return true;
  } catch (error) {
    console.error('Import failed:', error);
    return false;
  }
}

export function clearAllData(): void {
  const state = readState();
  const settings = { ...state.settings };
  for (const key of ['ledger.recurring', 'ledger.categoryBudgets']) delete settings[key];
  saveState({ ...state, transactions: [], templates: [], budgets: {}, settings });
}

export function getActiveBookId(): string { return getSetting('ledger.activeBook', 'default'); }
export function getCycleStartDay(): number { return parsePreferences(getSetting('ledger.preferences', '{}')).startDay; }
function scopedBudgetKey(yearMonth: string): string { const book = getActiveBookId(); return book === 'default' ? yearMonth : book + ':' + yearMonth; }
export function reorderCategories(ids: string[]): void {
  const categories = getCategories();
  if (ids.length !== new Set(ids).size || ids.some(id => !categories.some(category => category.id === id))) throw new Error('分类顺序无效');
  const state = readState();
  saveState({ ...state, categories: state.categories.map(category => ids.includes(category.id) ? { ...category, sortOrder: ids.indexOf(category.id) + 1 } : category) });
}

export function restoreTransactions(transactions: Transaction[]): void {
  const state = readState();
  const records = new Map(state.transactions.map(item => [item.id, item]));
  for (const transaction of transactions) records.set(transaction.id, toStoredTransaction({ ...transaction, tags: cleanTags(transaction.tags) }));
  saveState({ ...state, transactions: [...records.values()] });
}
