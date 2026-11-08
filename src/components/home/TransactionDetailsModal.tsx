import React, { useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Transaction } from '../../types';
import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface Props {
  transaction: Transaction;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSaveTemplate: () => void;
}

export function TransactionDetailsModal({ transaction, onClose, onEdit, onDelete, onSaveTemplate }: Props) {
  const [visible, setVisible] = useState(true);
  const pendingAction = useRef<(() => void) | null>(null);
  const finish = (action = onClose) => {
    if (pendingAction.current) return;
    pendingAction.current = action;
    setVisible(false);
    // Wait for iOS to dismiss this presentation before opening the edit modal.
    if (Platform.OS !== 'ios') action();
  };
  const { money, books, activeBookId, preferences } = useBookkeeping();
  const insets = useSafeAreaInsets();
  const isExpense = transaction.type === 'expense';
  const book = books.find(item => item.id === (transaction.bookId || activeBookId));

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={() => finish()} onDismiss={() => pendingAction.current?.()}>
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.overlay}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => finish()} accessible={false} />
      <View style={styles.sheet} accessibilityViewIsModal testID="transaction-details-sheet">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">账单详情</Text>
          <TouchableOpacity style={styles.close} onPress={() => finish()} accessibilityRole="button" accessibilityLabel="关闭账单详情">
            <Ionicons name="close-outline" size={IconSizes.control} color={Colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
          <View style={styles.summary}>
            <View style={[styles.icon, { backgroundColor: isExpense ? Colors.primaryYellowLight : Colors.background }]}>
              <Ionicons name={(transaction.categoryIcon || 'pricetag-outline') as keyof typeof Ionicons.glyphMap} size={IconSizes.category} color={isExpense ? Colors.textRegular : Colors.incomeGreen} />
            </View>
            <Text style={styles.type}>{isExpense ? '支出' : '收入'}</Text>
            <Text style={[styles.amount, !isExpense && styles.income]} numberOfLines={1} adjustsFontSizeToFit testID="transaction-detail-amount">
              {isExpense ? '−' : '+'}¥{money(transaction.amount)}
            </Text>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>分类</Text><Text style={styles.value} selectable>{transaction.categoryName}</Text>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>日期</Text><Text style={styles.value} selectable>{transaction.date}</Text>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>账本</Text><Text style={styles.value} selectable>{book?.name || '日常账本'}</Text>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>备注</Text><Text style={[styles.value, !transaction.remark && styles.placeholder]} selectable>{transaction.remark || '未填写'}</Text>
          </View>
          {transaction.tags?.length ? <View style={styles.field}>
            <Text style={styles.label}>标签</Text>
            <View style={styles.tags}>{transaction.tags.map(tag => <View key={tag} style={styles.tag}><Text style={styles.tagText} selectable>#{tag}</Text></View>)}</View>
          </View> : null}
        </ScrollView>
        <View style={[styles.actions, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <TouchableOpacity style={[styles.edit, { backgroundColor: preferences.accent }]} onPress={() => finish(onEdit)} accessibilityRole="button" accessibilityLabel="编辑账单">
            <Ionicons name="create-outline" size={IconSizes.control} color={Colors.textDark} /><Text style={styles.editText}>编辑账单</Text>
          </TouchableOpacity>
          <View style={styles.secondaryActions}>
            <TouchableOpacity style={styles.secondary} onPress={() => finish(onSaveTemplate)} accessibilityRole="button" accessibilityLabel="账单存为常用">
              <Ionicons name="star-outline" size={IconSizes.control} color={Colors.textRegular} /><Text style={styles.secondaryText}>存为常用</Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity style={styles.secondary} onPress={() => finish(onDelete)} accessibilityRole="button" accessibilityLabel="删除这笔账单">
              <Ionicons name="trash-outline" size={IconSizes.control} color={Colors.dangerRed} /><Text style={[styles.secondaryText, styles.danger]}>删除账单</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(27,29,33,0.36)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '100%', backgroundColor: Colors.cardBackground, borderTopLeftRadius: Layout.cardRadius, borderTopRightRadius: Layout.cardRadius, overflow: 'hidden' },
  header: { minHeight: 56, paddingLeft: Layout.page, paddingRight: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight },
  title: { ...Typography.title, color: Colors.textDark },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 }, body: { paddingHorizontal: Layout.page, paddingBottom: 12 },
  summary: { alignItems: 'center', paddingTop: 20, paddingBottom: 24 },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  type: { ...Typography.body, color: Colors.textSecondary },
  amount: { width: '100%', textAlign: 'center', ...Typography.amount, color: Colors.expenseDark },
  income: { color: Colors.incomeGreen },
  field: { minHeight: 48, paddingVertical: 12, flexDirection: 'row', alignItems: 'flex-start', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderLight, gap: 16 },
  label: { width: 36, ...Typography.body, lineHeight: 22, color: Colors.textSecondary },
  value: { flex: 1, minWidth: 0, textAlign: 'right', ...Typography.body, lineHeight: 22, color: Colors.textRegular },
  placeholder: { color: Colors.textMuted },
  tags: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 },
  tag: { backgroundColor: Colors.background, borderRadius: Layout.controlRadius, paddingHorizontal: 8, paddingVertical: 3, maxWidth: '100%' }, tagText: { color: Colors.textRegular, ...Typography.caption, lineHeight: 18 },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderLight, paddingTop: 12, paddingHorizontal: Layout.page },
  edit: { minHeight: 48, borderRadius: Layout.controlRadius, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  editText: { color: Colors.textDark, ...Typography.section, fontWeight: '500' },
  secondaryActions: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  secondary: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  secondaryText: { ...Typography.body, color: Colors.textRegular }, danger: { color: Colors.dangerRed },
  divider: { width: StyleSheet.hairlineWidth, height: 18, backgroundColor: Colors.borderRegular },
});
