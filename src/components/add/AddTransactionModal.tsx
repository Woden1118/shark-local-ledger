import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  SafeAreaView,
  Platform,
} from 'react-native';
import { Category, TransactionType } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { CategoryGrid } from './CategoryGrid';
import { SharkKeypad } from './SharkKeypad';

export const AddTransactionModal: React.FC = () => {
  const {
    isAddModalVisible,
    closeAddModal,
    addNewTransaction,
    editTransaction,
    editingTransaction,
    categories,
    triggerHaptic,
  } = useBookkeeping();

  const [activeType, setActiveType] = useState<TransactionType>('expense');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);

  // Sync state when opening for edit or new
  useEffect(() => {
    if (editingTransaction) {
      setActiveType(editingTransaction.type);
      const found = categories.find((c) => c.id === editingTransaction.categoryId);
      if (found) {
        setSelectedCategory(found);
      } else {
        setSelectedCategory({
          id: editingTransaction.categoryId,
          name: editingTransaction.categoryName,
          icon: editingTransaction.categoryIcon,
          iconFamily: 'Ionicons',
          type: editingTransaction.type,
          color: editingTransaction.categoryColor,
          sortOrder: 0,
        });
      }
    } else {
      setActiveType('expense');
      const firstExp = categories.find((c) => c.type === 'expense');
      setSelectedCategory(firstExp || null);
    }
  }, [editingTransaction, isAddModalVisible, categories]);

  // When switching type (expense/income), update default category
  const handleTypeChange = (type: TransactionType) => {
    triggerHaptic('selection');
    setActiveType(type);
    const firstMatching = categories.find((c) => c.type === type);
    setSelectedCategory(firstMatching || null);
  };

  const handleSave = (amount: number, remark: string, date: string) => {
    if (!selectedCategory) return;

    if (editingTransaction) {
      editTransaction({
        ...editingTransaction,
        amount,
        type: activeType,
        categoryId: selectedCategory.id,
        categoryName: selectedCategory.name,
        categoryIcon: selectedCategory.icon,
        categoryColor: selectedCategory.color,
        remark,
        date,
      });
    } else {
      addNewTransaction({
        amount,
        type: activeType,
        categoryId: selectedCategory.id,
        categoryName: selectedCategory.name,
        categoryIcon: selectedCategory.icon,
        categoryColor: selectedCategory.color,
        remark,
        date,
      });
    }

    closeAddModal();
  };

  const currentCategories = categories.filter((c) => c.type === activeType);

  return (
    <Modal
      visible={isAddModalVisible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={closeAddModal}
    >
      <SafeAreaView style={styles.container}>
        {/* Top Header matching Screenshot 3 */}
        <View style={styles.topHeader}>
          {/* Segmented Control */}
          <View style={styles.segmentContainer}>
            <TouchableOpacity
              style={[
                styles.segmentTab,
                activeType === 'expense' && styles.segmentTabActive,
              ]}
              onPress={() => handleTypeChange('expense')}
            >
              <Text
                style={[
                  styles.segmentText,
                  activeType === 'expense' && styles.segmentTextActive,
                ]}
              >
                支出
              </Text>
              {activeType === 'expense' ? <View style={styles.activeUnderline} /> : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segmentTab,
                activeType === 'income' && styles.segmentTabActive,
              ]}
              onPress={() => handleTypeChange('income')}
            >
              <Text
                style={[
                  styles.segmentText,
                  activeType === 'income' && styles.segmentTextActive,
                ]}
              >
                收入
              </Text>
              {activeType === 'income' ? <View style={styles.activeUnderline} /> : null}
            </TouchableOpacity>
          </View>

          {/* Cancel button */}
          <TouchableOpacity style={styles.cancelBtn} onPress={closeAddModal}>
            <Text style={styles.cancelText}>取消</Text>
          </TouchableOpacity>
        </View>

        {/* Categories Grid */}
        <CategoryGrid
          categories={currentCategories}
          selectedCategoryId={selectedCategory?.id || ''}
          onSelectCategory={(cat) => setSelectedCategory(cat)}
        />

        {/* Custom Shark Keypad */}
        <SharkKeypad
          initialAmount={editingTransaction?.amount}
          initialRemark={editingTransaction?.remark || ''}
          initialDate={editingTransaction?.date}
          onSave={handleSave}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topHeader: {
    backgroundColor: Colors.primaryYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    position: 'relative',
  },
  segmentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 32,
  },
  segmentTab: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
    position: 'relative',
  },
  segmentTabActive: {},
  segmentText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#665500',
  },
  segmentTextActive: {
    color: Colors.textDark,
    fontWeight: '800',
  },
  activeUnderline: {
    position: 'absolute',
    bottom: -2,
    width: 28,
    height: 3,
    backgroundColor: Colors.textDark,
    borderRadius: 2,
  },
  cancelBtn: {
    position: 'absolute',
    right: 16,
    padding: 6,
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.textDark,
  },
});
