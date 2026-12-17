import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { AppState } from 'react-native';
import * as features from '../database/features';
import { billingMonthForDate, DEFAULT_PREFERENCES, LedgerBook, LedgerPreferences } from '../utils/advanced';
import {
  Transaction,
  DayGroup,
  MonthlySummary,
  Category,
  TransactionTemplate,
  TransactionType,
} from '../types';
import { localDateString } from '../utils/calendar';
import * as db from '../database/db';
import { EntryContent, entrySignature } from '../utils/entryReuse';
import { Alert } from '../components/common/AppDialog';
import { startMonthlyCsvBackups } from '../utils/monthlyCsvBackup';

interface BookkeepingContextType {
  lockRequested: number;
  lockApp: () => void;
  books: LedgerBook[];
  activeBookId: string;
  preferences: LedgerPreferences;
  updatePreferences: (value: Partial<LedgerPreferences>) => void;
  switchBook: (id: string) => void;
  money: (amount: number) => string;
  runRecurring: () => void;
  currentYear: number;
  currentMonth: number;
  setCurrentYearMonth: (year: number, month: number) => void;
  groupedTransactions: DayGroup[];
  monthlySummary: MonthlySummary;
  budget: number;
  updateBudget: (amount: number) => void;
  categories: Category[];
  reorderCategories: (type: TransactionType, orderedIds: string[]) => void;
  templates: TransactionTemplate[];
  dataVersion: number;
  recentTransactions: Transaction[];
  saveFeedback: string;
  canUndoDelete: boolean;
  dismissSaveFeedback: () => void;
  saveTemplateFromTransaction: (tx: EntryContent, name?: string) => void;
  deleteTemplate: (id: string) => void;
  refreshData: () => void;
  addNewTransaction: (data: Omit<Transaction, 'id' | 'createdAt'>) => void;
  addBatchTransactions: (items: Omit<Transaction, 'id' | 'createdAt'>[]) => Transaction[];
  editTransaction: (tx: Transaction) => void;
  removeTransaction: (id: string) => void;
  undoRemoveTransaction: () => void;
  isAddModalVisible: boolean;
  openAddModal: (txToEdit?: Transaction, date?: string) => void;
  draftDate: string;
  closeAddModal: () => void;
  editingTransaction: Transaction | null;
  triggerHaptic: (type?: 'selection' | 'impact' | 'success' | 'warning') => void;
}

const BookkeepingContext = createContext<BookkeepingContextType | null>(null);

export const BookkeepingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const now = new Date();
  const [lockRequested, setLockRequested] = useState(0);
  const [books, setBooks] = useState<LedgerBook[]>([]);
  const [activeBookId, setActiveBookId] = useState('default');
  const [preferences, setPreferences] = useState<LedgerPreferences>(DEFAULT_PREFERENCES);
  const initialPeriod = billingMonthForDate(localDateString(now), db.getCycleStartDay());
  const [currentYear, setCurrentYear] = useState<number>(initialPeriod[0]);
  const [currentMonth, setCurrentMonth] = useState<number>(initialPeriod[1]);

  const [groupedTransactions, setGroupedTransactions] = useState<DayGroup[]>([]);
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummary>({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    totalExpense: 0,
    totalIncome: 0,
    balance: 0,
  });
  const cycleStartRef = useRef(db.getCycleStartDay());
  const [budget, setBudget] = useState<number>(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [templates, setTemplates] = useState<TransactionTemplate[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const lastDeletedTransaction = useRef<Transaction | null>(null);

  const [isAddModalVisible, setIsAddModalVisible] = useState<boolean>(false);
  const [draftDate, setDraftDate] = useState('');
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [canUndoDelete, setCanUndoDelete] = useState(false);

  const triggerHaptic = useCallback((type: 'selection' | 'impact' | 'success' | 'warning' = 'impact') => {
    try {
      if (type === 'selection') {
        Haptics.selectionAsync();
      } else if (type === 'impact') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } else if (type === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (type === 'warning') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    } catch {
      // Haptics might not be available on simulators/web
    }
  }, []);

  const refreshData = useCallback(() => {
    try {
      const loadedBooks = features.getBooks();
      if (!loadedBooks.some(book => book.id === db.getActiveBookId())) db.setSetting('ledger.activeBook', 'default');
      setBooks(loadedBooks);
      setActiveBookId(db.getActiveBookId());
      const loadedPreferences = features.getPreferences();
      if (cycleStartRef.current !== loadedPreferences.startDay) {
        cycleStartRef.current = loadedPreferences.startDay;
        const [year, month] = billingMonthForDate(localDateString(), loadedPreferences.startDay);
        setCurrentYear(year); setCurrentMonth(month);
      }
      setPreferences(loadedPreferences);
      const summary = db.getMonthlySummary(currentYear, currentMonth);
      setMonthlySummary(summary);

      const groups = db.getGroupedTransactions(currentYear, currentMonth);
      setGroupedTransactions(groups);

      const ymKey = `${currentYear}-${currentMonth.toString().padStart(2, '0')}`;
      const b = db.getBudget(ymKey);
      setBudget(b);

      const cats = db.getCategories();
      setCategories(cats);
      setTemplates(db.getTemplates());
      setRecentTransactions(db.getAllTransactions());
      setDataVersion((version) => version + 1);
    } catch (e) {
      console.error('Failed to load bookkeeping data:', e);
    }
  }, [
    currentYear,
    currentMonth,
    setMonthlySummary,
    setGroupedTransactions,
    setBudget,
    setCategories,
    setTemplates,
    setDataVersion, setBooks, setActiveBookId, setPreferences, setCurrentYear, setCurrentMonth,
  ]);

  useEffect(() => {
    const timeout = setTimeout(refreshData, 0);
    return () => clearTimeout(timeout);
  }, [refreshData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const listener = (event: StorageEvent) => { if (event.key?.startsWith('shark-bookkeeping:')) refreshData(); };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [refreshData]);

  const dismissSaveFeedback = useCallback(() => {
    setSaveFeedback('');
    setCanUndoDelete(false);
  }, []);
  const showFeedback = useCallback((message: string, undoable = false) => {
    setSaveFeedback(message);
    setCanUndoDelete(undoable);
  }, []);

  const runRecurring = useCallback(() => {
    try {
      const previous = db.getSetting('ledger.recurring');
      const count = features.runDueRecurring();
      if (count) showFeedback(`已补记 ${count} 笔到期账单`);
      if (count || db.getSetting('ledger.recurring') !== previous) refreshData();
    }
    catch { showFeedback('定时账单暂未全部保存，重新打开时会继续处理'); }
  }, [refreshData, showFeedback]);
  useEffect(() => {
    const timer = setTimeout(runRecurring, 0);
    const interval = setInterval(runRecurring, 60000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') runRecurring(); });
    return () => { clearTimeout(timer); clearInterval(interval); listener.remove(); };
  }, [runRecurring]);
  useEffect(() => startMonthlyCsvBackups(() => showFeedback('月度 CSV 备份保存失败，稍后重试')), [showFeedback]);
  const updatePreferences = (value: Partial<LedgerPreferences>) => { features.savePreferences(value); if (value.hideAmounts) dismissSaveFeedback(); if (value.startDay !== undefined) { const [year, month] = billingMonthForDate(localDateString(), value.startDay); setCurrentYear(year); setCurrentMonth(month); } refreshData(); };
  const switchBook = (id: string) => {
    if (!features.getBooks().some(book => book.id === id)) return;
    db.setSetting('ledger.activeBook', id); dismissSaveFeedback(); refreshData(); triggerHaptic('selection');
  };
  const money = (amount: number) => preferences.hideAmounts ? '••••' : amount.toFixed(2);

  const setCurrentYearMonth = (year: number, month: number) => {
    setCurrentYear(year);
    setCurrentMonth(month);
    triggerHaptic('selection');
  };

  const reorderCategories = useCallback((type: TransactionType, orderedIds: string[]) => {
    const current = db.getCategories(type);
    const visibleIds = new Set(orderedIds);
    if (visibleIds.size !== orderedIds.length || orderedIds.some(id => !current.some(category => category.id === id))) {
      throw new Error('分类已发生变化，请重新调整顺序。');
    }
    // The compact grid shows only a subset. Preserve the slots of hidden categories.
    let nextVisible = 0;
    const completeOrder = current.map(category => visibleIds.has(category.id) ? orderedIds[nextVisible++] : category.id);
    db.saveCategoryOrder(type, completeOrder);
    setCategories(db.getCategories());
  }, []);

  const updateBudget = (amount: number) => {
    const ymKey = `${currentYear}-${currentMonth.toString().padStart(2, '0')}`;
    db.setBudget(ymKey, amount);
    setBudget(amount);
    triggerHaptic('success');
  };

  const addNewTransaction = (data: Omit<Transaction, 'id' | 'createdAt'>) => {
    db.addTransaction(data);
    showFeedback(preferences.hideAmounts ? '已记一笔' : `已记一笔 ¥${data.amount.toFixed(2)}`);
    triggerHaptic('success');
    refreshData();
  };

  const addBatchTransactions = (items: Omit<Transaction, 'id' | 'createdAt'>[]): Transaction[] => {
    if (!items.length) return [];
    const created: Transaction[] = [];
    try {
      for (const item of items) {
        created.push(db.addTransaction(item));
      }
    } catch (error) {
      if (created.length) {
        refreshData();
      }
      throw error;
    }
    if (created.length === 1) {
      showFeedback(preferences.hideAmounts ? '已记一笔' : `已记一笔 ¥${created[0].amount.toFixed(2)}`);
    } else {
      const total = created.reduce((sum, tx) => sum + tx.amount, 0);
      showFeedback(preferences.hideAmounts ? `已记 ${created.length} 笔` : `已记 ${created.length} 笔 · 共 ¥${total.toFixed(2)}`);
    }
    triggerHaptic('success');
    refreshData();
    return created;
  };

  const editTransaction = (tx: Transaction) => {
    db.updateTransaction(tx);
    showFeedback('修改已保存');
    triggerHaptic('success');
    refreshData();
  };

  const removeTransaction = (id: string) => {
    const deleted = db.getTransaction(id);
    if (!deleted) throw new Error('这笔账单已被删除，请刷新明细。');
    db.deleteTransaction(id);
    lastDeletedTransaction.current = deleted;
    showFeedback('账单已删除', true);
    triggerHaptic('warning');
    refreshData();
  };

  const undoRemoveTransaction = () => {
    if (!lastDeletedTransaction.current) return;
    try {
      db.restoreTransaction(lastDeletedTransaction.current);
    } catch {
      Alert.alert('撤销失败', '账单暂未恢复，请重试。', [
        { text: '取消', style: 'cancel' },
        { text: '重试', onPress: undoRemoveTransaction },
      ]);
      return;
    }
    lastDeletedTransaction.current = null;
    showFeedback('账单已恢复');
    triggerHaptic('success');
    refreshData();
  };

  const saveTemplateFromTransaction = (tx: EntryContent, name?: string) => {
    if (db.getTemplates().some(template => entrySignature(template) === entrySignature(tx))) return;
    db.addTemplate({
      name: name?.trim() || tx.remark?.trim() || tx.categoryName,
      amount: tx.amount,
      type: tx.type,
      categoryId: tx.categoryId,
      categoryName: tx.categoryName,
      categoryIcon: tx.categoryIcon,
      categoryColor: tx.categoryColor,
      remark: tx.remark,
      tags: tx.tags,
      bookId: tx.bookId || db.getActiveBookId(),
    });
    triggerHaptic('success');
    refreshData();
  };

  const deleteTemplate = (id: string) => {
    db.deleteTemplate(id);
    refreshData();
  };

  const openAddModal = (txToEdit?: Transaction, date?: string) => {
    setDraftDate(date || '');
    if (txToEdit) {
      setEditingTransaction(txToEdit);
    } else {
      setEditingTransaction(null);
    }
    triggerHaptic('impact');
    setIsAddModalVisible(true);
  };

  const closeAddModal = () => {
    setIsAddModalVisible(false);
    setEditingTransaction(null);
  };

  return (
    <BookkeepingContext.Provider
      value={{
        lockRequested, lockApp: () => setLockRequested(value => value + 1),
        books, activeBookId, preferences, updatePreferences, switchBook, money, runRecurring,
        currentYear,
        currentMonth,
        setCurrentYearMonth,
        groupedTransactions,
        monthlySummary,
        budget,
        updateBudget,
        categories,
        reorderCategories,
        templates,
        dataVersion,
        saveTemplateFromTransaction,
        deleteTemplate,
        refreshData,
        addNewTransaction,
        addBatchTransactions,
        editTransaction,
        removeTransaction,
        undoRemoveTransaction,
        isAddModalVisible,
        openAddModal,
        closeAddModal,
        editingTransaction, draftDate,
        recentTransactions,
        saveFeedback,
        canUndoDelete,
        dismissSaveFeedback,
        triggerHaptic,
      }}
    >
      {children}
    </BookkeepingContext.Provider>
  );
};

export const useBookkeeping = () => {
  const context = useContext(BookkeepingContext);
  if (!context) {
    throw new Error('useBookkeeping must be used within a BookkeepingProvider');
  }
  return context;
};
