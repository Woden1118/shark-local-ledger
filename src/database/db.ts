import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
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

const DB_NAME = 'shark_bookkeeping.db';
const DATABASE_VERSION = 5;
let dbInstance: SQLite.SQLiteDatabase | null = null;
let databasePreparation: Promise<void> | null = null;

type TransactionRow = Omit<Transaction, 'amount' | 'tags'> & {
  amount?: number | null;
  amountCents?: number | null;
  tags?: string | null;
};

type CategoryRow = Category & { isCustom?: number | boolean };

type TemplateRow = Omit<TransactionTemplate, 'amount' | 'tags'> & {
  amount?: number | null;
  amountCents?: number | null;
  tags?: string | null;
};

export interface ImportPreview {
  transactions: number;
  categories: number;
  templates: number;
  budgets: number;
  settings: number;
  skipped: number;
}

/**
 * The web SQLite worker is initialized asynchronously. Warming it before the
 * app renders prevents the first synchronous database call from timing out.
 * Native platforms can continue opening the database synchronously.
 */
export async function prepareDatabase(): Promise<void> {
  if (Platform.OS !== 'web') { getDatabase(); return; }

  if (!databasePreparation) {
    databasePreparation = (async () => {
      const database = await SQLite.openDatabaseAsync(DB_NAME);
      await database.closeAsync();
    })();
  }

  await databasePreparation;
}

export function getDatabase(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    const candidate = SQLite.openDatabaseSync(DB_NAME);
    try { initDatabase(candidate); dbInstance = candidate; } catch (error) { try { candidate.closeSync(); } catch { /* Preserve the original initialization error. */ } throw error; }
  }
  return dbInstance;
}

function initDatabase(db: SQLite.SQLiteDatabase) {
  db.execSync(
    [
      'PRAGMA journal_mode = WAL;',
      'PRAGMA foreign_keys = ON;',
      'CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, iconFamily TEXT NOT NULL, type TEXT NOT NULL, color TEXT NOT NULL, sortOrder INTEGER DEFAULT 0, isCustom INTEGER DEFAULT 0);',
      'CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, amount REAL NOT NULL DEFAULT 0, amountCents INTEGER, type TEXT NOT NULL, categoryId TEXT NOT NULL, categoryName TEXT NOT NULL, categoryIcon TEXT NOT NULL, categoryColor TEXT NOT NULL, remark TEXT DEFAULT "", date TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER);',
      'CREATE TABLE IF NOT EXISTS budgets (yearMonth TEXT PRIMARY KEY, amount REAL NOT NULL DEFAULT 0, amountCents INTEGER);',
      'CREATE TABLE IF NOT EXISTS templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, amountCents INTEGER, type TEXT NOT NULL, categoryId TEXT NOT NULL, categoryName TEXT NOT NULL, categoryIcon TEXT NOT NULL, categoryColor TEXT NOT NULL, remark TEXT DEFAULT "", createdAt INTEGER NOT NULL, updatedAt INTEGER);',
      'CREATE TABLE IF NOT EXISTS csv_backups (month TEXT PRIMARY KEY, monthly TEXT NOT NULL, full TEXT NOT NULL);',
      'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt INTEGER NOT NULL);',
      'CREATE INDEX IF NOT EXISTS idx_trans_date ON transactions(date);',
      'CREATE INDEX IF NOT EXISTS idx_trans_type ON transactions(type);',
      'CREATE INDEX IF NOT EXISTS idx_templates_type ON templates(type);',
    ].join('\n')
  );

  ensureColumn(db, 'transactions', 'amountCents', 'INTEGER');
  ensureColumn(db, 'transactions', 'updatedAt', 'INTEGER');
  ensureColumn(db, 'budgets', 'amountCents', 'INTEGER');
  ensureColumn(db, 'templates', 'amountCents', 'INTEGER');
  ensureColumn(db, 'templates', 'updatedAt', 'INTEGER');
  for (const table of ['transactions', 'templates'] as const) {
    ensureColumn(db, table, 'bookId', "TEXT DEFAULT 'default'");
    ensureColumn(db, table, 'tags', "TEXT DEFAULT '[]'");
  }

  db.runSync(
    'UPDATE transactions SET amountCents = ROUND(amount * 100) WHERE amountCents IS NULL;'
  );
  db.runSync('UPDATE budgets SET amountCents = ROUND(amount * 100) WHERE amountCents IS NULL;');
  db.runSync('UPDATE templates SET amountCents = ROUND(amount * 100) WHERE amountCents IS NULL;');

  const categoryCount = db.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM categories;'
  );
  const version = db.getFirstSync<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = version?.user_version ?? 0;
  if ((!categoryCount || categoryCount.count === 0) && currentVersion === 0) {
    seedDefaultCategories(db);
  } else if (currentVersion > 0 && currentVersion < 5) {
    const existingCategories = db
      .getAllSync<CategoryRow>('SELECT * FROM categories ORDER BY sortOrder ASC, name ASC;')
      .map(mapCategory);
    const migrated = promoteMedicalOverBeauty(existingCategories);
    if (migrated.changed) {
      db.withTransactionSync(() => {
        for (const id of ['exp_beauty', 'exp_medical']) {
          const updated = migrated.categories.find((item) => item.id === id);
          if (updated) {
            db.runSync('UPDATE categories SET sortOrder = ? WHERE id = ? AND type = ?;', [
              updated.sortOrder,
              updated.id,
              'expense',
            ]);
          }
        }
      });
    }
  }

  if (currentVersion < DATABASE_VERSION) {
    db.execSync('PRAGMA user_version = ' + DATABASE_VERSION + ';');
  }
}

function ensureColumn(
  db: SQLite.SQLiteDatabase,
  table: 'transactions' | 'budgets' | 'templates',
  column: string,
  definition: string
) {
  const columns = db.getAllSync<{ name: string }>('PRAGMA table_info(' + table + ');');
  if (!columns.some((item) => item.name === column)) {
    db.execSync('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition + ';');
  }
}

function seedDefaultCategories(db: SQLite.SQLiteDatabase) {
  for (const cat of [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES]) {
    db.runSync(
      'INSERT OR IGNORE INTO categories (id, name, icon, iconFamily, type, color, sortOrder, isCustom) VALUES (?, ?, ?, ?, ?, ?, ?, 0);',
      [cat.id, cat.name, cat.icon, cat.iconFamily, cat.type, cat.color, cat.sortOrder]
    );
  }
}

function amountCentsFromRow(row: { amount?: number | null; amountCents?: number | null }) {
  if (typeof row.amountCents === 'number' && Number.isFinite(row.amountCents)) {
    return Math.round(row.amountCents);
  }
  return toCents(Number(row.amount || 0));
}

function mapTransaction(row: TransactionRow): Transaction {
  return {
    id: String(row.id),
    amount: fromCents(amountCentsFromRow(row)),
    type: row.type,
    categoryId: String(row.categoryId),
    categoryName: String(row.categoryName),
    categoryIcon: String(row.categoryIcon),
    categoryColor: String(row.categoryColor),
    remark: String(row.remark || ''),
    bookId: row.bookId || 'default',
    tags: cleanTags((() => { try { return JSON.parse(row.tags || '[]'); } catch { return []; } })()),
    date: String(row.date),
    createdAt: Number(row.createdAt || Date.now()),
    updatedAt: row.updatedAt == null ? undefined : Number(row.updatedAt),
  };
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: String(row.id),
    name: String(row.name),
    icon: String(row.icon),
    iconFamily: row.iconFamily,
    type: row.type,
    color: String(row.color),
    sortOrder: Number(row.sortOrder || 0),
    isCustom: Boolean(row.isCustom),
  };
}

function mapTemplate(row: TemplateRow): TransactionTemplate {
  return {
    id: String(row.id),
    name: String(row.name),
    amount: fromCents(amountCentsFromRow(row)),
    type: row.type,
    categoryId: String(row.categoryId),
    categoryName: String(row.categoryName),
    categoryIcon: String(row.categoryIcon),
    categoryColor: String(row.categoryColor),
    remark: String(row.remark || ''),
    bookId: row.bookId || 'default',
    tags: cleanTags((() => { try { return JSON.parse(row.tags || '[]'); } catch { return []; } })()),
    createdAt: Number(row.createdAt || Date.now()),
    updatedAt: row.updatedAt == null ? undefined : Number(row.updatedAt),
  };
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function formatDayDisplay(dateStr: string): { displayDate: string; dayOfWeek: string } {
  const parts = dateStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  const date = new Date(year, month - 1, day);
  return {
    displayDate: month.toString().padStart(2, '0') + '月' + day.toString().padStart(2, '0') + '日',
    dayOfWeek: WEEKDAYS[date.getDay()] || '',
  };
}

export function getCategories(type?: TransactionType): Category[] {
  const db = getDatabase();
  const rows = type
    ? db.getAllSync<CategoryRow>('SELECT * FROM categories WHERE type = ? ORDER BY sortOrder ASC, name ASC;', [type])
    : db.getAllSync<CategoryRow>('SELECT * FROM categories ORDER BY sortOrder ASC, name ASC;');
  return rows.map(mapCategory);
}

export function addCategory(
  data: Omit<Category, 'id' | 'isCustom'> & { isCustom?: boolean }
): Category {
  const db = getDatabase();
  const name = validateCategoryName(getCategories(), data.name, data.type);
  const id = 'custom_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  db.runSync(
    'INSERT INTO categories (id, name, icon, iconFamily, type, color, sortOrder, isCustom) VALUES (?, ?, ?, ?, ?, ?, ?, 1);',
    [id, name, data.icon, data.iconFamily, data.type, data.color, data.sortOrder || 100]
  );
  return { ...data, name, id, isCustom: true };
}

export function updateCategory(data: Pick<Category, 'id' | 'name' | 'icon' | 'color'>): Category {
  const db = getDatabase();
  const categories = getCategories();
  const existing = categories.find(category => category.id === data.id);
  if (!existing) throw new Error('分类已被删除');
  const category = { ...existing, name: validateCategoryName(categories, data.name, existing.type, data.id), icon: data.icon, color: data.color };
  db.withTransactionSync(() => {
    db.runSync('UPDATE categories SET name = ?, icon = ?, color = ? WHERE id = ?;', [category.name, category.icon, category.color, category.id]);
    db.runSync('UPDATE transactions SET categoryName = ?, categoryIcon = ?, categoryColor = ? WHERE categoryId = ?;', [category.name, category.icon, category.color, category.id]);
    db.runSync('UPDATE templates SET categoryName = ?, categoryIcon = ?, categoryColor = ? WHERE categoryId = ?;', [category.name, category.icon, category.color, category.id]);
  });
  return category;
}

export function deleteCategory(id: string): void {
  getDatabase().withTransactionSync(() => {
    getDatabase().runSync('DELETE FROM categories WHERE id = ?;', [id]);
    setSetting('ledger.deletedCategories', JSON.stringify([...new Set([...parseArray<string>(getSetting('ledger.deletedCategories')), id])]));
  });
}

export function saveCategoryOrder(type: TransactionType, orderedIds: string[]): void {
  const db = getDatabase();
  db.withTransactionSync(() => {
    const reordered = applyCategoryOrder(getCategories(type), type, orderedIds);
    for (const category of reordered) {
      db.runSync('UPDATE categories SET sortOrder = ? WHERE id = ? AND type = ?;', [
        category.sortOrder, category.id, type,
      ]);
    }
  });
}

export function addTransaction(data: Omit<Transaction, 'id' | 'createdAt'>): Transaction {
  const db = getDatabase();
  const id = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const now = Date.now();
  const cents = toCents(data.amount);
  db.runSync(
    'INSERT INTO transactions (id, amount, amountCents, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt, updatedAt, bookId, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    [
      id,
      fromCents(cents),
      cents,
      data.type,
      data.categoryId,
      data.categoryName,
      data.categoryIcon,
      data.categoryColor,
      data.remark || '',
      data.date,
      now,
      now,
      data.bookId || getActiveBookId(),
      JSON.stringify(cleanTags(data.tags)),
    ]
  );
  return { ...data, bookId: data.bookId || getActiveBookId(), tags: cleanTags(data.tags), amount: fromCents(cents), id, createdAt: now, updatedAt: now };
}

export function updateTransaction(tx: Transaction): void {
  const db = getDatabase();
  const cents = toCents(tx.amount);
  const result = db.runSync(
    'UPDATE transactions SET amount = ?, amountCents = ?, type = ?, categoryId = ?, categoryName = ?, categoryIcon = ?, categoryColor = ?, remark = ?, date = ?, updatedAt = ?, bookId = ?, tags = ? WHERE id = ?;',
    [
      fromCents(cents),
      cents,
      tx.type,
      tx.categoryId,
      tx.categoryName,
      tx.categoryIcon,
      tx.categoryColor,
      tx.remark || '',
      tx.date,
      Date.now(),
      tx.bookId || getActiveBookId(),
      JSON.stringify(cleanTags(tx.tags)),
      tx.id,
    ]
  );
  if (result.changes === 0) throw new Error('这笔账单已被删除，请返回明细后重新记账。');
}

export function getAllTransactions(allBooks = false): Transaction[] {
  return getDatabase().getAllSync<TransactionRow>('SELECT * FROM transactions' + (allBooks ? '' : " WHERE COALESCE(bookId, 'default') = ?") + ' ORDER BY date DESC, createdAt DESC;', allBooks ? [] : [getActiveBookId()]).map(mapTransaction);
}

export function getTransaction(id: string): Transaction | null {
  const row = getDatabase().getFirstSync<TransactionRow>('SELECT * FROM transactions WHERE id = ?;', [id]);
  return row ? mapTransaction(row) : null;
}

export function deleteTransaction(id: string): void {
  getDatabase().runSync('DELETE FROM transactions WHERE id = ?;', [id]);
}

export function restoreTransaction(tx: Transaction): void {
  const cents = toCents(tx.amount);
  getDatabase().runSync(
    'INSERT OR REPLACE INTO transactions (id, amount, amountCents, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt, updatedAt, bookId, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    [
      tx.id,
      fromCents(cents),
      cents,
      tx.type,
      tx.categoryId,
      tx.categoryName,
      tx.categoryIcon,
      tx.categoryColor,
      tx.remark || '',
      tx.date,
      tx.createdAt,
      tx.updatedAt || Date.now(),
      tx.bookId || getActiveBookId(),
      JSON.stringify(cleanTags(tx.tags)),
    ]
  );
}

function sumCents(type: TransactionType, dateClause: string, params: any[]): number {
  const row = getDatabase().getFirstSync<{ total: number | null }>(
    'SELECT SUM(CASE WHEN amountCents IS NOT NULL THEN amountCents ELSE ROUND(amount * 100) END) AS total FROM transactions WHERE COALESCE(bookId, \'default\') = ? AND type = ? AND ' + dateClause + ';',
    [getActiveBookId(), type, ...params]
  );
  return Number(row?.total || 0);
}

export function getMonthlySummary(year: number, month: number): MonthlySummary {
  const range = billingRange(year, month, getCycleStartDay());
  const expense = sumCents('expense', 'date >= ? AND date <= ?', [range.start, range.end]);
  const income = sumCents('income', 'date >= ? AND date <= ?', [range.start, range.end]);
  return {
    year,
    month,
    totalExpense: fromCents(expense),
    totalIncome: fromCents(income),
    balance: fromCents(income - expense),
  };
}

export function getGroupedTransactions(year: number, month: number): DayGroup[] {
  const range = billingRange(year, month, getCycleStartDay());
  const rows = getDatabase().getAllSync<TransactionRow>(
    "SELECT * FROM transactions WHERE COALESCE(bookId, 'default') = ? AND date >= ? AND date <= ? ORDER BY date DESC, createdAt DESC;",
    [getActiveBookId(), range.start, range.end]
  );
  const groups = new Map<string, DayGroup>();
  for (const row of rows) {
    const tx = mapTransaction(row);
    if (!groups.has(tx.date)) {
      const labels = formatDayDisplay(tx.date);
      groups.set(tx.date, {
        date: tx.date,
        displayDate: labels.displayDate,
        dayOfWeek: labels.dayOfWeek,
        totalExpense: 0,
        totalIncome: 0,
        transactions: [],
      });
    }
    const group = groups.get(tx.date)!;
    group.transactions.push(tx);
    if (tx.type === 'expense') {
      group.totalExpense = fromCents(toCents(group.totalExpense) + toCents(tx.amount));
    } else {
      group.totalIncome = fromCents(toCents(group.totalIncome) + toCents(tx.amount));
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
  const rows = getDatabase().getAllSync<{
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    amountCents: number | null;
    amount: number | null;
    count: number;
  }>(
    'SELECT categoryId, categoryName, categoryIcon, categoryColor, SUM(CASE WHEN amountCents IS NOT NULL THEN amountCents ELSE ROUND(amount * 100) END) AS amountCents, COUNT(*) AS count FROM transactions WHERE COALESCE(bookId, \'default\') = ? AND type = ? AND date >= ? AND date <= ? GROUP BY categoryId, categoryName, categoryIcon, categoryColor ORDER BY amountCents DESC;',
    [getActiveBookId(), type, range.start, range.end]
  );
  const total = rows.reduce((sum, row) => sum + Number(row.amountCents || 0), 0);
  return rows.map((row) => ({
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    categoryIcon: row.categoryIcon,
    categoryColor: row.categoryColor,
    type,
    amount: fromCents(Number(row.amountCents || 0)),
    percentage: total > 0 ? Math.round((Number(row.amountCents || 0) / total) * 1000) / 10 : 0,
    count: Number(row.count || 0),
  }));
}

export function getTrendData(
  type: TransactionType,
  period: 'week' | 'month' | 'year',
  dateRef: string
): { points: TrendPoint[]; total: number; avg: number } {
  const range = getDateRangeForPeriod(period, dateRef);
  const rows = getDatabase().getAllSync<{ date: string; amountCents: number | null }>(
    'SELECT date, SUM(CASE WHEN amountCents IS NOT NULL THEN amountCents ELSE ROUND(amount * 100) END) AS amountCents FROM transactions WHERE COALESCE(bookId, \'default\') = ? AND type = ? AND date >= ? AND date <= ? GROUP BY date ORDER BY date ASC;',
    [getActiveBookId(), type, range.start, range.end]
  );
  const byDate = new Map(rows.map((row) => [row.date, Number(row.amountCents || 0)]));
  const points: TrendPoint[] = [];
  let totalCents = 0;
  let count = 0;
  const [sy, sm, sd] = range.start.split('-').map(Number);
  const [ey, em, ed] = range.end.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd, 12);
  const end = new Date(ey, em - 1, ed, 12);
  const today = new Date();
  const todayStr = today.getFullYear() + '-' + (today.getMonth() + 1).toString().padStart(2, '0') + '-' + today.getDate().toString().padStart(2, '0');
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    const date = cursor.getFullYear() + '-' + (cursor.getMonth() + 1).toString().padStart(2, '0') + '-' + cursor.getDate().toString().padStart(2, '0');
    const cents = byDate.get(date) || 0;
    totalCents += cents;
    count += 1;
    points.push({ date, dateLabel: date === todayStr ? '今天' : date.slice(5), amount: fromCents(cents) });
  }
  return {
    points,
    total: fromCents(totalCents),
    avg: count > 0 ? fromCents(Math.round(totalCents / count)) : 0,
  };
}

export function getDateRangeForPeriod(
  period: 'week' | 'month' | 'year',
  dateRef: string
): { start: string; end: string } {
  const [y, m, d] = dateRef.split('-').map((value) => parseInt(value, 10));
  const base = new Date(y, m - 1, d);
  const pad = (value: number) => value.toString().padStart(2, '0');
  if (period === 'week') {
    const day = base.getDay();
    const monday = new Date(base);
    monday.setDate(base.getDate() + (day === 0 ? -6 : 1 - day));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return {
      start: monday.getFullYear() + '-' + pad(monday.getMonth() + 1) + '-' + pad(monday.getDate()),
      end: sunday.getFullYear() + '-' + pad(sunday.getMonth() + 1) + '-' + pad(sunday.getDate()),
    };
  }
  if (period === 'month') return billingRange(y, m, getCycleStartDay());

  return { start: y + '-01-01', end: y + '-12-31' };
}

export function getBudget(yearMonth: string): number {
  yearMonth = scopedBudgetKey(yearMonth);
  const row = getDatabase().getFirstSync<{ amount?: number | null; amountCents?: number | null }>(
    'SELECT amount, amountCents FROM budgets WHERE yearMonth = ?;',
    [yearMonth]
  );
  return row ? fromCents(amountCentsFromRow(row)) : 0;
}

export function setBudget(yearMonth: string, amount: number): void {
  yearMonth = scopedBudgetKey(yearMonth);
  const cents = Math.max(0, toCents(amount));
  const db = getDatabase();
  if (cents === 0) {
    db.runSync('DELETE FROM budgets WHERE yearMonth = ?;', [yearMonth]);
    return;
  }
  db.runSync(
    'INSERT OR REPLACE INTO budgets (yearMonth, amount, amountCents) VALUES (?, ?, ?);',
    [yearMonth, fromCents(cents), cents]
  );
}

export function getTemplates(type?: TransactionType, allBooks = false): TransactionTemplate[] {
  const clauses = [!allBooks ? "COALESCE(bookId, 'default') = ?" : '', type ? 'type = ?' : ''].filter(Boolean);
  return getDatabase().getAllSync<TemplateRow>('SELECT * FROM templates' + (clauses.length ? ' WHERE ' + clauses.join(' AND ') : '') + ' ORDER BY updatedAt DESC, createdAt DESC;', [...(allBooks ? [] : [getActiveBookId()]), ...(type ? [type] : [])]).map(mapTemplate);
}

export function addTemplate(
  data: Omit<TransactionTemplate, 'id' | 'createdAt'>
): TransactionTemplate {
  const db = getDatabase();
  const id = 'template_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  const now = Date.now();
  const cents = toCents(data.amount);
  db.runSync(
    'INSERT INTO templates (id, name, amount, amountCents, type, categoryId, categoryName, categoryIcon, categoryColor, remark, createdAt, updatedAt, bookId, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
    [id, data.name.trim(), fromCents(cents), cents, data.type, data.categoryId, data.categoryName, data.categoryIcon, data.categoryColor, data.remark || '', now, now, data.bookId || getActiveBookId(), JSON.stringify(cleanTags(data.tags))]
  );
  return { ...data, id, amount: fromCents(cents), createdAt: now, updatedAt: now };
}

export function deleteTemplate(id: string): void {
  getDatabase().runSync('DELETE FROM templates WHERE id = ?;', [id]);
}

export function getSetting(key: string, fallback = ''): string {
  return getDatabase().getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?;', [key])?.value ?? fallback;
}

export function setSetting(key: string, value: string): void {
  getDatabase().runSync(
    'INSERT OR REPLACE INTO settings (key, value, updatedAt) VALUES (?, ?, ?);',
    [key, value, Date.now()]
  );
}

export function getAppSettings(): AppSetting[] {
  return getDatabase().getAllSync<AppSetting>('SELECT key, value, updatedAt FROM settings ORDER BY key ASC;');
}

export function exportToJSON(): string {
  const db = getDatabase();
  const transactions = db.getAllSync<TransactionRow>('SELECT * FROM transactions ORDER BY date DESC, createdAt DESC;').map(mapTransaction);
  const categories = getCategories();
  const templates = getTemplates(undefined, true);
  const settings = getAppSettings().filter(item => item.key.startsWith('ledger.'));
  const budgets = db.getAllSync<{ yearMonth: string; amount?: number; amountCents?: number }>('SELECT * FROM budgets ORDER BY yearMonth ASC;').map((row) => ({
    yearMonth: row.yearMonth,
    amount: fromCents(amountCentsFromRow(row)),
  }));
  return JSON.stringify(
    { version: '4.0', exportDate: new Date().toISOString(), transactions, categories, templates, budgets, settings },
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
      categories: categories.filter((item: any) => item && typeof item.id === 'string' && typeof item.name === 'string').length,
      templates: templates.filter(validTemplate).length,
      budgets: budgets.filter((item: any) => item && typeof item.yearMonth === 'string' && parseImportedCents(item.amount, item.amountCents) !== null).length,
      skipped: transactions.filter((item: any) => !validTransaction(item)).length + templates.filter((item: any) => !validTemplate(item)).length,
    };
  } catch {
    return { transactions: 0, categories: 0, templates: 0, budgets: 0, settings: 0, skipped: 0 };
  }
}

export function importFromJSON(jsonString: string): boolean {
  try {
    const data = JSON.parse(jsonString);
    const db = getDatabase();
    const transactions = Array.isArray(data.transactions) ? data.transactions : [];
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const templates = Array.isArray(data.templates) ? data.templates : [];
    const budgets = Array.isArray(data.budgets) ? data.budgets : [];
    db.withTransactionSync(() => {
      for (const item of categories) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        db.runSync(
          'INSERT OR REPLACE INTO categories (id, name, icon, iconFamily, type, color, sortOrder, isCustom) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
          [item.id, item.name, item.icon || 'ellipsis-horizontal-outline', item.iconFamily || 'Ionicons', item.type === 'income' ? 'income' : 'expense', item.color || '#78909C', Number(item.sortOrder || 100), item.isCustom ? 1 : 0]
        );
      }
      for (const item of transactions) {
        if (!validTransaction(item)) continue;
        const cents = parseImportedCents(item.amount, item.amountCents)!;
        db.runSync(
          'INSERT OR REPLACE INTO transactions (id, amount, amountCents, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt, updatedAt, bookId, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
          [item.id, fromCents(cents), cents, item.type, item.categoryId, item.categoryName || '其它', item.categoryIcon || 'ellipsis-horizontal-outline', item.categoryColor || '#78909C', item.remark || '', item.date, Number(item.createdAt || Date.now()), Number(item.updatedAt || Date.now()), typeof item.bookId === 'string' ? item.bookId : getActiveBookId(), JSON.stringify(cleanTags(item.tags))]
        );
      }
      for (const item of templates) {
        if (!validTemplate(item)) continue;
        const cents = parseImportedCents(item.amount, item.amountCents)!;
        db.runSync(
          'INSERT OR REPLACE INTO templates (id, name, amount, amountCents, type, categoryId, categoryName, categoryIcon, categoryColor, remark, createdAt, updatedAt, bookId, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
          [item.id, item.name, fromCents(cents), cents, item.type, item.categoryId, item.categoryName || '其它', item.categoryIcon || 'ellipsis-horizontal-outline', item.categoryColor || '#78909C', item.remark || '', Number(item.createdAt || Date.now()), Number(item.updatedAt || Date.now()), typeof item.bookId === 'string' ? item.bookId : getActiveBookId(), JSON.stringify(cleanTags(item.tags))]
        );
      }
      for (const item of budgets) {
        if (!item || typeof item.yearMonth !== 'string') continue;
        const cents = parseImportedCents(item.amount, item.amountCents);
        if (cents === null || cents <= 0) continue;
        db.runSync('INSERT OR REPLACE INTO budgets (yearMonth, amount, amountCents) VALUES (?, ?, ?);', [item.yearMonth, fromCents(cents), cents]);
      }
      for (const item of Array.isArray(data.settings) ? data.settings : []) {
        if (!item || typeof item.key !== 'string' || !item.key.startsWith('ledger.') || typeof item.value !== 'string') continue;
        setSetting(item.key, mergeLedgerSetting(item.key, getSetting(item.key), item.value));
      }
      for (const id of parseArray<string>(getSetting('ledger.deletedCategories'))) db.runSync('DELETE FROM categories WHERE id = ?;', [id]);
    });
    return true;
  } catch (error) {
    console.error('Import failed:', error);
    return false;
  }
}

export function clearAllData(): void {
  getDatabase().execSync("DELETE FROM transactions; DELETE FROM budgets; DELETE FROM templates; DELETE FROM settings WHERE key IN ('ledger.recurring', 'ledger.categoryBudgets');");
}

export function getActiveBookId(): string { return getSetting('ledger.activeBook', 'default'); }
export function getCycleStartDay(): number { return parsePreferences(getSetting('ledger.preferences', '{}')).startDay; }
function scopedBudgetKey(yearMonth: string): string { const book = getActiveBookId(); return book === 'default' ? yearMonth : book + ':' + yearMonth; }
export function reorderCategories(ids: string[]): void {
  const categories = getCategories();
  if (ids.length !== new Set(ids).size || ids.some(id => !categories.some(category => category.id === id))) throw new Error('分类顺序无效');
  getDatabase().withTransactionSync(() => { ids.forEach((id, index) => getDatabase().runSync('UPDATE categories SET sortOrder = ? WHERE id = ?;', [index + 1, id])); });
}

export function restoreTransactions(transactions: Transaction[]): void { getDatabase().withTransactionSync(() => transactions.forEach(restoreTransaction)); }
