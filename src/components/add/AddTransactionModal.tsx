import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, KeyboardAvoidingView, Keyboard, Platform, TextInput, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category, TransactionType } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { Alert } from '../common/AppDialog';
import { CategoryGrid } from './CategoryGrid';
import { SharkKeypad } from './SharkKeypad';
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
  const close = () => { setDatePickerOpen(false); setCategorySettingsOpen(false); closeAddModal(); };
  return <Modal visible={isAddModalVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={categorySettingsOpen ? () => setCategorySettingsOpen(false) : datePickerOpen ? () => setDatePickerOpen(false) : close}>
    {isAddModalVisible ? <TransactionEntryForm onClose={close} datePickerOpen={datePickerOpen} onDatePickerChange={setDatePickerOpen}
      categorySettingsOpen={categorySettingsOpen} onCategorySettingsChange={setCategorySettingsOpen} /> : null}
  </Modal>;
}

// Mount a new form for each entry, so refreshes and viewport changes never reset a draft.
export function TransactionEntryForm({ onClose, datePickerOpen, onDatePickerChange, categorySettingsOpen, onCategorySettingsChange }: {
  onClose: () => void; datePickerOpen: boolean; onDatePickerChange: (open: boolean) => void;
  categorySettingsOpen: boolean; onCategorySettingsChange: (open: boolean) => void;
}) {
  const { addNewTransaction, editTransaction, editingTransaction, categories, templates, recentTransactions, saveTemplateFromTransaction, triggerHaptic, setCurrentYearMonth, draftDate = '', preferences = DEFAULT_PREFERENCES, books = [], activeBookId = 'default' } = useBookkeeping();
  const { height } = useWindowDimensions();
  const [activeType, setActiveType] = useState<TransactionType>(editingTransaction?.type || 'expense');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(() => editingTransaction
    ? categories.find(c => c.id === editingTransaction.categoryId) || categoryFor(editingTransaction)
    : null);
  const [entryDate, setEntryDate] = useState(() => editingTransaction?.date || draftDate || localDateString());
  const [tagsText, setTagsText] = useState(editingTransaction?.tags?.join(' ') || '');
  const [categoryQuery, setCategoryQuery] = useState('');
  const [categorySearchOpen, setCategorySearchOpen] = useState(false);
  const [mode, setMode] = useState<EntryMode>('categories');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState({ revision: 0, amount: editingTransaction?.amount, remark: editingTransaction?.remark || '' });
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>(() => editingTransaction
    ? { [`${editingTransaction.type}:${editingTransaction.categoryId}`]: editingTransaction.remark } : {});
  const remarkKey = `${activeType}:${selectedCategory?.id || ''}`;
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const currentCategories = useMemo(() => {
    const recentIds = [...recentTransactions].filter(tx => tx.type === activeType)
      .sort((a, b) => b.createdAt - a.createdAt).map(tx => tx.categoryId);
    const uniqueIds = [...new Set(recentIds)];
    return categories.filter(c => c.type === activeType && c.name.toLocaleLowerCase().includes(categoryQuery.trim().toLocaleLowerCase())).sort((a, b) => {
      const ai = uniqueIds.indexOf(a.id), bi = uniqueIds.indexOf(b.id);
      if (preferences.categorySort === 'manual') return a.sortOrder - b.sortOrder;
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.sortOrder - b.sortOrder;
    });
  }, [categories, recentTransactions, activeType, categoryQuery, preferences.categorySort]);
  const currentTemplates = templates.filter(t => t.type === activeType && categories.some(category => category.id === t.categoryId));
  const recentEntries = useMemo(() => recentEntryContents(recentTransactions.filter(tx => categories.some(category => category.id === tx.categoryId)), activeType), [recentTransactions, activeType, categories]);
  const remarkCandidates = useMemo(() => entryRemarkCandidates(recentTransactions, templates, activeType, selectedCategory?.id || ''), [recentTransactions, templates, activeType, selectedCategory?.id]);

  const selectContent = (entry: EntryContent, id: string) => {
    setTagsText(entry.tags?.join(' ') || '');
    setSelectedId(id);
    setSelectedCategory(categories.find(c => c.id === entry.categoryId) || categoryFor(entry));
    setActiveType(entry.type);
    setRemarkDrafts(previous => ({ ...previous, [`${entry.type}:${entry.categoryId}`]: entry.remark }));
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
    setSelectedCategory(null);
    setNotice('');
    triggerHaptic('selection');
  };
  const openCategorySettings = () => { Keyboard.dismiss(); onCategorySettingsChange(true); };
  const handleSave = (amount: number, remark: string, date: string, asTemplate: boolean, continueEntry: boolean): boolean => {
    if (!selectedCategory) { setSaveError('请先选择一个分类'); return false; }
    setSaveError('');
    const content: EntryContent = { amount, remark, type: activeType, categoryId: selectedCategory.id, categoryName: selectedCategory.name, categoryIcon: selectedCategory.icon, categoryColor: selectedCategory.color, tags: cleanTags(tagsText), bookId: editingTransaction?.bookId || activeBookId };
    try {
      if (editingTransaction) editTransaction({ ...editingTransaction, ...content, date });
      else addNewTransaction({ ...content, date });
    } catch {
      setSaveError('未能保存账单，请重试。输入内容已保留。');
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
      setSelectedId(null);
      setMode('categories');
      setNotice(templateFailed ? '账单已保存，常用内容保存失败' : '已保存一笔，继续输入下一笔');
    } else onClose();
    if (templateFailed && !continueEntry) Alert.alert('账单已保存', '本次未能存为常用，可稍后在账单详情中重试。');
    return true;
  };

  return <SafeAreaView style={styles.container}>
    <KeyboardAvoidingView style={[styles.content, categorySettingsOpen && styles.hidden]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topHeader, { backgroundColor: preferences.accent }, height < 650 && { minHeight: 50, paddingVertical: 3 }]}>
        <TouchableOpacity style={styles.settingsBtn} onPress={openCategorySettings} accessibilityRole="button" accessibilityLabel="记账设置">
          <Ionicons name="settings-outline" size={20} color={Colors.textDark} /><Text style={styles.cancelText}>设置</Text>
        </TouchableOpacity>
        <View style={styles.segmentContainer}>
          {(['expense', 'income'] as const).map(type => <TouchableOpacity key={type} style={[styles.segmentTab, activeType === type && styles.segmentActive]}
            onPress={() => handleTypeChange(type)} accessibilityRole="tab" accessibilityState={{ selected: activeType === type }} accessibilityLabel={type === 'expense' ? '支出' : '收入'}>
            <Text style={[styles.segmentText, activeType === type && styles.segmentTextActive]}>{type === 'expense' ? '支出' : '收入'}</Text>
          </TouchableOpacity>)}
        </View>
        <TouchableOpacity style={styles.cancelBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="取消记账"><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
      </View>
      <View style={styles.content}>
        <SharkKeypad key={prefill.revision} initialAmount={prefill.amount} initialRemark={prefill.remark}
          remark={remarkDrafts[remarkKey] || ''} onRemarkChange={remark => setRemarkDrafts(previous => ({ ...previous, [remarkKey]: remark }))}
          tagsText={tagsText} onTagsChange={setTagsText} bookName={books.find(book => book.id === activeBookId)?.name || '日常账本'}
          categoryName={selectedCategory?.name || '请选择分类'} categoryIcon={selectedCategory?.icon} remarkCandidates={remarkCandidates}
          isEditing={!!editingTransaction} date={entryDate} notice={notice} saveError={saveError}
          onOpenDatePicker={() => onDatePickerChange(true)} onSave={handleSave}>
          <View style={styles.selector}>
            <View style={styles.modeRow}>
              {MODES.map(item => <TouchableOpacity key={item.value} style={[styles.modeButton, mode === item.value && styles.modeActive]}
                accessibilityRole="tab" accessibilityLabel={`记账${item.label}`} accessibilityState={{ selected: mode === item.value }}
                onPress={() => { setMode(item.value); triggerHaptic('selection'); }}>
                <Text style={[styles.modeText, mode === item.value && styles.modeTextActive]}>{item.label}</Text>
              </TouchableOpacity>)}
              <Text style={styles.modeHint}>{mode === 'categories' ? (preferences.categorySort === 'manual' ? '自定义顺序' : '最近使用优先') : '点选后可修改'}</Text>
              {mode === 'categories' ? <TouchableOpacity style={styles.searchButton} onPress={() => { setCategorySearchOpen(value => !value); setCategoryQuery(''); }} accessibilityRole="button" accessibilityLabel="搜索记账分类"><Ionicons name={categorySearchOpen ? 'close' : 'search-outline'} size={18} color={Colors.textSecondary} /></TouchableOpacity> : null}
            </View>
            {mode === 'categories' && categorySearchOpen ? <TextInput style={styles.categorySearch} value={categoryQuery} onChangeText={setCategoryQuery} placeholder="搜索分类名称" accessibilityLabel="分类搜索关键词" /> : null}
            {mode === 'categories' ? <CategoryGrid categories={currentCategories} selectedCategoryId={selectedCategory?.id || ''}
              onOpenSettings={openCategorySettings} searching={!!categoryQuery.trim()}
              onSelectCategory={category => { setSelectedCategory(category); setSelectedId(null); setNotice(''); setSaveError(''); }} scrollEnabled={true} />
              : <EntryReuseList mode={mode} entries={mode === 'recent' ? recentEntries : currentTemplates} selectedId={selectedId} onSelect={selectContent} scrollEnabled={true} />}
          </View>
        </SharkKeypad>
        {datePickerOpen ? <TransactionDatePicker value={entryDate} onClose={() => onDatePickerChange(false)} onSelect={date => {
          setEntryDate(date); onDatePickerChange(false); triggerHaptic('selection');
        }} /> : null}
      </View>
    </KeyboardAvoidingView>
    {categorySettingsOpen ? <CategorySettings initialType={activeType} onClose={() => onCategorySettingsChange(false)} onCategoryChange={(id, category) => {
        if (selectedCategory?.id === id) setSelectedCategory(category);
        setSelectedId(null);
      }} /> : null}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', width: '100%', maxWidth: 720, alignSelf: 'center' }, content: { flex: 1, minHeight: 0 },
  topHeader: { backgroundColor: Colors.primaryYellow, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 60, paddingVertical: 8, paddingHorizontal: 16 },
  segmentContainer: { flexDirection: 'row', gap: 4, backgroundColor: 'rgba(255,255,255,0.28)', padding: 3, borderRadius: 22 },
  segmentTab: { minWidth: 68, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 }, segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { fontSize: 16, fontWeight: '500', color: '#7C6B20' }, segmentTextActive: { color: Colors.textDark, fontWeight: '700' },
  cancelBtn: { position: 'absolute', right: 12, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, cancelText: { fontSize: 14, color: Colors.textDark },
  settingsBtn: { position: 'absolute', left: 12, minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  hidden: { display: 'none' },
  searchButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  categorySearch: { fontSize: 16, minHeight: 40, backgroundColor: '#F6F7F8', marginHorizontal: 16, marginBottom: 4, paddingHorizontal: 12, borderRadius: 8 },
  selector: { flex: 1, minHeight: 0 },
  modeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, gap: 4 },
  modeButton: { minHeight: 36, minWidth: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18 }, modeActive: { backgroundColor: '#FFF4BF' },
  modeText: { color: Colors.textSecondary, fontSize: 13 }, modeTextActive: { color: Colors.textDark, fontWeight: '600' }, modeHint: { flex: 1, textAlign: 'right', color: '#92969B', fontSize: 11 },
});
