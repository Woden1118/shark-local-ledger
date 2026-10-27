import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Keyboard,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { localDateString } from '../../utils/calendar';

interface SharkKeypadProps {
  initialAmount?: number;
  initialRemark?: string;
  date: string; // YYYY-MM-DD
  onOpenDatePicker: () => void;
  onSave: (amount: number, remark: string, date: string) => void;
}

export const SharkKeypad: React.FC<SharkKeypadProps> = ({
  initialAmount,
  initialRemark = '',
  date,
  onOpenDatePicker,
  onSave,
}) => {
  const { triggerHaptic } = useBookkeeping();

  const getTodayStr = () => {
    return localDateString();
  };

  const getYestStr = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return localDateString(d);
  };

  const [remark, setRemark] = useState<string>(initialRemark);
  const [amountError, setAmountError] = useState('');
  const [expression, setExpression] = useState<string>(
    initialAmount && initialAmount > 0 ? initialAmount.toString() : '0'
  );

  // Quick date label
  const getDateLabel = () => {
    const today = getTodayStr();
    const yest = getYestStr();
    if (date === today) return '今天';
    if (date === yest) return '昨天';
    const parts = date.split('-');
    return `${parts[0]}/${parts[1]}/${parts[2]}`;
  };

  // Check if expression has operator
  const hasOperator = expression.includes('+') || (expression.length > 1 && expression.slice(1).includes('-'));

  // Calculate expression value
  const evaluateExpression = (expr: string): number => {
    try {
      // Clean up trailing operators
      let clean = expr.trim();
      if (clean.endsWith('+') || clean.endsWith('-')) {
        clean = clean.slice(0, -1);
      }
      if (!clean) return 0;

      // Safely evaluate simple + and -
      // Tokenize
      const tokens: string[] = [];
      let currentNumber = '';

      for (let i = 0; i < clean.length; i++) {
        const char = clean[i];
        if ((char === '+' || char === '-') && i > 0 && currentNumber !== '') {
          tokens.push(currentNumber);
          tokens.push(char);
          currentNumber = '';
        } else {
          currentNumber += char;
        }
      }
      if (currentNumber !== '') {
        tokens.push(currentNumber);
      }

      if (tokens.length === 0) return 0;
      let total = parseFloat(tokens[0]) || 0;

      for (let i = 1; i < tokens.length; i += 2) {
        const op = tokens[i];
        const nextVal = parseFloat(tokens[i + 1]) || 0;
        if (op === '+') {
          total += nextVal;
        } else if (op === '-') {
          total -= nextVal;
        }
      }

      return Math.max(0, Math.round(total * 100) / 100);
    } catch {
      return 0;
    }
  };

  const handleKeyPress = (key: string) => {
    setAmountError('');
    triggerHaptic('impact');

    if (key === '⌫') {
      if (expression.length <= 1) {
        setExpression('0');
      } else {
        setExpression((prev) => prev.slice(0, -1));
      }
      return;
    }

    if (key === '+' || key === '-') {
      // If already ends with an operator, replace it
      if (expression.endsWith('+') || expression.endsWith('-')) {
        setExpression((prev) => prev.slice(0, -1) + key);
        return;
      }
      // If there's already an active calculation, compute first then append
      if (hasOperator) {
        const result = evaluateExpression(expression);
        if (!Number.isFinite(result) || !Number.isSafeInteger(Math.round(result * 100))) {
          setAmountError('金额过大，请减少金额后重试');
          triggerHaptic('warning');
          return;
        }
        setExpression(result.toString() + key);
        return;
      }
      setExpression((prev) => prev + key);
      return;
    }

    if (key === '.') {
      // Find current active number segment
      const lastPlus = expression.lastIndexOf('+');
      const lastMinus = expression.lastIndexOf('-');
      const splitIdx = Math.max(lastPlus, lastMinus);
      const activeSeg = splitIdx >= 0 ? expression.slice(splitIdx + 1) : expression;

      if (!activeSeg.includes('.')) {
        setExpression((prev) => prev + '.');
      }
      return;
    }

    // Number keys 0 - 9
    const lastPlus = expression.lastIndexOf('+');
    const lastMinus = expression.lastIndexOf('-');
    const splitIdx = Math.max(lastPlus, lastMinus);
    const activeSeg = splitIdx >= 0 ? expression.slice(splitIdx + 1) : expression;

    // Check decimal places limit to 2
    if (activeSeg.includes('.')) {
      const decimals = activeSeg.split('.')[1];
      if (decimals && decimals.length >= 2) {
        return; // already has 2 decimals
      }
    }

    if (expression === '0') {
      setExpression(key);
    } else {
      setExpression((prev) => prev + key);
    }
  };

  const handleCompleteOrEqual = () => {
    if (hasOperator) {
      triggerHaptic('impact');
      const calculated = evaluateExpression(expression);
      if (!Number.isFinite(calculated) || !Number.isSafeInteger(Math.round(calculated * 100))) {
        setAmountError('金额过大，请减少金额后重试');
        triggerHaptic('warning');
        return;
      }
      setExpression(calculated.toString());
    } else {
      const finalAmount = evaluateExpression(expression);
      if (!Number.isFinite(finalAmount) || finalAmount <= 0 || !Number.isSafeInteger(Math.round(finalAmount * 100))) {
        setAmountError('请输入有效且大于 0 的金额');
        triggerHaptic('warning');
        return;
      }
      triggerHaptic('success');
      onSave(finalAmount, remark.trim(), date);
    }
  };

  const openDatePicker = () => {
    triggerHaptic('selection');
    Keyboard.dismiss();
    onOpenDatePicker();
  };

  return (
    <View style={styles.keypadWrapper}>
      {/* Top Bar: Remark input & Display Amount */}
      <View style={styles.topBar}>
        <View style={styles.remarkInputWrapper}>
          <Ionicons name="create-outline" size={16} color={Colors.textSecondary} />
          <TextInput
            style={styles.remarkInput}
            placeholder="添加备注..."
            placeholderTextColor={Colors.textPlaceholder}
            value={remark}
            onChangeText={setRemark}
            maxLength={30}
            accessibilityLabel="备注"
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />
        </View>

        <View style={styles.amountDisplay}>
          <Text style={styles.currencySign}>¥</Text>
          <Text style={styles.amountValueText} numberOfLines={1} adjustsFontSizeToFit>
            {expression}
          </Text>
        </View>
      </View>

      {amountError ? <Text accessibilityRole="alert" style={styles.error}>{amountError}</Text> : null}
      {/* 4x4 Keypad Grid */}
      <View style={styles.keysGrid}>
        {/* Row 1 */}
        <View style={styles.keyRow}>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('7')} accessibilityRole="button" accessibilityLabel="数字 7">
            <Text style={styles.numKeyText}>7</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('8')} accessibilityRole="button" accessibilityLabel="数字 8">
            <Text style={styles.numKeyText}>8</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('9')} accessibilityRole="button" accessibilityLabel="数字 9">
            <Text style={styles.numKeyText}>9</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.keyBtn, styles.dateKeyBtn]} onPress={openDatePicker} accessibilityRole="button" accessibilityLabel={`记账日期 ${date}，打开日历`}>
            <Ionicons name="calendar-outline" size={16} color={Colors.textDark} />
            <Text style={styles.dateKeyText} numberOfLines={1} adjustsFontSizeToFit>{getDateLabel()}</Text>
          </TouchableOpacity>
        </View>

        {/* Row 2 */}
        <View style={styles.keyRow}>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('4')} accessibilityRole="button" accessibilityLabel="数字 4">
            <Text style={styles.numKeyText}>4</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('5')} accessibilityRole="button" accessibilityLabel="数字 5">
            <Text style={styles.numKeyText}>5</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('6')} accessibilityRole="button" accessibilityLabel="数字 6">
            <Text style={styles.numKeyText}>6</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.keyBtn, styles.operatorKeyBtn]} onPress={() => handleKeyPress('+')} accessibilityRole="button" accessibilityLabel="加号">
            <Text style={styles.operatorText}>+</Text>
          </TouchableOpacity>
        </View>

        {/* Row 3 */}
        <View style={styles.keyRow}>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('1')} accessibilityRole="button" accessibilityLabel="数字 1">
            <Text style={styles.numKeyText}>1</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('2')} accessibilityRole="button" accessibilityLabel="数字 2">
            <Text style={styles.numKeyText}>2</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('3')} accessibilityRole="button" accessibilityLabel="数字 3">
            <Text style={styles.numKeyText}>3</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.keyBtn, styles.operatorKeyBtn]} onPress={() => handleKeyPress('-')} accessibilityRole="button" accessibilityLabel="减号">
            <Text style={styles.operatorText}>-</Text>
          </TouchableOpacity>
        </View>

        {/* Row 4 */}
        <View style={styles.keyRow}>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('.')} accessibilityRole="button" accessibilityLabel="小数点">
            <Text style={styles.numKeyText}>.</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('0')} accessibilityRole="button" accessibilityLabel="数字 0">
            <Text style={styles.numKeyText}>0</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.keyBtn} onPress={() => handleKeyPress('⌫')} accessibilityRole="button" accessibilityLabel="删除一位">
            <Ionicons name="backspace-outline" size={24} color={Colors.textDark} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.keyBtn, styles.actionDoneBtn]}
            onPress={handleCompleteOrEqual}
            accessibilityRole="button"
            accessibilityLabel={hasOperator ? '计算结果' : '保存账单'}
          >
            <Text style={styles.actionDoneText}>
              {hasOperator ? '=' : '完成'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  error: { color: '#B42318', paddingHorizontal: 16, paddingVertical: 4, fontSize: 13 },
  keypadWrapper: {
    flexShrink: 0,
    backgroundColor: '#F8F9FA',
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEEEEE',
  },
  remarkInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: 12,
  },
  remarkInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    color: Colors.textDark,
    marginLeft: 6,
    paddingVertical: 4,
  },
  amountDisplay: {
    flexDirection: 'row',
    alignItems: 'baseline',
    maxWidth: '55%',
    minWidth: 0,
  },
  currencySign: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textDark,
    marginRight: 4,
  },
  amountValueText: {
    flexShrink: 1,
    fontSize: 26,
    fontWeight: '800',
    color: Colors.textDark,
  },
  keysGrid: {
    padding: 8,
    gap: 6,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 6,
  },
  keyBtn: {
    flex: 1,
    height: 54,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 1,
    elevation: 1,
  },
  numKeyText: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.textDark,
  },
  dateKeyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0F2F5',
  },
  dateKeyText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textDark,
  },
  operatorKeyBtn: {
    backgroundColor: '#F0F2F5',
  },
  operatorText: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.textDark,
  },
  actionDoneBtn: {
    backgroundColor: Colors.primaryYellow,
  },
  actionDoneText: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.textDark,
  },
});
