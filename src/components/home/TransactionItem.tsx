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
  );
};

const styles = StyleSheet.create({
  container: {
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
