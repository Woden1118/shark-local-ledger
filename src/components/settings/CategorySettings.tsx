import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category, TransactionType } from '../../types';
import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import * as db from '../../database/db';
import { savePreferences } from '../../database/features';
import { Alert } from '../common/AppDialog';
import { FormInput } from '../common/FormInput';
import { HeaderFrame } from '../common/HeaderFrame';

const ICONS = ['pricetag-outline', 'restaurant-outline', 'cafe-outline', 'bag-handle-outline', 'car-outline', 'home-outline', 'school-outline', 'medkit-outline', 'paw-outline', 'gift-outline', 'cash-outline', 'briefcase-outline'] as const;
const PALETTE = ['#FF7043', '#EC407A', '#AB47BC', '#42A5F5', '#26A69A', '#43A047', '#FFA726', '#78909C'];

export function CategorySettings({ initialType = 'expense', onClose, onCategoryChange }: {
  initialType?: TransactionType;
  onClose: () => void;
  onCategoryChange?: (id: string, category: Category | null) => void;
}) {
  const { categories, refreshData, triggerHaptic, preferences } = useBookkeeping();
  const accent = preferences?.accent || Colors.primaryYellow;
  const [type, setType] = useState(initialType);
  // undefined shows the list; null creates a category; a Category edits one.
  const [editing, setEditing] = useState<Category | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(ICONS[0]);
  const [color, setColor] = useState(PALETTE[0]);
  const [sorting, setSorting] = useState(false);
  const [error, setError] = useState('');
  const startEditing = (category: Category | null) => {
    setEditing(category);
    setName(category?.name || '');
    setIcon(category?.icon || (type === 'income' ? 'cash-outline' : ICONS[0]));
    setColor(category?.color || PALETTE[0]);
    setError('');
  };
  const move = (id: string, direction: number) => {
    const ids = categories.filter(category => category.type === type).map(category => category.id);
    const index = ids.indexOf(id); const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try { db.reorderCategories(ids); savePreferences({ categorySort: 'manual' }); refreshData(); triggerHaptic('selection'); setError(''); }
    catch { setError('顺序未能保存，请重试'); }
  };
  const save = () => {
    try {
      const category = editing
        ? db.updateCategory({ id: editing.id, name, icon, color })
        : db.addCategory({ name, icon, color, iconFamily: 'Ionicons', type, sortOrder: Math.max(0, ...categories.filter(item => item.type === type).map(item => item.sortOrder)) + 1 });
      refreshData();
      onCategoryChange?.(category.id, category);
      triggerHaptic('success');
      setEditing(undefined);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试');
    }
  };
  const remove = (category: Category) => {
    Alert.alert('删除分类', `删除“${category.name}”后，将不再用于新记账。已有账单及备注会保留。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => {
        try {
          db.deleteCategory(category.id);
          refreshData();
          onCategoryChange?.(category.id, null);
          triggerHaptic('success');
          setError('');
        } catch { setError('删除失败，请重试'); }
      } },
    ]);
  };
  return <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <HeaderFrame accent={accent}><View style={[styles.header, { backgroundColor: accent }]}>
      {editing !== undefined || sorting ? <TouchableOpacity style={styles.headerAction} onPress={() => { setEditing(undefined); setSorting(false); setError(''); }} accessibilityRole="button" accessibilityLabel="返回分类列表">
        <Ionicons name="chevron-back" size={IconSizes.control} color={Colors.textDark} />
      </TouchableOpacity> : <View style={styles.headerAction} />}
      <Text style={styles.title}>{editing === undefined ? '分类设置' : editing ? '修改分类' : '新增分类'}</Text>
      <TouchableOpacity style={styles.headerAction} onPress={editing === undefined ? onClose : save} accessibilityRole="button" accessibilityLabel={editing === undefined ? '关闭分类设置' : '保存分类'}>
        <Text style={styles.actionText}>{editing === undefined ? '完成' : '保存'}</Text>
      </TouchableOpacity>
    </View></HeaderFrame>
    {editing === undefined || editing === null ? <View style={styles.tabs}>
      {(['expense', 'income'] as const).map(value => <TouchableOpacity key={value} style={[styles.tab, type === value && { backgroundColor: accent + '80' }]}
        onPress={() => { setType(value); setError(''); }} accessibilityRole="tab" accessibilityLabel={`分类设置${value === 'expense' ? '支出' : '收入'}`} accessibilityState={{ selected: type === value }}>
        <Text style={styles.actionText}>{value === 'expense' ? '支出' : '收入'}</Text>
      </TouchableOpacity>)}
    </View> : <Text style={styles.hint}>{editing.type === 'expense' ? '支出分类' : '收入分类'} · 修改后同步更新已有账单和常用模板</Text>}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {editing !== undefined ? <>
        <Text style={styles.label}>分类名称</Text>
        <FormInput accent={preferences?.accent} error={!!error} value={name} onChangeText={value => { setName(value); setError(''); }} placeholder="例如：咖啡" maxLength={20} accessibilityLabel="分类名称" returnKeyType="done" onSubmitEditing={save} />
        <Text style={styles.label}>图标</Text>
        <View style={styles.choices}>{[...new Set([icon, ...ICONS])].map(value => <TouchableOpacity key={value} style={[styles.iconChoice, icon === value && { borderColor: accent, backgroundColor: accent + '30' }]}
          onPress={() => setIcon(value)} accessibilityRole="button" accessibilityLabel={`分类图标 ${value}`} accessibilityState={{ selected: icon === value }}>
          <Ionicons name={value as any} size={IconSizes.navigation} color={color} />
        </TouchableOpacity>)}</View>
        <Text style={styles.label}>颜色</Text>
        <View style={styles.choices}>{[...new Set([color, ...PALETTE])].map(value => <TouchableOpacity key={value} style={[styles.colorChoice, { backgroundColor: value }, color === value && styles.colorSelected]}
          onPress={() => setColor(value)} accessibilityRole="button" accessibilityLabel={`分类颜色 ${value}`} accessibilityState={{ selected: color === value }}>
          {color === value ? <Ionicons name="checkmark" size={IconSizes.navigation} color="#FFFFFF" /> : null}
        </TouchableOpacity>)}</View>
      </> : <>
        <TouchableOpacity style={[styles.primaryButton, { backgroundColor: accent }]} onPress={() => startEditing(null)} accessibilityRole="button" accessibilityLabel="新增分类">
          <Ionicons name="add" size={IconSizes.control} color={Colors.textDark} /><Text style={styles.actionText}>新增{type === 'expense' ? '支出' : '收入'}分类</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={[styles.listHint, { flex: 1 }]}>每个分类的历史备注独立复用。</Text><TouchableOpacity style={styles.rowAction} onPress={() => setSorting(value => !value)} accessibilityRole="button" accessibilityLabel="调整分类顺序"><Text style={styles.editText}>{sorting ? '完成排序' : '排序'}</Text></TouchableOpacity></View>
        {categories.filter(category => category.type === type).map(category => <View key={category.id} style={styles.row}>
          <Ionicons name={category.icon as any} size={IconSizes.navigation} color={category.color} />
          <Text style={styles.categoryName} numberOfLines={2}>{category.name}</Text>
          {sorting ? <>
            <TouchableOpacity style={styles.rowAction} onPress={() => move(category.id, -1)} accessibilityRole="button" accessibilityLabel={`上移分类 ${category.name}`}><Ionicons name="arrow-up" size={IconSizes.control} color={Colors.textRegular} /></TouchableOpacity>
            <TouchableOpacity style={styles.rowAction} onPress={() => move(category.id, 1)} accessibilityRole="button" accessibilityLabel={`下移分类 ${category.name}`}><Ionicons name="arrow-down" size={IconSizes.control} color={Colors.textRegular} /></TouchableOpacity>
          </> : <>
          <TouchableOpacity style={styles.rowAction} onPress={() => startEditing(category)} accessibilityRole="button" accessibilityLabel={`修改分类 ${category.name}`}><Text style={styles.editText}>修改</Text></TouchableOpacity>
          <TouchableOpacity style={styles.rowAction} onPress={() => remove(category)} accessibilityRole="button" accessibilityLabel={`删除分类 ${category.name}`}><Text style={styles.deleteText}>删除</Text></TouchableOpacity>
          </>}
        </View>)}
        {!categories.some(category => category.type === type) ? <Text style={styles.hint}>还没有分类，点击上方按钮添加。</Text> : null}
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cardBackground, minHeight: 0 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.primaryYellow, paddingHorizontal: Layout.page },
  title: { ...Typography.title, color: Colors.textDark },
  headerAction: { minWidth: 48, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  actionText: { ...Typography.bodyStrong, color: Colors.textDark },
  tabs: { flexDirection: 'row', margin: Layout.page, padding: 3, borderRadius: Layout.controlRadius, backgroundColor: Colors.background },
  tab: { flex: 1, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Layout.controlRadius },
  scroll: { flex: 1 }, content: { paddingHorizontal: Layout.page, paddingBottom: 24 },
  primaryButton: { flexDirection: 'row', gap: 6, minHeight: Layout.touch, borderRadius: Layout.controlRadius, backgroundColor: Colors.primaryYellow, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  listHint: { ...Typography.caption, color: Colors.textSecondary, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight },
  categoryName: { ...Typography.body, flex: 1, color: Colors.textDark },
  rowAction: { minWidth: Layout.touch, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  editText: { ...Typography.body, color: Colors.textRegular }, deleteText: { ...Typography.body, color: '#B42318' },
  label: { ...Typography.bodyStrong, color: Colors.textRegular, marginTop: 16, marginBottom: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: { width: 48, height: 48, borderRadius: Layout.controlRadius, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, borderWidth: 2, borderColor: 'transparent' },
  colorChoice: { width: Layout.touch, height: Layout.touch, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  colorSelected: { borderWidth: 3, borderColor: Colors.textDark },
  hint: { ...Typography.caption, color: Colors.textSecondary, padding: Layout.page },
  error: { ...Typography.caption, color: '#B42318', paddingHorizontal: Layout.page, paddingVertical: 8 },
});
