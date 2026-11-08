import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IconSizes, Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { BottomBarFrame } from './BottomBarFrame';

const TAB_BAR_HEIGHT = 70;

export type TabType = 'home' | 'charts' | 'books' | 'settings';

interface TabBarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

const NAV_ITEMS = [
  { key: 'home', label: '明细', icon: 'document-text-outline', activeIcon: 'document-text-outline' },
  { key: 'charts', label: '图表', icon: 'pie-chart-outline', activeIcon: 'pie-chart-outline' },
  { key: 'add', label: '记账' },
  { key: 'books', label: '账本', icon: 'wallet-outline', activeIcon: 'wallet-outline' },
  { key: 'settings', label: '我的', icon: 'person-outline', activeIcon: 'person-outline' },
] as const;

export const TabBar: React.FC<TabBarProps> = ({ activeTab, onTabChange }) => {
  const { openAddModal, triggerHaptic, preferences } = useBookkeeping();

  const handleTabPress = (tab: TabType) => {
    triggerHaptic('selection');
    onTabChange(tab);
  };

  return (
    <BottomBarFrame style={styles.wrapper} contentHeight={TAB_BAR_HEIGHT}>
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
                <View style={[styles.addCircle, { backgroundColor: preferences.accent }]} testID="add-transaction-circle">
                  <Ionicons name="add" size={IconSizes.category} color={Colors.textDark} />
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
              aria-selected={selected}
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}
            >
              <View style={styles.iconSlot} testID={`tab-icon-${item.key}`}>
                <Ionicons
                  name={selected ? item.activeIcon : item.icon}
                  size={IconSizes.navigation}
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
    </BottomBarFrame>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flexShrink: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#ECEEF1',
    paddingBottom: 0,
    backgroundColor: '#FFFFFF',
    zIndex: 10,
  },
  container: {
    flexDirection: 'row',
    // Include the raised circle in the touch bounds on native platforms.
    height: TAB_BAR_HEIGHT,
  },
  item: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
    gap: 2,
  },
  iconSlot: {
    height: 50,
    width: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  activeLabel: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  addCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Colors.primaryYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLabel: {
    color: Colors.textDark,
    fontWeight: '500',
  },
});
