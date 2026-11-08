import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../common/AppDialog';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Transaction } from '../../types';
import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import { SwipeableRow } from './SwipeableRow';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface TransactionItemProps {
  transaction: Transaction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const TransactionItem: React.FC<TransactionItemProps> = ({ transaction, open, onOpenChange }) => {
  const {
    openAddModal,
    removeTransaction,
    undoRemoveTransaction,
    saveTemplateFromTransaction,
    triggerHaptic, money,
  } = useBookkeeping();
  const [detailOpen, setDetailOpen] = useState(false);

  const handleDelete = () => {
    onOpenChange(false);
    Alert.alert('确认删除', `删除“${transaction.remark || transaction.categoryName}” ¥${money(transaction.amount)}？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => {
        try {
          removeTransaction(transaction.id);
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
  const handlePress = () => {
    onOpenChange(false);
    triggerHaptic('impact');
    setDetailOpen(true);
  };

  const isExpense = transaction.type === 'expense';
  const amountStr = isExpense
    ? `-${money(transaction.amount)}`
    : `+${money(transaction.amount)}`;

  return (
    <><SwipeableRow open={open} onOpenChange={onOpenChange} actions={<>
      <TouchableOpacity style={[styles.swipeAction, styles.deleteAction]} onPress={handleDelete} accessibilityRole="button" accessibilityLabel={`删除账单 ${transaction.remark || transaction.categoryName}`}>
        <Ionicons name="trash-outline" size={IconSizes.control} color={Colors.cardBackground} /><Text style={[styles.actionText, { color: Colors.cardBackground }]}>删除</Text>
      </TouchableOpacity>
    </>}>
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.65}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityHint="左滑可删除，点按查看全部操作"
      accessibilityLabel={`账单 ${transaction.remark || transaction.categoryName} ${money(transaction.amount)} 元`}
    >
      {/* Icon Circle */}
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: Colors.background },
        ]}
      >
        <Ionicons
          name={(transaction.categoryIcon || 'pricetag-outline') as any}
          size={IconSizes.control}
          color={isExpense ? Colors.textRegular : Colors.incomeGreen}
        />
      </View>

      {/* Info: Name & Remark */}
      <View style={styles.infoCol}>
        <Text style={styles.nameText} numberOfLines={1}>
          {transaction.remark ? transaction.remark : transaction.categoryName}
        </Text>
        {transaction.remark ? <Text style={styles.categoryText} numberOfLines={1}>{transaction.categoryName}</Text> : null}
        {transaction.tags?.length ? <Text style={{ color: Colors.textMuted, ...Typography.caption, marginTop: 3 }} numberOfLines={1}>{transaction.tags.map(tag => '#' + tag).join('  ')}</Text> : null}
      </View>

      {/* Amount */}
      <Text
        style={[
          styles.amountText,
          isExpense ? styles.expenseText : styles.incomeText,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {amountStr}
      </Text>
    </TouchableOpacity>
    </SwipeableRow>
    {detailOpen ? <TransactionDetailsModal transaction={transaction}
      onClose={() => setDetailOpen(false)}
      onEdit={() => { setDetailOpen(false); openAddModal(transaction); }}
      onDelete={() => { setDetailOpen(false); handleDelete(); }}
      onSaveTemplate={() => {
        setDetailOpen(false);
        try {
          saveTemplateFromTransaction(transaction);
          Alert.alert('已保存', '以后可以从记账面板的“常用”快速复用。');
        } catch { Alert.alert('保存失败', '常用模板未能保存，请重试。'); }
      }} /> : null}</>
  );
};

const styles = StyleSheet.create({
  swipeAction: { width: 72, alignItems: 'center', justifyContent: 'center', gap: 5 },
  deleteAction: { backgroundColor: Colors.dangerRed },
  actionText: { ...Typography.body, fontWeight: '500', color: Colors.textDark },
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: Layout.page,
    backgroundColor: Colors.cardBackground,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderLight,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
    justifyContent: 'center',
  },
  nameText: {
    ...Typography.body,
    color: Colors.textRegular,
  },
  categoryText: { color: Colors.textSecondary, ...Typography.caption, marginTop: 4 },
  amountText: {
    ...Typography.section,
    fontWeight: '400',
    maxWidth: '48%',
    fontVariant: ['tabular-nums'],
  },
  expenseText: {
    color: Colors.textRegular,
  },
  incomeText: {
    color: Colors.incomeGreen,
  },
});
