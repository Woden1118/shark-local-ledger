import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../common/AppDialog';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Transaction } from '../../types';
import { Colors } from '../../constants/theme';
import { SwipeableRow } from './SwipeableRow';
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
    Alert.alert('账单详情', `${transaction.categoryName}  ${transaction.remark ? `(${transaction.remark})` : ''}\n金额: ¥${money(transaction.amount)}\n日期: ${transaction.date}`, [
      { text: '编辑', onPress: () => openAddModal(transaction) },
      { text: '删除', style: 'destructive', onPress: handleDelete },
      { text: '存为常用', onPress: () => {
        try {
          saveTemplateFromTransaction(transaction);
          Alert.alert('已保存', '以后可以从记账面板的“常用”快速复用。');
        } catch { Alert.alert('保存失败', '常用模板未能保存，请重试。'); }
      } },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const isExpense = transaction.type === 'expense';
  const amountStr = isExpense
    ? `-${money(transaction.amount)}`
    : `+${money(transaction.amount)}`;

  return (
    <SwipeableRow open={open} onOpenChange={onOpenChange} actions={<>
      <TouchableOpacity style={[styles.swipeAction, styles.deleteAction]} onPress={handleDelete} accessibilityRole="button" accessibilityLabel={`删除账单 ${transaction.remark || transaction.categoryName}`}>
        <Ionicons name="trash-outline" size={20} color="#FFFFFF" /><Text style={[styles.actionText, { color: '#FFFFFF' }]}>删除</Text>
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
          { backgroundColor: isExpense ? '#F5F5F5' : '#EFF8F3' },
        ]}
      >
        <Ionicons
          name={(transaction.categoryIcon || 'pricetag-outline') as any}
          size={23}
          color={isExpense ? '#D4A017' : Colors.incomeGreen}
        />
      </View>

      {/* Info: Name & Remark */}
      <View style={styles.infoCol}>
        <Text style={styles.nameText} numberOfLines={1}>
          {transaction.remark ? transaction.remark : transaction.categoryName}
        </Text>
        {transaction.tags?.length ? <Text style={{ color: '#A7A7A7', fontSize: 11, marginTop: 3 }} numberOfLines={1}>{transaction.tags.map(tag => '#' + tag).join('  ')}</Text> : null}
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
  );
};

const styles = StyleSheet.create({
  swipeAction: { width: 72, alignItems: 'center', justifyContent: 'center', gap: 5 },
  deleteAction: { backgroundColor: Colors.dangerRed },
  actionText: { fontSize: 13, fontWeight: '600', color: Colors.textDark },
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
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
    fontSize: 16,
    fontWeight: '400',
    color: '#555555',
  },
  amountText: {
    fontSize: 17,
    fontWeight: '400',
    maxWidth: '48%',
    fontVariant: ['tabular-nums'],
  },
  expenseText: {
    color: '#555555',
  },
  incomeText: {
    color: Colors.incomeGreen,
  },
});
