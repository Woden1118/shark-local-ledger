import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Alert } from '../components/common/AppDialog';
import { exportTextFile } from '../utils/exportTextFile';
import { Colors, Typography, Layout, IconSizes } from '../constants/theme';
import { useBookkeeping } from '../context/BookkeepingContext';
import * as db from '../database/db';
import { listCsvMonths, readCsvSnapshot } from '../database/csvArchive';
import { BudgetModal } from '../components/home/BudgetModal';
import { PwaSettingsPanel } from '../components/common/PwaSupport';
import { CsvImportModal } from '../components/settings/CsvImportModal';
import { JsonImportModal } from '../components/settings/JsonImportModal';
import { LedgerTools, ToolSection } from '../components/features/LedgerTools';
import { CategorySettings } from '../components/settings/CategorySettings';

export const SettingsScreen: React.FC = () => {
  const { budget, templates, deleteTemplate, refreshData, triggerHaptic, preferences, money } = useBookkeeping();
  const [isBudgetModalVisible, setIsBudgetModalVisible] = useState(false);
  const [toolSection, setToolSection] = useState<ToolSection | null>(null);
  const [jsonVisible, setJsonVisible] = useState(false);
  const [csvVisible, setCsvVisible] = useState(false);
  const [categoriesVisible, setCategoriesVisible] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const handleExportCSV = async () => {
    try {
      triggerHaptic('impact');
      const csvData = db.exportToCSV();
      const filename = `woden_bookkeeping_${Date.now()}.csv`;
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
      const filename = `woden_bookkeeping_backup_${Date.now()}.json`;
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

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: preferences.accent }]}>
        <SafeAreaView edges={['top', 'left', 'right']}>
          <Text style={styles.headerTitle}>我的</Text>
        </SafeAreaView>
      </View>
      <SafeAreaView edges={['left', 'right']} style={styles.scrollView}>
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.section}>
            <SettingsRow title="收支统计" icon="pie-chart-outline" onPress={() => router.push('/charts')} />
            <SettingsRow title="账本管理" icon="book-outline" onPress={() => setToolSection('books')} />
            <SettingsRow title="分类设置" icon="grid-outline" onPress={() => setCategoriesVisible(true)} />
          </View>
          <View style={styles.section}>
            <SettingsRow title="数据备份与导入" icon="folder-outline" expanded={dataOpen} onPress={() => setDataOpen(value => !value)} />
            {dataOpen ? <View style={styles.expanded}>
              <Text style={styles.helper}>账单保存在本机，备份可用于换机或恢复。</Text>
              <SettingsRow title="备份完整数据" label="备份完整数据 JSON" icon="download-outline" onPress={handleExportJSON} />
              <SettingsRow title="恢复 JSON 备份" label="导入 JSON 备份" icon="cloud-upload-outline" onPress={() => setJsonVisible(true)} />
              <SettingsRow title="导入 CSV 账单" icon="document-attach-outline" onPress={() => setCsvVisible(true)} />
              <SettingsRow title="导出 CSV 表格" label="导出为 CSV 账单表格" icon="document-text-outline" onPress={handleExportCSV} />
              <MonthlyCsvBackups />
            </View> : null}
            {Platform.OS === 'web' ? <>
              <SettingsRow title="安装与更新" icon="phone-portrait-outline" expanded={installOpen} onPress={() => setInstallOpen(value => !value)} />
              {installOpen ? <View style={styles.installPanel}><PwaSettingsPanel /></View> : null}
            </> : null}
            <SettingsRow title="更多设置" icon="ellipsis-horizontal" expanded={moreOpen} onPress={() => setMoreOpen(value => !value)} />
            {moreOpen ? <View style={styles.expanded}>
              <SettingsRow title="月度账本" icon="calendar-outline" onPress={() => router.push('/books')} />
              <SettingsRow title="每月预算额度" label={`每月预算额度，目前 ${money(budget)} 元`} icon="wallet-outline" value={budget > 0 ? `¥${money(budget)}` : '未设置'} onPress={() => setIsBudgetModalVisible(true)} />
              {([['budgets', 'pie-chart-outline', '分类预算'], ['recurring', 'repeat-outline', '定时记账'], ['preferences', 'options-outline', '记账偏好'], ['privacy', 'lock-closed-outline', '隐私锁']] as const).map(([section, icon, title]) =>
                <SettingsRow key={section} title={title} icon={icon} onPress={() => setToolSection(section)} />)}
              <SettingsRow title="常用模板" icon="bookmark-outline" expanded={templatesOpen} onPress={() => setTemplatesOpen(value => !value)} />
              {templatesOpen ? <View style={styles.templates}>
                {templates.length ? templates.map(template => <View key={template.id} style={styles.templateRow}>
                  <View style={styles.templateText}>
                    <Text style={styles.templateName}>{template.name}</Text>
                    <Text style={styles.helper}>{template.categoryName} · ¥{money(template.amount)}</Text>
                  </View>
                  <TouchableOpacity style={styles.deleteTemplate} accessibilityRole="button" accessibilityLabel={`删除常用模板 ${template.name}`}
                    onPress={() => Alert.alert('删除常用模板', `确定删除“${template.name}”吗？`, [
                      { text: '取消', style: 'cancel' },
                      { text: '删除', style: 'destructive', onPress: () => deleteTemplate(template.id) },
                    ])}>
                    <Ionicons name="trash-outline" size={IconSizes.control} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>) : <Text style={styles.helper}>暂无模板，可在账单详情中“存为常用”。</Text>}
              </View> : null}
              <SettingsRow title="清空本地账单数据" icon="trash-outline" danger onPress={handleClearAll} />
            </View> : null}
          </View>
        </ScrollView>
      </SafeAreaView>

      {/* Budget Modal */}
      {toolSection ? <LedgerTools section={toolSection} onClose={() => setToolSection(null)} /> : null}
      {jsonVisible ? <JsonImportModal onClose={() => setJsonVisible(false)} /> : null}
      {csvVisible ? <CsvImportModal onClose={() => setCsvVisible(false)} /> : null}
      <Modal visible={categoriesVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setCategoriesVisible(false)}>
        {categoriesVisible ? <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.categorySettings}>
          <CategorySettings onClose={() => setCategoriesVisible(false)} />
        </SafeAreaView> : null}
      </Modal>
      <BudgetModal
        visible={isBudgetModalVisible}
        onClose={() => setIsBudgetModalVisible(false)}
      />
    </View>
  );
};

function MonthlyCsvBackups() {
  const [months, setMonths] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const [message, setMessage] = useState('正在读取备份…');

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const saved = await listCsvMonths();
        if (active) {
          setMonths(saved);
          setMessage(saved.length ? '' : '暂无备份');
        }
      } catch {
        if (active) setMessage('无法读取本机备份，请检查存储权限。');
      }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  const index = Math.max(0, months.indexOf(selected ?? ''));
  const month = months[index];
  const download = async (kind: 'monthly' | 'full') => {
    try {
      const snapshot = await readCsvSnapshot(month);
      if (!snapshot) throw new Error('备份文件不存在');
      const title = kind === 'monthly' ? '下载月账单 CSV' : '下载全量 CSV';
      const filename = kind === 'monthly' ? `ledger-${month}.csv` : `ledger-full-${month}.csv`;
      await exportTextFile(snapshot[kind], filename, { mimeType: 'text/csv', uti: 'public.comma-separated-values-text', title });
    } catch {
      Alert.alert('下载失败', '无法读取或导出此月份的本机备份。');
    }
  };

  return <View style={styles.monthlyBackup}>
    <Text style={styles.templateName}>月度自动备份（CSV）</Text>
    <Text style={styles.helper}>按设备时间，每月 1 日 00:00 离线保存上月账单和全量账单。错过时下次打开补做。备份保存在本机。</Text>
    {message ? <Text style={styles.helper}>{message}</Text> : null}
    {month ? <>
      <View style={styles.backupMonth}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="更早的备份" disabled={index + 1 >= months.length}
          style={styles.backupArrow} onPress={() => setSelected(months[index + 1])}>
          <Ionicons name="chevron-back" size={IconSizes.control} color={index + 1 >= months.length ? Colors.textMuted : Colors.textDark} />
        </TouchableOpacity>
        <Text style={styles.templateName}>{month}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="更新的备份" disabled={index === 0}
          style={styles.backupArrow} onPress={() => setSelected(months[index - 1])}>
          <Ionicons name="chevron-forward" size={IconSizes.control} color={index === 0 ? Colors.textMuted : Colors.textDark} />
        </TouchableOpacity>
      </View>
      <SettingsRow title="下载月账单 CSV" icon="document-text-outline" onPress={() => void download('monthly')} />
      <SettingsRow title="下载全量 CSV" icon="download-outline" onPress={() => void download('full')} />
    </> : null}
  </View>;
}

function SettingsRow({ title, label, icon, onPress, expanded, value, danger = false }: {
  title: string; label?: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void;
  expanded?: boolean; value?: string; danger?: boolean;
}) {
  return <TouchableOpacity style={styles.menuRow} activeOpacity={0.65} onPress={onPress} accessibilityRole="button"
    accessibilityLabel={label || title} aria-expanded={expanded} accessibilityState={expanded === undefined ? undefined : { expanded }}>
    <Ionicons name={icon} size={IconSizes.control} color={danger ? Colors.dangerRed : Colors.textRegular} />
    <Text style={[styles.menuLabel, danger && styles.danger]}>{title}</Text>
    {value ? <Text style={styles.menuValue}>{value}</Text> : null}
    <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={IconSizes.small} color={Colors.textMuted} />
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  categorySettings: { flex: 1, backgroundColor: Colors.cardBackground, width: '100%', maxWidth: 720, alignSelf: 'center' },
  container: { flex: 1, backgroundColor: Colors.cardBackground },
  header: { backgroundColor: Colors.primaryYellow },
  headerTitle: { ...Typography.title, minHeight: 56, paddingVertical: 14, textAlign: 'center', color: Colors.textDark },
  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 18, paddingBottom: 28 },
  section: { marginHorizontal: Layout.page, marginBottom: 22 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 58, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight },
  menuLabel: { flex: 1, minWidth: 0, ...Typography.body, color: Colors.textDark },
  menuValue: { ...Typography.caption, color: Colors.textSecondary, maxWidth: '40%' },
  danger: { color: Colors.dangerRed },
  expanded: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8, backgroundColor: Colors.cardHover },
  helper: { ...Typography.caption, color: Colors.textSecondary, paddingVertical: 6 },
  monthlyBackup: { paddingTop: 14 },
  backupMonth: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backupArrow: { minWidth: Layout.touch, minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center' },
  installPanel: { paddingTop: 14, backgroundColor: Colors.cardHover },
  templates: { paddingLeft: 14 },
  templateRow: { flexDirection: 'row', alignItems: 'center', minHeight: 58, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight },
  templateText: { flex: 1, minWidth: 0 },
  templateName: { ...Typography.body, color: Colors.textDark },
  deleteTemplate: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
