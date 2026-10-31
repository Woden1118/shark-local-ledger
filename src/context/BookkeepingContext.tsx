import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import {
  Transaction,
  DayGroup,
  MonthlySummary,
  Category,
  TransactionTemplate,
} from '../types';
import * as db from '../database/db';
import { EntryContent, entrySignature } from '../utils/entryReuse';

interface BookkeepingContextType {
  currentYear: number;
  currentMonth: number;
  setCurrentYearMonth: (year: number, month: number) => void;
  groupedTransactions: DayGroup[];
  monthlySummary: MonthlySummary;
  budget: number;
  updateBudget: (amount: number) => void;
  categories: Category[];
  templates: TransactionTemplate[];
  dataVersion: number;
  recentTransactions: Transaction[];
  saveFeedback: string;
  dismissSaveFeedback: () => void;
  saveTemplateFromTransaction: (tx: EntryContent, name?: string) => void;
  deleteTemplate: (id: string) => void;
  refreshData: () => void;
  addNewTransaction: (data: Omit<Transaction, 'id' | 'createdAt'>) => void;
  editTransaction: (tx: Transaction) => void;
  removeTransaction: (id: string) => void;
  undoRemoveTransaction: () => void;
  isAddModalVisible: boolean;
  openAddModal: (txToEdit?: Transaction) => void;
  closeAddModal: () => void;
  editingTransaction: Transaction | null;
  triggerHaptic: (type?: 'selection' | 'impact' | 'success' | 'warning') => void;
}

const BookkeepingContext = createContext<BookkeepingContextType | null>(null);

export const BookkeepingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const now = new Date();
  const [currentYear, setCurrentYear] = useState<number>(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(now.getMonth() + 1);

  const [groupedTransactions, setGroupedTransactions] = useState<DayGroup[]>([]);
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummary>({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    totalExpense: 0,
    totalIncome: 0,
    balance: 0,
  });
  const [budget, setBudget] = useState<number>(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [templates, setTemplates] = useState<TransactionTemplate[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const lastDeletedTransaction = useRef<Transaction | null>(null);

  const [isAddModalVisible, setIsAddModalVisible] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [saveFeedback, setSaveFeedback] = useState('');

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
    setDataVersion,
  ]);

  useEffect(() => {
    const timeout = setTimeout(refreshData, 0);
    return () => clearTimeout(timeout);
  }, [refreshData]);

  const setCurrentYearMonth = (year: number, month: number) => {
    setCurrentYear(year);
    setCurrentMonth(month);
    triggerHaptic('selection');
  };

  const updateBudget = (amount: number) => {
    const ymKey = `${currentYear}-${currentMonth.toString().padStart(2, '0')}`;
    db.setBudget(ymKey, amount);
    setBudget(amount);
    triggerHaptic('success');
  };

  const addNewTransaction = (data: Omit<Transaction, 'id' | 'createdAt'>) => {
    db.addTransaction(data);
    setSaveFeedback(`已记一笔 ¥${data.amount.toFixed(2)}`);
    triggerHaptic('success');
    refreshData();
  };

  const editTransaction = (tx: Transaction) => {
    db.updateTransaction(tx);
    setSaveFeedback('修改已保存');
    triggerHaptic('success');
    refreshData();
  };

  const removeTransaction = (id: string) => {
    const deleted = db.getTransaction(id);
    if (deleted) lastDeletedTransaction.current = deleted;
    db.deleteTransaction(id);
    triggerHaptic('warning');
    refreshData();
  };

  const undoRemoveTransaction = () => {
    if (!lastDeletedTransaction.current) return;
    db.restoreTransaction(lastDeletedTransaction.current);
    lastDeletedTransaction.current = null;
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
    });
    triggerHaptic('success');
    refreshData();
  };

  const deleteTemplate = (id: string) => {
    db.deleteTemplate(id);
    refreshData();
  };

  const openAddModal = (txToEdit?: Transaction) => {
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
        currentYear,
        currentMonth,
        setCurrentYearMonth,
        groupedTransactions,
        monthlySummary,
        budget,
        updateBudget,
        categories,
        templates,
        dataVersion,
        saveTemplateFromTransaction,
        deleteTemplate,
        refreshData,
        addNewTransaction,
        editTransaction,
        removeTransaction,
        undoRemoveTransaction,
        isAddModalVisible,
        openAddModal,
        closeAddModal,
        editingTransaction,
        recentTransactions,
        saveFeedback,
        dismissSaveFeedback: () => setSaveFeedback(''),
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
