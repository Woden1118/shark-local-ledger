import { Colors, Typography, Layout } from '../../constants/theme';
import React, { useState } from 'react';
import { Modal, ScrollView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as db from '../../database/db';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { LocalTextPicker } from '../common/LocalTextPicker';
import { FormInput } from '../common/FormInput';
import { HeaderFrame } from '../common/HeaderFrame';
export function JsonImportModal({ onClose }: { onClose: () => void }) {
  const { refreshData, preferences } = useBookkeeping();
  const [text, setText] = useState(''); const [fileText, setFileText] = useState<string | null>(null); const [preview, setPreview] = useState<db.ImportPreview | null>(null); const [message, setMessage] = useState('');
  const analyze = (value: string) => {
    const result = db.previewImportJSON(value);
    if (!result.transactions && !result.categories && !result.templates && !result.budgets && !result.settings) { setPreview(null); setMessage('没有识别到有效备份，请选择本应用导出的 JSON 文件'); return; }
    setPreview(result); setMessage('');
  };
  const read = (value: string) => { setFileText(value); setText(''); analyze(value); };
  const confirm = () => {
    if (!preview) return;
    if (!db.importFromJSON(fileText ?? text)) { setMessage('导入失败，现有数据已保留。请检查备份格式或设备空间。'); return; }
    refreshData(); setPreview(null); setText(''); setFileText(null); setMessage('导入完成，账单与设置已合并；重复记录不会重复入账。');
  };
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}><HeaderFrame accent={preferences.accent}><View style={[styles.header, { backgroundColor: preferences.accent }]}><Text style={styles.title}>导入完整备份</Text><TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭 JSON 导入"><Text style={styles.buttonText}>完成</Text></TouchableOpacity></View></HeaderFrame>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.hint}>导入本机 JSON 文件，或粘贴备份文字。按记录 ID 合并，支持账本、模板、预算、定时规则、标签和偏好；隐私解锁码不会导入。</Text>
        <LocalTextPicker format="json" onRead={read} onError={setMessage} />
        {fileText !== null ? <Text style={styles.hint}>已读取本机备份，预览无误后点击确认导入。</Text> : null}
        <FormInput accent={preferences.accent} style={styles.input} multiline value={text} onChangeText={value => { setText(value); setFileText(null); setPreview(null); setMessage(''); }} placeholder="也可以在这里粘贴 JSON 备份" accessibilityLabel="JSON 备份内容" textAlignVertical="top" />
        <TouchableOpacity style={styles.button} onPress={() => analyze(fileText ?? text)} accessibilityRole="button" accessibilityLabel="预览 JSON 备份"><Text style={styles.buttonText}>预览备份</Text></TouchableOpacity>
        {preview ? <View style={styles.card}><Text style={styles.sectionTitle}>确认合并内容</Text><Text style={styles.hint}>{preview.transactions} 笔账单 · {preview.categories} 个分类 · {preview.templates} 个模板 · {preview.budgets} 个月预算 · {preview.settings} 项账本与功能设置</Text>{preview.skipped ? <Text style={styles.hint}>{preview.skipped} 条无效记录将跳过</Text> : null}<TouchableOpacity style={[styles.button, { backgroundColor: preferences.accent }]} onPress={confirm} accessibilityRole="button" accessibilityLabel="确认合并 JSON 备份"><Text style={styles.buttonText}>确认导入</Text></TouchableOpacity></View> : null}
        {message ? <Text style={styles.hint} accessibilityLiveRegion="polite">{message}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', backgroundColor: Colors.cardBackground },
  header: { minHeight: 56, paddingHorizontal: Layout.page, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...Typography.title, color: Colors.textDark },
  sectionTitle: { ...Typography.section, color: Colors.textDark },
  close: { minWidth: Layout.touch, minHeight: Layout.touch, justifyContent: 'center', alignItems: 'center' },
  content: { padding: Layout.page, paddingBottom: 32, gap: 16 },
  hint: { ...Typography.caption, color: Colors.textSecondary }, input: { minHeight: 160, maxHeight: 280 },
  button: { minHeight: Layout.touch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: Layout.controlRadius, backgroundColor: Colors.background },
  buttonText: { ...Typography.bodyStrong, color: Colors.textDark },
  card: { backgroundColor: Colors.background, padding: Layout.page, borderRadius: Layout.cardRadius, gap: 12 },
});
