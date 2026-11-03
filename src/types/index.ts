export type TransactionType = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  icon: string; // Vector icon name
  iconFamily: 'Ionicons' | 'MaterialCommunityIcons';
  type: TransactionType;
  color: string;
  sortOrder: number;
  isCustom?: boolean;
}

export interface Transaction {
  id: string;
  amount: number;
  type: TransactionType;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  remark: string;
  date: string; // YYYY-MM-DD
  createdAt: number; // timestamp in ms
  bookId?: string;
  tags?: string[];
  updatedAt?: number; // timestamp in ms; added in schema v2
}

export interface MonthlySummary {
  year: number;
  month: number; // 1-12
  totalExpense: number;
  totalIncome: number;
  balance: number;
}

export interface DayGroup {
  date: string; // YYYY-MM-DD
  displayDate: string; // e.g. "10月05日"
  dayOfWeek: string; // e.g. "星期一"
  totalExpense: number;
  totalIncome: number;
  transactions: Transaction[];
}

export interface CategoryStat {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  type: TransactionType;
  amount: number;
  percentage: number; // 0 - 100
  count: number;
}

export interface TrendPoint {
  dateLabel: string;
  date: string;
  amount: number;
}

export interface Budget {
  yearMonth: string; // YYYY-MM
  amount: number;
}

/** A reusable quick-entry preset. Amount is represented in yuan in the UI/API. */
export interface TransactionTemplate {
  bookId?: string;
  tags?: string[];
  id: string;
  name: string;
  amount: number;
  type: TransactionType;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  remark: string;
  createdAt: number;
  updatedAt?: number;
}

export interface AppSetting {
  key: string;
  value: string;
  updatedAt: number;
}
