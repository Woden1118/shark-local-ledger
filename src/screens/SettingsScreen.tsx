import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert } from '../components/common/AppDialog';
import { exportTextFile } from '../utils/exportTextFile';
import { Colors } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import * as db from '../database/db';
import { BudgetModal } from '../components/home/BudgetModal';
import { PwaSettingsPanel } from '../components/common/PwaSupport';
import { CsvImportModal } from '../components/settings/CsvImportModal';

export const SettingsScreen: React.FC = () => {
  const { budget, templates, deleteTemplate, refreshData, triggerHaptic } = useBookkeeping();
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);
  const [csvVisible, setCsvVisible] = useState(false);

  const handleExportCSV = async () => {
    try {
      triggerHaptic('impact');
      const csvData = db.exportToCSV();
      const filename = `shark_bookkeeping_${Date.now()}.csv`;
      await exportTextFile(csvData, filename, {
        mimeType: 'text/csv', title: '导出账单 (CSV表格)', uti: 'public.comma-separated-values-text',
      });
    } catch (e: any) {
      Alert.alert('导出失败', e?.message || '未知错误');
    }
  };

  const handleExportJSON = async () => {
    try {
      triggerHaptic('impact');
      const jsonData = db.exportToJSON();
      const filename = `shark_bookkeeping_backup_${Date.now()}.json`;
      await exportTextFile(jsonData, filename, {
        mimeType: 'application/json', title: '备份记账数据 (JSON备份)', uti: 'public.json',
      });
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

  const handleAddCategory = () => {
    if (Platform.OS !== 'ios' && Platform.OS !== 'web') {
      Alert.alert('暂不支持', '实验版请在 iPhone 上创建自定义分类。');
      return;
    }
    Alert.prompt(
      '新建自定义分类',
      '输入分类名称，例如“咖啡”。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '下一步',
          onPress: (name?: string) => {
            const trimmed = name?.trim();
            if (!trimmed) return;
            Alert.alert('分类类型', '请选择这个分类用于支出还是收入？', [
              { text: '支出', onPress: () => createCategory(trimmed, 'expense') },
              { text: '收入', onPress: () => createCategory(trimmed, 'income') },
              { text: '取消', style: 'cancel' },
            ]);
          },
        },
      ],
      'plain-text'
    );
  };

  const createCategory = (name: string, type: 'expense' | 'income') => {
    db.addCategory({
      name,
      icon: type === 'expense' ? 'pricetag-outline' : 'cash-outline',
      iconFamily: 'Ionicons',
      type,
      color: type === 'expense' ? '#78909C' : '#43A047',
      sortOrder: 100,
    });
    refreshData();
    Alert.alert('已创建', `“${name}”已加入${type === 'expense' ? '支出' : '收入'}分类。`);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
          <Text style={styles.headerTitle}>我的 / 设置</Text>
        </SafeAreaView>
      </View>

      <SafeAreaView edges={['left', 'right']} style={styles.scrollView}>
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
                <Text style={styles.badgeText}>账单保存在本机</Text>
              </View>
              <View style={[styles.badge, styles.badgeYellow]}>
                <Text style={styles.badgeYellowText}>为 iPhone 优化</Text>
              </View>
            </View>
          </View>
        </View>

        <PwaSettingsPanel />

        {/* Section: 基础配置 */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>预算与设置</Text>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={() => setIsBudgetModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`每月预算额度，目前 ${budget.toFixed(2)} 元`}
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FFF9DB' }]}>
                <Ionicons name="wallet-outline" size={18} color="#D4A017" />
              </View>
              <Text style={styles.menuLabel}>每月预算额度</Text>
            </View>
            <View style={styles.menuRight}>
              <Text style={styles.menuValue}>{budget > 0 ? `¥${budget.toFixed(2)}` : '未设置'}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textPlaceholder} />
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.menuRow, { borderBottomWidth: 0 }]}
            activeOpacity={0.7}
            onPress={handleAddCategory}
            accessibilityRole="button"
            accessibilityLabel="新建自定义分类"
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#ECEFF1' }]}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.textSecondary} />
              </View>
              <View>
                <Text style={styles.menuLabel}>新建自定义分类</Text>
                <Text style={styles.menuSubLabel}>支出和收入都可以单独添加</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textPlaceholder} />
          </TouchableOpacity>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>常用模板</Text>
          {templates.length === 0 ? (
            <Text style={styles.emptySectionText}>记账时勾选“存为常用”，下次在记账面板选择“常用”即可带入。</Text>
          ) : (
            templates.map((template, index) => (
              <View key={template.id} style={[styles.templateRow, index === templates.length - 1 && styles.lastRow]}>
                <View style={styles.menuLeft}>
                  <View style={[styles.menuIconBg, { backgroundColor: '#FFF9DB' }]}>
                    <Ionicons name={(template.categoryIcon || 'pricetag-outline') as any} size={18} color="#D4A017" />
                  </View>
                  <View>
                    <Text style={styles.menuLabel}>{template.name}</Text>
                    <Text style={styles.menuSubLabel}>{template.categoryName} · ¥{template.amount.toFixed(2)}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => Alert.alert('删除常用模板', `确定删除“${template.name}”吗？`, [
                    { text: '取消', style: 'cancel' },
                    { text: '删除', style: 'destructive', onPress: () => deleteTemplate(template.id) },
                  ])}
                  accessibilityRole="button"
                  accessibilityLabel={`删除常用模板 ${template.name}`}
                >
                  <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        {/* Section: 数据管理 (核心本地能力) */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>数据管理与备份 (纯本地)</Text>
          <TouchableOpacity style={styles.menuRow} onPress={() => setCsvVisible(true)} accessibilityRole="button" accessibilityLabel="导入 CSV 账单">
            <View style={styles.menuLeft}><View style={[styles.menuIconBg, { backgroundColor: '#FFF9DB' }]}><Ionicons name="document-attach-outline" size={18} color="#987916" /></View><View style={{ flex: 1 }}><Text style={styles.menuLabel}>导入 CSV 账单</Text><Text style={styles.menuSubLabel}>文件或粘贴导入，预览确认、重复跳过</Text></View></View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handleExportCSV}
            accessibilityRole="button"
            accessibilityLabel="导出为 CSV 账单表格"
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
            onPress={() => {
              if (Platform.OS !== 'ios' && Platform.OS !== 'web') {
                Alert.alert('暂不支持', '实验版请在 iPhone 上使用“导入 JSON”。');
                return;
              }
              Alert.prompt(
                '导入 JSON 备份',
                '请粘贴之前导出的 JSON 内容。导入会按流水 ID 合并。',
                [
                  { text: '取消', style: 'cancel' },
                  {
                    text: '预览',
                    onPress: (text?: string) => {
                      const preview = db.previewImportJSON(text || '');
                      if (preview.transactions + preview.categories + preview.templates + preview.budgets === 0) {
                        Alert.alert('无法导入', '没有识别到有效的备份内容。');
                        return;
                      }
                      Alert.alert(
                        '确认导入',
                        `将合并 ${preview.transactions} 条流水、${preview.templates} 个模板和 ${preview.budgets} 条预算。${preview.skipped ? `\n跳过 ${preview.skipped} 条无效记录。` : ''}`,
                        [
                          { text: '取消', style: 'cancel' },
                          {
                            text: '导入',
                            onPress: () => {
                              const ok = db.importFromJSON(text || '');
                              if (ok) {
                                refreshData();
                                Alert.alert('导入完成', '备份数据已合并到本机账本。');
                              } else {
                                Alert.alert('导入失败', '备份格式无法识别。');
                              }
                            },
                          },
                        ]
                      );
                    },
                  },
                ],
                'plain-text'
              );
            }}
            accessibilityRole="button"
            accessibilityLabel="导入 JSON 备份"
          >
            <View style={styles.menuLeft}>
              <View style={[styles.menuIconBg, { backgroundColor: '#FFF3E0' }]}>
                <Ionicons name="cloud-upload-outline" size={18} color="#EF6C00" />
              </View>
              <View>
                <Text style={styles.menuLabel}>导入 JSON 备份</Text>
                <Text style={styles.menuSubLabel}>实验版支持粘贴备份内容并合并</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handleExportJSON}
            accessibilityRole="button"
            accessibilityLabel="备份完整数据 JSON"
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
            accessibilityRole="button"
            accessibilityLabel="清空本地账单数据"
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
              • {Platform.OS === 'web' ? '数据保存在当前浏览器，请定期导出备份。' : '采用 SQLite 数据库存储在 iPhone 独立沙盒内。'}{'\n'}
              • 零后台服务器通信、零网络收集、零广告弹窗。{'\n'}
              • 自由离线记账，您的消费明细属于您自己。
            </Text>
          </View>
        </View>
      </ScrollView>
      </SafeAreaView>

      {/* Budget Modal */}
      {csvVisible ? <CsvImportModal onClose={() => setCsvVisible(false)} /> : null}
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
    paddingBottom: 112,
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
  emptySectionText: {
    fontSize: 13,
    color: Colors.textMuted,
    lineHeight: 20,
  },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  lastRow: {
    borderBottomWidth: 0,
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
