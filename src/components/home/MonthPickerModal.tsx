import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface MonthPickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export const MonthPickerModal: React.FC<MonthPickerModalProps> = ({ visible, onClose }) => {
  const { currentYear, currentMonth, setCurrentYearMonth, triggerHaptic } = useBookkeeping();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  useEffect(() => {
    if (!visible) return;
    const timeout = setTimeout(() => setSelectedYear(currentYear), 0);
    return () => clearTimeout(timeout);
  }, [visible, currentYear]);

  const months = Array.from({ length: 12 }, (_, i) => i + 1);

  const handleSelectMonth = (m: number) => {
    triggerHaptic('selection');
    setCurrentYearMonth(selectedYear, m);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.card}>
              {/* Year Navigation Bar */}
              <View style={styles.yearRow}>
                <TouchableOpacity
                  style={styles.arrowBtn}
                  onPress={() => setSelectedYear((y) => Math.max(1, y - 1))}
                  accessibilityRole="button"
                  accessibilityLabel="上一年"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="chevron-back" size={IconSizes.control} color={Colors.textDark} />
                </TouchableOpacity>

                <Text style={styles.yearText}>{selectedYear} 年</Text>

                <TouchableOpacity
                  style={styles.arrowBtn}
                  onPress={() => setSelectedYear((y) => Math.min(9999, y + 1))}
                  accessibilityRole="button"
                  accessibilityLabel="下一年"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="chevron-forward" size={IconSizes.control} color={Colors.textDark} />
                </TouchableOpacity>
              </View>

              {/* Month Grid (4x3) */}
              <View style={styles.monthGrid}>
                {months.map((m) => {
                  const isSelected = selectedYear === currentYear && m === currentMonth;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.monthItem, isSelected && styles.monthItemActive]}
                      onPress={() => handleSelectMonth(m)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`${selectedYear}年${m}月`}
                    >
                      <Text style={[styles.monthText, isSelected && styles.monthTextActive]}>
                        {m} 月
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="关闭月份选择"
              >
                <Text style={styles.cancelText}>关闭</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: Layout.page },
  card: { width: '100%', maxWidth: 420, backgroundColor: Colors.cardBackground, borderRadius: Layout.cardRadius, padding: Layout.page },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  arrowBtn: { minWidth: Layout.touch, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  yearText: { ...Typography.title, color: Colors.textDark },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  monthItem: { width: '22%', minHeight: Layout.touch, borderRadius: Layout.controlRadius, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  monthItemActive: { backgroundColor: Colors.primaryYellow },
  monthText: { ...Typography.body, color: Colors.textRegular },
  monthTextActive: { color: Colors.textDark, fontWeight: '500' },
  cancelBtn: { marginTop: 16, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  cancelText: { ...Typography.body, color: Colors.textSecondary },
});
