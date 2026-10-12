import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../common/AppDialog';
import { Ionicons } from '@expo/vector-icons';
import { Transaction } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface TransactionItemProps {
  transaction: Transaction;
}

export const TransactionItem: React.FC<TransactionItemProps> = ({ transaction }) => {
  const {
    openAddModal,
    removeTransaction,
    undoRemoveTransaction,
    saveTemplateFromTransaction,
    triggerHaptic,
  } = useBookkeeping();

  const handlePress = () => {
    triggerHaptic('impact');
    Alert.alert(
      '账单详情',
      `${transaction.categoryName}  ${transaction.remark ? `(${transaction.remark})` : ''}\n金额: ¥${transaction.amount.toFixed(2)}\n日期: ${transaction.date}`,
      [
        {
          text: '编辑',
          onPress: () => openAddModal(transaction),
        },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            Alert.alert('确认删除', '确定要删除这笔账单吗？', [
              { text: '取消', style: 'cancel' },
              {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                  removeTransaction(transaction.id);
                  Alert.alert('已删除', '这笔账单已删除', [
                    { text: '知道了', style: 'cancel' },
                    { text: '撤销', onPress: undoRemoveTransaction },
                  ]);
                },
              },
            ]);
          },
        },
        {
          text: '存为常用',
          onPress: () => {
            saveTemplateFromTransaction(transaction);
            Alert.alert('已保存', '以后可以从常用模板快速记账。');
          },
        },
        { text: '取消', style: 'cancel' },
      ]
    );
  };

  const isExpense = transaction.type === 'expense';
  const amountStr = isExpense
    ? `-${transaction.amount.toFixed(2)}`
    : `+${transaction.amount.toFixed(2)}`;

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.65}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`账单 ${transaction.remark || transaction.categoryName} ${transaction.amount.toFixed(2)} 元`}
    >
      {/* Icon Circle */}
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: isExpense ? '#FFF9DB' : '#E8F5E9' },
        ]}
      >
        <Ionicons
          name={(transaction.categoryIcon || 'pricetag-outline') as any}
          size={20}
          color={isExpense ? '#D4A017' : Colors.incomeGreen}
        />
      </View>

      {/* Info: Name & Remark */}
      <View style={styles.infoCol}>
        <Text style={styles.nameText}>
          {transaction.remark ? transaction.remark : transaction.categoryName}
        </Text>
        {transaction.remark ? (
          <Text style={styles.categorySubText}>{transaction.categoryName}</Text>
        ) : null}
      </View>

      {/* Amount */}
      <Text
        style={[
          styles.amountText,
          isExpense ? styles.expenseText : styles.incomeText,
        ]}
      >
        {amountStr}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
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
    justifyContent: 'center',
  },
  nameText: {
    fontSize: 16,
    fontWeight: '500',
    color: Colors.textDark,
  },
  categorySubText: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  amountText: {
    fontSize: 17,
    fontWeight: '600',
  },
  expenseText: {
    color: Colors.textDark,
  },
  incomeText: {
    color: Colors.incomeGreen,
  },
});
