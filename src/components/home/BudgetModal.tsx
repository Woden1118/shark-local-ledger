import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface BudgetModalProps {
  visible: boolean;
  onClose: () => void;
}

export const BudgetModal: React.FC<BudgetModalProps> = ({ visible, onClose }) => {
  const { currentYear, currentMonth, budget, updateBudget, monthlySummary, money, preferences } = useBookkeeping();
  const [error, setError] = useState('');
  const [val, setVal] = useState<string>(budget.toString());

  // A budget is stored per month. Refresh the field every time the sheet opens
  // so switching months never shows the previous month's amount.
  useEffect(() => {
    if (!visible) return;
    const timeout = setTimeout(() => setVal(budget > 0 ? budget.toString() : ''), 0);
    return () => clearTimeout(timeout);
  }, [visible, budget]);

  const handleSave = () => {
    if (!/^\d+(\.\d{1,2})?$/.test(val.trim()) || Number(val) > 99999999.99) { setError('请输入有效预算金额，最多两位小数；填写 0 可取消预算'); return; }
    try { updateBudget(Number(val)); setError(''); onClose(); }
    catch { setError('预算未能保存，请重试'); }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.keyboardView}
          >
            <TouchableWithoutFeedback>
              <View style={styles.card}>
                <Text style={styles.title}>
                  设置 {currentYear}年{currentMonth}月 预算
                </Text>

                <Text style={styles.subInfo}>
                  本月当前已支出: ¥{money(monthlySummary.totalExpense)}
                </Text>

                <View style={styles.inputContainer}>
                  <Text style={styles.currencySymbol}>¥</Text>
                  <TextInput
                    style={styles.input}
                    value={val}
                    onChangeText={setVal}
                    keyboardType="numeric"
                    placeholder="请输入预算金额"
                    placeholderTextColor={Colors.textPlaceholder}
                    autoFocus
                    accessibilityLabel="本月预算金额"
                    returnKeyType="done"
                  />
                </View>

                {error ? <Text style={{ color: '#B42318', fontSize: 12, marginBottom: 8 }} accessibilityRole="alert">{error}</Text> : null}
                <View style={styles.btnRow}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                    <Text style={styles.cancelText}>取消</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.saveBtn, { backgroundColor: preferences.accent }]} onPress={handleSave} accessibilityRole="button" accessibilityLabel="保存月度预算">
                    <Text style={styles.saveText}>保存</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  keyboardView: {
    width: '100%',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textDark,
    textAlign: 'center',
  },
  subInfo: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: Colors.primaryYellow,
    marginTop: 20,
    paddingBottom: 8,
  },
  currencySymbol: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.textDark,
    marginRight: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 24,
    fontWeight: '700',
    color: Colors.textDark,
  },
  btnRow: {
    flexDirection: 'row',
    marginTop: 24,
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F2F3F5',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primaryYellow,
    alignItems: 'center',
  },
  saveText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textDark,
  },
});
