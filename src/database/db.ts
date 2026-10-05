import * as SQLite from 'expo-sqlite';
import {
  Category,
  Transaction,
  MonthlySummary,
  DayGroup,
  CategoryStat,
  TrendPoint,
  TransactionType,
} from '../types';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from '../constants/categories';

const DB_NAME = 'shark_bookkeeping.db';
let dbInstance: SQLite.SQLiteDatabase | null = null;

export function getDatabase(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync(DB_NAME);
    initDatabase(dbInstance);
  }
  return dbInstance;
}

function initDatabase(db: SQLite.SQLiteDatabase) {
  // Create tables
  db.execSync(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL,
      iconFamily TEXT NOT NULL,
      type TEXT NOT NULL,
      color TEXT NOT NULL,
      sortOrder INTEGER DEFAULT 0,
      isCustom INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      amount REAL NOT NULL,
      type TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      categoryName TEXT NOT NULL,
      categoryIcon TEXT NOT NULL,
      categoryColor TEXT NOT NULL,
      remark TEXT DEFAULT '',
      date TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budgets (
      yearMonth TEXT PRIMARY KEY,
      amount REAL NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_trans_date ON transactions(date);
    CREATE INDEX IF NOT EXISTS idx_trans_type ON transactions(type);
  `);

  // Check if categories need seeding
  const countRow = db.getFirstSync<{ count: number }>(
    'SELECT count(*) as count FROM categories;'
  );
  if (!countRow || countRow.count === 0) {
    const allDefaults = [
      ...DEFAULT_EXPENSE_CATEGORIES,
      ...DEFAULT_INCOME_CATEGORIES,
    ];
    for (const cat of allDefaults) {
      db.runSync(
        `INSERT INTO categories (id, name, icon, iconFamily, type, color, sortOrder, isCustom)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0);`,
        [
          cat.id,
          cat.name,
          cat.icon,
          cat.iconFamily,
          cat.type,
          cat.color,
          cat.sortOrder,
        ]
      );
    }

    // Seed a few realistic initial records so user sees immediate results just like the screenshots
    const today = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const yyyy = today.getFullYear();
    const mm = pad(today.getMonth() + 1);
    const dd = pad(today.getDate());
    const todayStr = `${yyyy}-${mm}-${dd}`;

    // yesterday
    const yestDate = new Date(today);
    yestDate.setDate(yestDate.getDate() - 1);
    const yestStr = `${yestDate.getFullYear()}-${pad(yestDate.getMonth() + 1)}-${pad(yestDate.getDate())}`;

    // day before yesterday
    const dbyDate = new Date(today);
    dbyDate.setDate(dbyDate.getDate() - 2);
    const dbyStr = `${dbyDate.getFullYear()}-${pad(dbyDate.getMonth() + 1)}-${pad(dbyDate.getDate())}`;

    const seedTransactions: Omit<Transaction, 'id' | 'createdAt'>[] = [
      {
        amount: 29.34,
        type: 'expense',
        categoryId: 'exp_food',
        categoryName: '餐饮',
        categoryIcon: 'restaurant-outline',
        categoryColor: '#FF7043',
        remark: '面包',
        date: todayStr,
      },
      {
        amount: 26.99,
        type: 'expense',
        categoryId: 'exp_food',
        categoryName: '餐饮',
        categoryIcon: 'restaurant-outline',
        categoryColor: '#FF7043',
        remark: '鸭腿饭',
        date: todayStr,
      },
      {
        amount: 12.5,
        type: 'expense',
        categoryId: 'exp_food',
        categoryName: '餐饮',
        categoryIcon: 'restaurant-outline',
        categoryColor: '#FF7043',
        remark: '炒菜',
        date: todayStr,
      },
      {
        amount: 5.0,
        type: 'expense',
        categoryId: 'exp_transport',
        categoryName: '交通',
        categoryIcon: 'subway-outline',
        categoryColor: '#42A5F5',
        remark: '地铁',
        date: yestStr,
      },
      {
        amount: 3.0,
        type: 'expense',
        categoryId: 'exp_transport',
        categoryName: '交通',
        categoryIcon: 'subway-outline',
        categoryColor: '#42A5F5',
        remark: '公交',
        date: yestStr,
      },
      {
        amount: 377.0,
        type: 'expense',
        categoryId: 'exp_transport',
        categoryName: '交通',
        categoryIcon: 'subway-outline',
        categoryColor: '#42A5F5',
        remark: '火车票',
        date: dbyStr,
      },
    ];

    for (const tx of seedTransactions) {
      const id = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 5);
      db.runSync(
        `INSERT INTO transactions (id, amount, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          tx.amount,
          tx.type,
          tx.categoryId,
          tx.categoryName,
          tx.categoryIcon,
          tx.categoryColor,
          tx.remark,
          tx.date,
          Date.now(),
        ]
      );
    }
  }
}

// Day of week in Chinese
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function formatDayDisplay(dateStr: string): { displayDate: string; dayOfWeek: string } {
  // dateStr: YYYY-MM-DD
  const parts = dateStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  const d = new Date(year, month - 1, day);
  const dayOfWeek = WEEKDAYS[d.getDay()] || '';
  const displayDate = `${month.toString().padStart(2, '0')}月${day.toString().padStart(2, '0')}日`;

  return { displayDate, dayOfWeek };
}

export function getCategories(type?: TransactionType): Category[] {
  const db = getDatabase();
  let query = 'SELECT * FROM categories ORDER BY sortOrder ASC';
  if (type) {
    query = `SELECT * FROM categories WHERE type = '${type}' ORDER BY sortOrder ASC`;
  }
  return db.getAllSync<Category>(query);
}

export function addTransaction(data: Omit<Transaction, 'id' | 'createdAt'>): Transaction {
  const db = getDatabase();
  const id = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 6);
  const createdAt = Date.now();

  db.runSync(
    `INSERT INTO transactions (id, amount, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      id,
      data.amount,
      data.type,
      data.categoryId,
      data.categoryName,
      data.categoryIcon,
      data.categoryColor,
      data.remark || '',
      data.date,
      createdAt,
    ]
  );

  return {
    ...data,
    id,
    createdAt,
  };
}

export function updateTransaction(tx: Transaction): void {
  const db = getDatabase();
  db.runSync(
    `UPDATE transactions
     SET amount = ?, type = ?, categoryId = ?, categoryName = ?, categoryIcon = ?, categoryColor = ?, remark = ?, date = ?
     WHERE id = ?;`,
    [
      tx.amount,
      tx.type,
      tx.categoryId,
      tx.categoryName,
      tx.categoryIcon,
      tx.categoryColor,
      tx.remark || '',
      tx.date,
      tx.id,
    ]
  );
}

export function deleteTransaction(id: string): void {
  const db = getDatabase();
  db.runSync('DELETE FROM transactions WHERE id = ?;', [id]);
}

export function getMonthlySummary(year: number, month: number): MonthlySummary {
  const db = getDatabase();
  const monthPrefix = `${year}-${month.toString().padStart(2, '0')}%`;

  const expenseRow = db.getFirstSync<{ total: number | null }>(
    `SELECT SUM(amount) as total FROM transactions WHERE type = 'expense' AND date LIKE ?;`,
    [monthPrefix]
  );

  const incomeRow = db.getFirstSync<{ total: number | null }>(
    `SELECT SUM(amount) as total FROM transactions WHERE type = 'income' AND date LIKE ?;`,
    [monthPrefix]
  );

  const totalExpense = expenseRow?.total || 0;
  const totalIncome = incomeRow?.total || 0;

  return {
    year,
    month,
    totalExpense: Math.round(totalExpense * 100) / 100,
    totalIncome: Math.round(totalIncome * 100) / 100,
    balance: Math.round((totalIncome - totalExpense) * 100) / 100,
  };
}

export function getGroupedTransactions(year: number, month: number): DayGroup[] {
  const db = getDatabase();
  const monthPrefix = `${year}-${month.toString().padStart(2, '0')}%`;

  const list = db.getAllSync<Transaction>(
    `SELECT * FROM transactions WHERE date LIKE ? ORDER BY date DESC, createdAt DESC;`,
    [monthPrefix]
  );

  const groupMap = new Map<string, DayGroup>();

  for (const item of list) {
    if (!groupMap.has(item.date)) {
      const { displayDate, dayOfWeek } = formatDayDisplay(item.date);
      groupMap.set(item.date, {
        date: item.date,
        displayDate,
        dayOfWeek,
        totalExpense: 0,
        totalIncome: 0,
        transactions: [],
      });
    }

    const group = groupMap.get(item.date)!;
    group.transactions.push(item);
    if (item.type === 'expense') {
      group.totalExpense = Math.round((group.totalExpense + item.amount) * 100) / 100;
    } else {
      group.totalIncome = Math.round((group.totalIncome + item.amount) * 100) / 100;
    }
  }

  return Array.from(groupMap.values());
}

export function getCategoryStats(
  type: TransactionType,
  period: 'week' | 'month' | 'year',
  dateRef: string // YYYY-MM-DD
): CategoryStat[] {
  const db = getDatabase();
  const dateRange = getDateRangeForPeriod(period, dateRef);

  const rows = db.getAllSync<{
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    amount: number;
    count: number;
  }>(
    `SELECT categoryId, categoryName, categoryIcon, categoryColor, SUM(amount) as amount, COUNT(*) as count
     FROM transactions
     WHERE type = ? AND date >= ? AND date <= ?
     GROUP BY categoryId
     ORDER BY amount DESC;`,
    [type, dateRange.start, dateRange.end]
  );

  const total = rows.reduce((acc, cur) => acc + cur.amount, 0);

  return rows.map((r) => ({
    categoryId: r.categoryId,
    categoryName: r.categoryName,
    categoryIcon: r.categoryIcon,
    categoryColor: r.categoryColor,
    type,
    amount: Math.round(r.amount * 100) / 100,
    percentage: total > 0 ? Math.round((r.amount / total) * 1000) / 10 : 0,
    count: r.count,
  }));
}

export function getTrendData(
  type: TransactionType,
  period: 'week' | 'month' | 'year',
  dateRef: string
): { points: TrendPoint[]; total: number; avg: number } {
  const db = getDatabase();
  const dateRange = getDateRangeForPeriod(period, dateRef);

  const rows = db.getAllSync<{ date: string; amount: number }>(
    `SELECT date, SUM(amount) as amount
     FROM transactions
     WHERE type = ? AND date >= ? AND date <= ?
     GROUP BY date
     ORDER BY date ASC;`,
    [type, dateRange.start, dateRange.end]
  );

  const rowMap = new Map<string, number>();
  for (const r of rows) {
    rowMap.set(r.date, r.amount);
  }

  const points: TrendPoint[] = [];
  const start = new Date(dateRange.start);
  const end = new Date(dateRange.end);
  let total = 0;
  let count = 0;

  for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
    const y = dt.getFullYear();
    const m = (dt.getMonth() + 1).toString().padStart(2, '0');
    const d = dt.getDate().toString().padStart(2, '0');
    const curDateStr = `${y}-${m}-${d}`;

    const amount = rowMap.get(curDateStr) || 0;
    total += amount;
    count += 1;

    let dateLabel = `${m}-${d}`;
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${(today.getMonth() + 1).toString().padStart(2, '0')}-${today.getDate().toString().padStart(2, '0')}`;
    if (curDateStr === todayStr) {
      dateLabel = '今天';
    }

    points.push({
      dateLabel,
      date: curDateStr,
      amount: Math.round(amount * 100) / 100,
    });
  }

  const avg = count > 0 ? Math.round((total / count) * 100) / 100 : 0;

  return {
    points,
    total: Math.round(total * 100) / 100,
    avg,
  };
}

export function getDateRangeForPeriod(
  period: 'week' | 'month' | 'year',
  dateRef: string
): { start: string; end: string } {
  const [y, m, d] = dateRef.split('-').map((v) => parseInt(v, 10));
  const base = new Date(y, m - 1, d);

  const pad = (n: number) => n.toString().padStart(2, '0');

  if (period === 'week') {
    // Current week: Monday to Sunday
    const day = base.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(base);
    monday.setDate(base.getDate() + diffToMonday);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    return {
      start: `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`,
      end: `${sunday.getFullYear()}-${pad(sunday.getMonth() + 1)}-${pad(sunday.getDate())}`,
    };
  }

  if (period === 'month') {
    const firstDay = new Date(y, m - 1, 1);
    const lastDay = new Date(y, m, 0);

    return {
      start: `${firstDay.getFullYear()}-${pad(firstDay.getMonth() + 1)}-${pad(firstDay.getDate())}`,
      end: `${lastDay.getFullYear()}-${pad(lastDay.getMonth() + 1)}-${pad(lastDay.getDate())}`,
    };
  }

  // year
  return {
    start: `${y}-01-01`,
    end: `${y}-12-31`,
  };
}

export function getBudget(yearMonth: string): number {
  const db = getDatabase();
  const row = db.getFirstSync<{ amount: number }>(
    'SELECT amount FROM budgets WHERE yearMonth = ?;',
    [yearMonth]
  );
  return row?.amount || 3000; // default 3000 if not configured
}

export function setBudget(yearMonth: string, amount: number): void {
  const db = getDatabase();
  db.runSync(
    'INSERT OR REPLACE INTO budgets (yearMonth, amount) VALUES (?, ?);',
    [yearMonth, amount]
  );
}

// Backup & Export helpers
export function exportToJSON(): string {
  const db = getDatabase();
  const transactions = db.getAllSync<Transaction>('SELECT * FROM transactions;');
  const categories = db.getAllSync<Category>('SELECT * FROM categories;');
  const budgets = db.getAllSync<{ yearMonth: string; amount: number }>('SELECT * FROM budgets;');

  const backupData = {
    version: '1.0',
    exportDate: new Date().toISOString(),
    transactions,
    categories,
    budgets,
  };

  return JSON.stringify(backupData, null, 2);
}

export function exportToCSV(): string {
  const db = getDatabase();
  const transactions = db.getAllSync<Transaction>(
    'SELECT * FROM transactions ORDER BY date DESC, createdAt DESC;'
  );

  const header = 'ID,类型,分类,金额,日期,备注,创建时间\n';
  const rows = transactions.map((t) => {
    const typeLabel = t.type === 'expense' ? '支出' : '收入';
    const cleanRemark = (t.remark || '').replace(/"/g, '""');
    return `"${t.id}","${typeLabel}","${t.categoryName}",${t.amount},"${t.date}","${cleanRemark}",${t.createdAt}`;
  });

  // Add BOM for Excel UTF-8 compatibility
  return '\uFEFF' + header + rows.join('\n');
}

export function importFromJSON(jsonString: string): boolean {
  try {
    const data = JSON.parse(jsonString);
    if (!data.transactions || !Array.isArray(data.transactions)) {
      return false;
    }

    const db = getDatabase();
    for (const t of data.transactions) {
      db.runSync(
        `INSERT OR REPLACE INTO transactions (id, amount, type, categoryId, categoryName, categoryIcon, categoryColor, remark, date, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          t.id,
          t.amount,
          t.type,
          t.categoryId,
          t.categoryName,
          t.categoryIcon,
          t.categoryColor,
          t.remark || '',
          t.date,
          t.createdAt || Date.now(),
        ]
      );
    }
    return true;
  } catch (e) {
    console.error('Import failed:', e);
    return false;
  }
}

export function clearAllData(): void {
  const db = getDatabase();
  db.runSync('DELETE FROM transactions;');
}
