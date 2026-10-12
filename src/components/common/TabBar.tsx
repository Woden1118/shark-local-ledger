import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

export type TabType = 'home' | 'charts' | 'books' | 'settings';

interface TabBarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

const NAV_ITEMS = [
  { key: 'home', label: '明细', icon: 'document-text-outline', activeIcon: 'document-text' },
  { key: 'charts', label: '图表', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  { key: 'add', label: '记账' },
  { key: 'books', label: '账本', icon: 'wallet-outline', activeIcon: 'wallet' },
  { key: 'settings', label: '我的', icon: 'person-outline', activeIcon: 'person' },
] as const;

export const TabBar: React.FC<TabBarProps> = ({ activeTab, onTabChange }) => {
  const { openAddModal, triggerHaptic } = useBookkeeping();

  const handleTabPress = (tab: TabType) => {
    triggerHaptic('selection');
    onTabChange(tab);
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.wrapper}>
      <View style={styles.surface} pointerEvents="none" />
      <View style={styles.container} testID="bottom-tab-bar">
        {NAV_ITEMS.map((item) => {
          if (item.key === 'add') {
            return (
              <TouchableOpacity
                key={item.key}
                testID="add-transaction-button"
                style={styles.item}
                activeOpacity={0.8}
                onPress={() => openAddModal()}
                accessibilityRole="button"
                accessibilityLabel="记一笔"
                accessibilityHint="打开记账面板"
              >
                <View style={styles.addCircle} testID="add-transaction-circle">
                  <Ionicons name="add" size={30} color={Colors.textDark} />
                </View>
                <Text
                  testID="tab-label-add"
                  style={[styles.label, styles.addLabel]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          }

          const selected = activeTab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              testID={`tab-${item.key}`}
              style={styles.item}
              activeOpacity={0.7}
              onPress={() => handleTabPress(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}
            >
              <View style={styles.iconSlot} testID={`tab-icon-${item.key}`}>
                <Ionicons
                  name={selected ? item.activeIcon : item.icon}
                  size={23}
                  color={selected ? Colors.textDark : Colors.textSecondary}
                />
              </View>
              <Text
                testID={`tab-label-${item.key}`}
                style={[styles.label, selected && styles.activeLabel]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    paddingBottom: 6,
    zIndex: 10,
  },
  surface: {
    position: 'absolute',
    top: 18,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.cardBackground,
    borderTopWidth: 1,
    borderTopColor: '#ECEEF1',
    shadowColor: '#20242C',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.035,
    shadowRadius: 10,
    elevation: 8,
  },
  container: {
    flexDirection: 'row',
    // Include the raised circle in the touch bounds on native platforms.
    height: 80,
  },
  item: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 6,
    gap: 4,
  },
  iconSlot: {
    height: 26,
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  activeLabel: {
    color: Colors.textDark,
    fontWeight: '700',
  },
  addCircle: {
    position: 'absolute',
    top: 0,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primaryYellow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: Colors.cardBackground,
    shadowColor: '#CFA911',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 5,
  },
  addLabel: {
    color: Colors.textDark,
    fontWeight: '600',
  },
});
