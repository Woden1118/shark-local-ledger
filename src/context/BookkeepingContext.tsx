import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import {
  Transaction,
  DayGroup,
  MonthlySummary,
  Category,
  TransactionType,
} from '../types';
import * as db from '../database/db';

interface BookkeepingContextType {
  currentYear: number;
  currentMonth: number;
  setCurrentYearMonth: (year: number, month: number) => void;
  groupedTransactions: DayGroup[];
  monthlySummary: MonthlySummary;
  budget: number;
  updateBudget: (amount: number) => void;
  categories: Category[];
  refreshData: () => void;
  addNewTransaction: (data: Omit<Transaction, 'id' | 'createdAt'>) => void;
  editTransaction: (tx: Transaction) => void;
  removeTransaction: (id: string) => void;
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
  const [budget, setBudget] = useState<number>(3000);
  const [categories, setCategories] = useState<Category[]>([]);

  const [isAddModalVisible, setIsAddModalVisible] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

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
    } catch (e) {
      console.error('Failed to load bookkeeping data:', e);
    }
  }, [currentYear, currentMonth]);

  useEffect(() => {
    refreshData();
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
    triggerHaptic('success');
    refreshData();
  };

  const editTransaction = (tx: Transaction) => {
    db.updateTransaction(tx);
    triggerHaptic('success');
    refreshData();
  };

  const removeTransaction = (id: string) => {
    db.deleteTransaction(id);
    triggerHaptic('warning');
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
        refreshData,
        addNewTransaction,
        editTransaction,
        removeTransaction,
        isAddModalVisible,
        openAddModal,
        closeAddModal,
        editingTransaction,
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
