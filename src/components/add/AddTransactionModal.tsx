import { useEntryDimensions } from '../../hooks/useEntryDimensions';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, KeyboardAvoidingView, Keyboard, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category, TransactionType } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { Alert } from '../common/AppDialog';
import { CategoryGrid } from './CategoryGrid';
import { SharkKeypad } from './SharkKeypad';
import { EntryBackdrop } from './EntryBackdrop';
import { TransactionDatePicker } from './TransactionDatePicker';
import { EntryReuseList } from './EntryReuseList';
import { CategorySettings } from '../settings/CategorySettings';
import { localDateString } from '../../utils/calendar';
import { billingMonthForDate, cleanTags, DEFAULT_PREFERENCES } from '../../utils/advanced';
import { EntryContent, entryRemarkCandidates, recentEntryContents } from '../../utils/entryReuse';

type EntryMode = 'categories' | 'recent' | 'templates';
const MODES: { value: EntryMode; label: string }[] = [
  { value: 'categories', label: '分类' }, { value: 'recent', label: '最近' }, { value: 'templates', label: '常用' },
];
function categoryFor(entry: EntryContent): Category {
  return { id: entry.categoryId, name: entry.categoryName, icon: entry.categoryIcon, color: entry.categoryColor, type: entry.type, iconFamily: 'Ionicons', sortOrder: 0 };
}

export function AddTransactionModal() {
  const { isAddModalVisible, closeAddModal } = useBookkeeping();
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [categorySettingsOpen, setCategorySettingsOpen] = useState(false);
  const close = () => {
    Keyboard.dismiss();
    setDatePickerOpen(false);
    setCategorySettingsOpen(false);
    closeAddModal();
  };
  return <Modal visible={isAddModalVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={categorySettingsOpen ? () => setCategorySettingsOpen(false) : datePickerOpen ? () => setDatePickerOpen(false) : close}>
    {isAddModalVisible ? <TransactionEntryForm onClose={close} onSavedClose={close} datePickerOpen={datePickerOpen} onDatePickerChange={setDatePickerOpen}
      categorySettingsOpen={categorySettingsOpen} onCategorySettingsChange={setCategorySettingsOpen} /> : null}
  </Modal>;
}

// Mount a new form for each entry, so refreshes and viewport changes never reset a draft.
export function TransactionEntryForm({ onClose, onSavedClose, datePickerOpen, onDatePickerChange, categorySettingsOpen, onCategorySettingsChange }: {
  onClose: () => void; datePickerOpen: boolean; onDatePickerChange: (open: boolean) => void;
  onSavedClose: () => void;
  categorySettingsOpen: boolean; onCategorySettingsChange: (open: boolean) => void;
}) {
  const { addNewTransaction, editTransaction, editingTransaction, categories, templates, recentTransactions, saveTemplateFromTransaction, removeTransaction, undoRemoveTransaction, triggerHaptic, setCurrentYearMonth, draftDate = '', preferences = DEFAULT_PREFERENCES, activeBookId = 'default', money = (amount: number) => amount.toFixed(2) } = useBookkeeping();
  const { height } = useEntryDimensions();
  const [activeType, setActiveType] = useState<TransactionType>(editingTransaction?.type || 'expense');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(() => editingTransaction
    ? categories.find(c => c.id === editingTransaction.categoryId) || categoryFor(editingTransaction)
    : categories.filter(category => category.type === 'expense').sort((a, b) => a.sortOrder - b.sortOrder)[0] || null);
  const [entryDate, setEntryDate] = useState(() => editingTransaction?.date || draftDate || localDateString());
  const [tagsText, setTagsText] = useState(editingTransaction?.tags?.join(' ') || '');
  const [expandedCategories, setExpandedCategories] = useState(false);
  const [remarkEditing, setRemarkEditing] = useState(false);
  const [mode, setMode] = useState<EntryMode>('categories');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState({ revision: 0, amount: editingTransaction?.amount, remark: editingTransaction?.remark || '' });
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>((): Record<string, string> => editingTransaction
    ? { editing: editingTransaction.remark } : {});
  const remarkKey = editingTransaction ? 'editing' : `${activeType}:${selectedCategory?.id || ''}`;
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const currentCategories = useMemo(() => categories.filter(category => category.type === activeType)
    .sort((a, b) => a.sortOrder - b.sortOrder), [categories, activeType]);
  const primaryCategories = useMemo(() => {
    const essentials = currentCategories.slice(0, 12);
    const visible = essentials.length ? essentials : currentCategories.slice(0, 12);
    if (selectedCategory && !visible.some(category => category.id === selectedCategory.id)) return [...visible.slice(0, 11), selectedCategory];
    return visible;
  }, [currentCategories, selectedCategory]);
  const currentTemplates = templates.filter(t => t.type === activeType && categories.some(category => category.id === t.categoryId));
  const recentEntries = useMemo(() => recentEntryContents(recentTransactions.filter(tx => categories.some(category => category.id === tx.categoryId)), activeType), [recentTransactions, activeType, categories]);
  const remarkCandidates = useMemo(() => entryRemarkCandidates(recentTransactions, templates, activeType, selectedCategory?.id || ''), [recentTransactions, templates, activeType, selectedCategory?.id]);

  const selectContent = (entry: EntryContent, id: string) => {
    setTagsText(entry.tags?.join(' ') || '');
    setSelectedId(id);
    setExpandedCategories(false);
    setMode('categories');
    setSelectedCategory(categories.find(c => c.id === entry.categoryId) || categoryFor(entry));
    setActiveType(entry.type);
    setRemarkDrafts(previous => ({ ...previous, [editingTransaction ? 'editing' : `${entry.type}:${entry.categoryId}`]: entry.remark }));
    setPrefill(previous => ({ revision: previous.revision + 1, amount: entry.amount, remark: entry.remark }));
    setNotice('已带入内容，可修改后保存');
    setSaveError('');
    // Keep the date explicitly chosen for this draft, including backdated entries.
    triggerHaptic('selection');
  };
  const handleTypeChange = (type: TransactionType) => {
    if (type === activeType) return;
    setActiveType(type);
    setSelectedId(null);
    setSelectedCategory(categories.filter(category => category.type === type).sort((a, b) => a.sortOrder - b.sortOrder)[0] || null);
    setExpandedCategories(false);
    setMode('categories');
    setNotice('');
    setSaveError('');
    triggerHaptic('selection');
  };
  const openCategorySettings = useCallback(() => { Keyboard.dismiss(); onCategorySettingsChange(true); }, [onCategorySettingsChange]);
  const expandCategories = useCallback(() => setExpandedCategories(true), []);
  const selectCategory = useCallback((category: Category) => {
    setSelectedCategory(category); setSelectedId(null); setNotice(''); setSaveError(''); setExpandedCategories(false);
  }, []);
  const handleDelete = () => {
    if (!editingTransaction) return;
    Keyboard.dismiss();
    Alert.alert('确认删除', `删除“${editingTransaction.remark || editingTransaction.categoryName}” ¥${money(editingTransaction.amount)}？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => {
        try {
          removeTransaction(editingTransaction.id);
          onSavedClose();
          Alert.alert('已删除', '这笔账单已删除，可以撤销。', [
            { text: '知道了', style: 'cancel' },
            { text: '撤销', onPress: undoRemoveTransaction },
          ]);
        } catch {
          Alert.alert('删除失败', '账单未能删除，请重试。');
        }
      } },
    ]);
  };
  const handleSaveAsTemplateNow = (amount: number, remark: string) => {
    if (!selectedCategory) { setSaveError('请先选择一个分类'); return; }
    setSaveError('');
    const content: EntryContent = { amount, remark, type: activeType, categoryId: selectedCategory.id, categoryName: selectedCategory.name, categoryIcon: selectedCategory.icon, categoryColor: selectedCategory.color, tags: cleanTags(tagsText), bookId: editingTransaction?.bookId || activeBookId };
    try {
      saveTemplateFromTransaction(content);
      Alert.alert('已保存', '以后可以从记账面板的“常用”快速复用。');
    } catch {
      Alert.alert('保存失败', '常用模板未能保存，请重试。');
    }
  };
  const handleSave = (amount: number, remark: string, date: string, asTemplate: boolean, continueEntry: boolean): boolean => {
    if (!selectedCategory) { setSaveError('请先选择一个分类'); return false; }
    setSaveError('');
    const content: EntryContent = { amount, remark, type: activeType, categoryId: selectedCategory.id, categoryName: selectedCategory.name, categoryIcon: selectedCategory.icon, categoryColor: selectedCategory.color, tags: cleanTags(tagsText), bookId: editingTransaction?.bookId || activeBookId };
    try {
      if (editingTransaction) editTransaction({ ...editingTransaction, ...content, date });
      else addNewTransaction({ ...content, date });
    } catch (error) {
      setSaveError(error instanceof Error && error.message === '这笔账单已被删除，请返回明细后重新记账。'
        ? error.message : '未能保存账单，请重试。输入内容已保留。');
      return false;
    }
    let templateFailed = false;
    if (asTemplate) {
      try { saveTemplateFromTransaction(content); } catch { templateFailed = true; }
    }
    const [year, month] = billingMonthForDate(date, preferences.startDay);
    setCurrentYearMonth(year, month);
    if (continueEntry && !editingTransaction) {
      setTagsText('');
      setRemarkDrafts({});
      setExpandedCategories(false);
      setSelectedId(null);
      setMode('categories');
      setNotice(templateFailed ? '账单已保存，常用内容保存失败' : '已保存一笔，继续输入下一笔');
    } else onSavedClose();
    if (templateFailed && !continueEntry) Alert.alert('账单已保存', '本次未能存为常用，可稍后重新打开这笔账单重试。');
    return true;
  };

  return <SafeAreaView edges={['left', 'right']} style={[styles.container, { backgroundColor: preferences.accent }]}>
    <KeyboardAvoidingView style={[styles.content, categorySettingsOpen && styles.hidden]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ backgroundColor: preferences.accent }}>
      <SafeAreaView edges={['top']}>
      <View style={[styles.topHeader, { backgroundColor: preferences.accent }, height < 650 && { minHeight: 50, paddingVertical: 3 }]}>
        {editingTransaction ? <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete} accessibilityRole="button" accessibilityLabel="删除这笔账单"><Text style={styles.deleteText}>删除</Text></TouchableOpacity> : null}
        <View style={styles.segmentContainer}>
          {(['expense', 'income'] as const).map(type => <TouchableOpacity key={type} style={[styles.segmentTab, activeType === type && styles.segmentActive]}
            onPress={() => handleTypeChange(type)} accessibilityRole="tab" aria-selected={activeType === type} accessibilityState={{ selected: activeType === type }} accessibilityLabel={type === 'expense' ? '支出' : '收入'}>
            <Text style={[styles.segmentText, activeType === type && styles.segmentTextActive]}>{type === 'expense' ? '支出' : '收入'}</Text>
          </TouchableOpacity>)}
        </View>
        <TouchableOpacity style={styles.cancelBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="取消记账"><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
      </View>
      </SafeAreaView>
      <EntryBackdrop visible={remarkEditing} onDismiss={() => Keyboard.dismiss()} testID="entry-header-backdrop" />
      </View>
      <SafeAreaView edges={Platform.OS === 'web' ? [] : ['bottom']} style={[styles.content, { backgroundColor: '#FFFFFF' }]}>
        <SharkKeypad key={prefill.revision} initialAmount={prefill.amount} initialRemark={prefill.remark}
          onRemarkEditingChange={setRemarkEditing}
          remark={remarkDrafts[remarkKey] || ''} onRemarkChange={remark => setRemarkDrafts(previous => ({ ...previous, [remarkKey]: remark }))}
          tagsText={tagsText} onTagsChange={setTagsText}
          categoryName={selectedCategory?.name || '请选择分类'} remarkCandidates={remarkCandidates}
          isEditing={!!editingTransaction} date={entryDate} notice={notice} saveError={saveError}
          onOpenDatePicker={() => onDatePickerChange(true)} onSave={handleSave}
          onSaveAsTemplateNow={editingTransaction ? handleSaveAsTemplateNow : undefined}>
          <View style={styles.selector}>
            {expandedCategories ? <View style={styles.modeRow}>
              {MODES.map(item => <TouchableOpacity key={item.value} style={[styles.modeButton, mode === item.value && styles.modeActive]}
                accessibilityRole="tab" accessibilityLabel={`记账${item.label}`} aria-selected={mode === item.value} accessibilityState={{ selected: mode === item.value }}
                onPress={() => { setMode(item.value); triggerHaptic('selection'); }}>
                <Text style={[styles.modeText, mode === item.value && styles.modeTextActive]}>{item.label}</Text>
              </TouchableOpacity>)}
              <TouchableOpacity style={styles.collapseButton} accessibilityRole="button" accessibilityLabel="收起更多分类" onPress={() => { setExpandedCategories(false); setMode('categories'); }}>
                <Ionicons name="chevron-up" size={20} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View> : null}
            {mode === 'categories' ? <CategoryGrid key={activeType} categories={expandedCategories ? currentCategories : primaryCategories} selectedCategoryId={selectedCategory?.id || ''}
              settingsLabel={expandedCategories ? '设置' : '更多'} settingsAccessibilityLabel={expandedCategories ? '分类列表设置' : '更多分类与常用'}
              settingsIcon={expandedCategories ? 'settings-outline' : 'ellipsis-horizontal'}
              onOpenSettings={expandedCategories ? openCategorySettings : expandCategories}
              onSelectCategory={selectCategory} scrollEnabled={true} />
              : <EntryReuseList mode={mode} entries={mode === 'recent' ? recentEntries : currentTemplates} selectedId={selectedId} onSelect={selectContent} scrollEnabled={true} />}
          </View>
        </SharkKeypad>
        {datePickerOpen ? <TransactionDatePicker value={entryDate} onClose={() => onDatePickerChange(false)} onSelect={date => {
          setEntryDate(date); onDatePickerChange(false); triggerHaptic('selection');
        }} /> : null}
      </SafeAreaView>
    </KeyboardAvoidingView>
    {categorySettingsOpen ? <CategorySettings initialType={activeType} onClose={() => onCategorySettingsChange(false)} onCategoryChange={(id, category) => {
        if (selectedCategory?.id === id) setSelectedCategory(category);
        setSelectedId(null);
      }} /> : null}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }, content: { flex: 1, minHeight: 0, backgroundColor: '#FFFFFF' },
  topHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 54, paddingHorizontal: 16 },
  segmentContainer: { flexDirection: 'row', gap: 28 },
  segmentTab: { minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  segmentActive: { borderBottomColor: Colors.textDark },
  segmentText: { fontSize: 18, fontWeight: '400', color: Colors.textDark }, segmentTextActive: { fontWeight: '500' },
  deleteBtn: { position: 'absolute', left: 14, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, deleteText: { fontSize: 14, color: Colors.textDark },
  cancelBtn: { position: 'absolute', right: 14, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, cancelText: { fontSize: 14, color: Colors.textDark },
  hidden: { display: 'none' }, selector: { flex: 1, minHeight: 0, backgroundColor: '#FFFFFF' },
  modeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#F2F2F2' },
  modeButton: { minHeight: 40, minWidth: 60, alignItems: 'center', justifyContent: 'center', marginRight: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  modeActive: { borderBottomColor: Colors.textDark }, modeText: { color: Colors.textSecondary, fontSize: 14 }, modeTextActive: { color: Colors.textDark },
  collapseButton: { marginLeft: 'auto', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
