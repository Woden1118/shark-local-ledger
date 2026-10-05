import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

export type TabType = 'home' | 'charts' | 'settings';

interface TabBarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

export const TabBar: React.FC<TabBarProps> = ({ activeTab, onTabChange }) => {
  const { openAddModal, triggerHaptic } = useBookkeeping();

  const handleTabPress = (tab: TabType) => {
    triggerHaptic('selection');
    onTabChange(tab);
  };

  return (
    <View style={styles.tabBarWrapper}>
      <SafeAreaView style={styles.tabBarSafeArea}>
        <View style={styles.tabContainer}>
          {/* 1. 明细 */}
          <TouchableOpacity
            style={styles.tabItem}
            activeOpacity={0.7}
            onPress={() => handleTabPress('home')}
          >
            <Ionicons
              name={activeTab === 'home' ? 'document-text' : 'document-text-outline'}
              size={22}
              color={activeTab === 'home' ? Colors.textDark : Colors.textSecondary}
            />
            <Text
              style={[
                styles.tabLabel,
                activeTab === 'home' && styles.tabLabelActive,
              ]}
            >
              明细
            </Text>
          </TouchableOpacity>

          {/* 2. 图表 */}
          <TouchableOpacity
            style={styles.tabItem}
            activeOpacity={0.7}
            onPress={() => handleTabPress('charts')}
          >
            <Ionicons
              name={activeTab === 'charts' ? 'pie-chart' : 'pie-chart-outline'}
              size={22}
              color={activeTab === 'charts' ? Colors.textDark : Colors.textSecondary}
            />
            <Text
              style={[
                styles.tabLabel,
                activeTab === 'charts' && styles.tabLabelActive,
              ]}
            >
              图表
            </Text>
          </TouchableOpacity>

          {/* 3. 记账 (Big Protruding Center Button) */}
          <View style={styles.centerBtnPlaceholder}>
            <TouchableOpacity
              style={styles.floatingAddBtn}
              activeOpacity={0.85}
              onPress={() => openAddModal()}
            >
              <View style={styles.floatingAddInner}>
                <Ionicons name="add" size={32} color={Colors.textDark} />
              </View>
              <Text style={styles.centerBtnLabel}>记账</Text>
            </TouchableOpacity>
          </View>

          {/* 4. 我的/设置 */}
          <TouchableOpacity
            style={styles.tabItem}
            activeOpacity={0.7}
            onPress={() => handleTabPress('settings')}
          >
            <Ionicons
              name={activeTab === 'settings' ? 'person' : 'person-outline'}
              size={22}
              color={activeTab === 'settings' ? Colors.textDark : Colors.textSecondary}
            />
            <Text
              style={[
                styles.tabLabel,
                activeTab === 'settings' && styles.tabLabelActive,
              ]}
            >
              我的
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  tabBarWrapper: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  tabBarSafeArea: {
    paddingBottom: Platform.OS === 'ios' ? 0 : 8,
  },
  tabContainer: {
    flexDirection: 'row',
    height: 56,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  tabLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 3,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: Colors.textDark,
    fontWeight: '700',
  },
  centerBtnPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  floatingAddBtn: {
    position: 'absolute',
    top: -20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingAddInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primaryYellow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#F5B800',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 6,
  },
  centerBtnLabel: {
    fontSize: 10,
    color: Colors.textDark,
    marginTop: 2,
    fontWeight: '600',
  },
});
