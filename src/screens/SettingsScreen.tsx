import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  SafeAreaView,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import * as db from '../database/db';
import { BudgetModal } from '../components/home/BudgetModal';

export const SettingsScreen: React.FC = () => {
  const { budget, refreshData, triggerHaptic } = useBookkeeping();
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);

  const handleExportCSV = async () => {
    try {
      triggerHaptic('impact');
      const csvData = db.exportToCSV();
      const filename = `shark_bookkeeping_${Date.now()}.csv`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, csvData, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          dialogTitle: '导出账单 (CSV表格)',
          UTI: 'public.comma-separated-values-text',
        });
      } else {
        Alert.alert('提示', `已生成文件保存在: ${fileUri}`);
      }
    } catch (e: any) {
      Alert.alert('导出失败', e?.message || '未知错误');
    }
  };

  const handleExportJSON = async () => {
    try {
      triggerHaptic('impact');
      const jsonData = db.exportToJSON();
      const filename = `shark_bookkeeping_backup_${Date.now()}.json`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, jsonData, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: '备份记账数据 (JSON备份)',
          UTI: 'public.json',
        });
      } else {
        Alert.alert('提示', `备份文件已生成: ${fileUri}`);
      }
    } catch (e: any) {
      Alert.alert('备份失败', e?.message || '未知错误');
    }
  };

  const handleClearAll = () => {
    triggerHaptic('warning');
    Alert.alert(
      '清空数据警告',
      '确定要清空手机本地所有的记账明细吗？此操作无法撤销！建议先导出备份。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确定清空',
          style: 'destructive',
          onPress: () => {
            db.clearAllData();
            refreshData();
            triggerHaptic('warning');
            Alert.alert('成功', '所有本地账单数据已清空。');
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <SafeAreaView style={styles.safeArea}>
          <Text style={styles.headerTitle}>我的 / 设置</Text>
        </SafeAreaView>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile / Badge Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <Ionicons name="fish-outline" size={32} color={Colors.textDark} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>鲨鱼本地记账</Text>
            <View style={styles.badgeRow}>
              <View style={styles.badge}>
                <Ionicons name="shield-checkmark" size={12} color="#008000" />
                <Text style={styles.badgeText}>100% 本地离线沙盒</Text>
              </View>
              <View style={[styles.badge, styles.badgeYellow]}>
                <Text style={styles.badgeYellowText}>iPhone 17 专属优化</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Section: 基础配置 */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>预算与设置</Text>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={() => setIsBudgetModalVisible(true)}
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FFF9DB' }]}>
                <Ionicons name="wallet-outline" size={18} color="#D4A017" />
              </View>
              <Text style={styles.menuLabel}>每月预算额度</Text>
            </View>
            <View style={styles.menuRight}>
              <Text style={styles.menuValue}>¥{budget.toFixed(2)}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textPlaceholder} />
            </View>
          </TouchableOpacity>
        </View>

        {/* Section: 数据管理 (核心本地能力) */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>数据管理与备份 (纯本地)</Text>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handleExportCSV}
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#E8F5E9' }]}>
                <Ionicons name="document-text-outline" size={18} color={Colors.incomeGreen} />
              </View>
              <View>
                <Text style={styles.menuLabel}>导出为 CSV 账单表格</Text>
                <Text style={styles.menuSubLabel}>支持 Excel、Numbers 随时查看分析</Text>
              </View>
            </View>
            <Ionicons name="share-outline" size={18} color={Colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handleExportJSON}
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#E1F5FE' }]}>
                <Ionicons name="cloud-download-outline" size={18} color={Colors.blueAccent} />
              </View>
              <View>
                <Text style={styles.menuLabel}>备份完整数据 (JSON)</Text>
                <Text style={styles.menuSubLabel}>用于换机或安全归档</Text>
              </View>
            </View>
            <Ionicons name="share-outline" size={18} color={Colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuRow, { borderBottomWidth: 0 }]}
            activeOpacity={0.7}
            onPress={handleClearAll}
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FFEBEE' }]}>
                <Ionicons name="trash-outline" size={18} color={Colors.dangerRed} />
              </View>
              <Text style={[styles.menuLabel, { color: Colors.dangerRed }]}>
                清空本地账单数据
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textPlaceholder} />
          </TouchableOpacity>
        </View>

        {/* Section: 隐私与关于 */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>关于本应用</Text>
          <View style={styles.aboutContent}>
            <Text style={styles.aboutText}>
              • 采用 SQLite 数据库存储在 iPhone 独立沙盒内。{'\n'}
              • 零后台服务器通信、零网络收集、零广告弹窗。{'\n'}
              • 自由离线记账，您的消费明细属于您自己。
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Budget Modal */}
      <BudgetModal
        visible={isBudgetModalVisible}
        onClose={() => setIsBudgetModalVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    backgroundColor: Colors.primaryYellow,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  safeArea: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textDark,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 14,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginHorizontal: 16,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.primaryYellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textDark,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
    flexWrap: 'wrap',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    paddingVertical: 3,
    paddingHorizontal: 6,
    gap: 3,
  },
  badgeText: {
    fontSize: 10,
    color: '#008000',
    fontWeight: '600',
  },
  badgeYellow: {
    backgroundColor: '#FFF9DB',
  },
  badgeYellowText: {
    fontSize: 10,
    color: '#D4A017',
    fontWeight: '600',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textRegular,
    marginBottom: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  menuIconBg: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: Colors.textDark,
  },
  menuSubLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },
  menuRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  menuValue: {
    fontSize: 14,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  aboutContent: {
    paddingVertical: 4,
  },
  aboutText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 22,
  },
});
