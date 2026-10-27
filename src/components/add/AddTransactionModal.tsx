import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Category, TransactionType } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { CategoryGrid } from './CategoryGrid';
import { SharkKeypad } from './SharkKeypad';
import { TransactionDatePicker } from './TransactionDatePicker';
import { localDateString } from '../../utils/calendar';

export const AddTransactionModal: React.FC = () => {
  const {
    isAddModalVisible,
    closeAddModal,
    addNewTransaction,
    editTransaction,
    editingTransaction,
    categories,
    templates,
    triggerHaptic,
    setCurrentYearMonth,
  } = useBookkeeping();

  const [activeType, setActiveType] = useState<TransactionType>('expense');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(localDateString);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [compactLayout, setCompactLayout] = useState(false);

  // Sync state when opening for edit or new
  useEffect(() => {
    const timeout = setTimeout(() => {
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
      setSelectedTemplateId(null);
      setDatePickerOpen(false);
      setEntryDate(editingTransaction?.date || localDateString());
    }, 0);

    return () => clearTimeout(timeout);
  }, [editingTransaction, isAddModalVisible, categories]);

  // When switching type (expense/income), update default category
  const handleTypeChange = (type: TransactionType) => {
    triggerHaptic('selection');
    setActiveType(type);
    setSelectedTemplateId(null);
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

    const [year, month] = date.split('-').map(Number);
    setCurrentYearMonth(year, month);
    closeAddModal();
  };

  const currentCategories = categories.filter((c) => c.type === activeType);
  const currentTemplates = templates.filter((t) => t.type === activeType);
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);

  const handleTemplateSelect = (template: (typeof templates)[number]) => {
    triggerHaptic('selection');
    setActiveType(template.type);
    setSelectedTemplateId(template.id);
    setSelectedCategory({
      id: template.categoryId,
      name: template.categoryName,
      icon: template.categoryIcon,
      iconFamily: 'Ionicons',
      type: template.type,
      color: template.categoryColor,
      sortOrder: 0,
    });
  };

  return (
    <Modal
      visible={isAddModalVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={datePickerOpen ? () => setDatePickerOpen(false) : closeAddModal}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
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
                accessibilityRole="tab"
                accessibilityState={{ selected: activeType === 'expense' }}
                accessibilityLabel="支出"
                activeOpacity={0.75}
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
                accessibilityRole="tab"
                accessibilityState={{ selected: activeType === 'income' }}
                accessibilityLabel="收入"
                activeOpacity={0.75}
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
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={closeAddModal}
              accessibilityRole="button"
              accessibilityLabel="取消记账"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.cancelText}>取消</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.content}>
            <ScrollView
              style={styles.content}
              contentContainerStyle={compactLayout ? styles.scrollContent : styles.fixedContent}
              scrollEnabled={compactLayout}
              keyboardShouldPersistTaps="handled"
              onLayout={({ nativeEvent }) => setCompactLayout(nativeEvent.layout.height < 480)}
            >
              {currentTemplates.length > 0 ? (
                <View style={styles.templatesSection}>
                  <Text style={styles.templatesTitle}>常用</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templatesRow}>
                    {currentTemplates.map((template) => (
                      <TouchableOpacity
                        key={template.id}
                        style={[styles.templateChip, selectedTemplateId === template.id && styles.templateChipActive]}
                        onPress={() => handleTemplateSelect(template)}
                        accessibilityRole="button"
                        accessibilityLabel={`使用常用模板 ${template.name}`}
                      >
                        <Text style={styles.templateChipName} numberOfLines={1}>{template.name}</Text>
                        <Text style={styles.templateChipAmount}>¥{template.amount.toFixed(2)}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {/* Categories Grid */}
              <CategoryGrid
                categories={currentCategories}
                selectedCategoryId={selectedCategory?.id || ''}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
                scrollEnabled={!compactLayout}
              />

              {/* Custom Shark Keypad */}
              {isAddModalVisible ? <SharkKeypad
                key={editingTransaction ? `edit-${editingTransaction.id}` : `new-${selectedTemplateId || 'blank'}`}
                initialAmount={selectedTemplate?.amount || editingTransaction?.amount}
                initialRemark={selectedTemplate?.remark || editingTransaction?.remark || ''}
                date={entryDate}
                onOpenDatePicker={() => setDatePickerOpen(true)}
                onSave={handleSave}
              /> : null}
            </ScrollView>
            {datePickerOpen ? <TransactionDatePicker value={entryDate} onClose={() => setDatePickerOpen(false)} onSelect={(date) => {
              triggerHaptic('selection');
              setEntryDate(date);
              setDatePickerOpen(false);
            }} /> : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  content: { flex: 1, minHeight: 0 },
  fixedContent: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  topHeader: {
    backgroundColor: Colors.primaryYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    position: 'relative',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.primaryYellowDark,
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
  templatesSection: {
    backgroundColor: '#FFFDF2',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1E8B8',
  },
  templatesTitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  templatesRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  templateChip: {
    minWidth: 92,
    maxWidth: 140,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F0E4A6',
  },
  templateChipActive: {
    backgroundColor: Colors.primaryYellow,
    borderColor: Colors.primaryYellowDark,
  },
  templateChipName: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textDark,
  },
  templateChipAmount: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
