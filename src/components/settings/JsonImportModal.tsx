import React, { useState } from 'react';
import { Modal, ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as db from '../../database/db';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { LocalTextPicker } from '../common/LocalTextPicker';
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
    <SafeAreaView style={styles.screen}><View style={[styles.header, { backgroundColor: preferences.accent }]}><Text style={styles.title}>导入完整备份</Text><TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭 JSON 导入"><Text>完成</Text></TouchableOpacity></View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.hint}>导入本机 JSON 文件，或粘贴备份文字。按记录 ID 合并，支持账本、模板、预算、定时规则、标签和偏好；隐私解锁码不会导入。</Text>
        <LocalTextPicker format="json" onRead={read} onError={setMessage} />
        {fileText !== null ? <Text style={styles.hint}>已读取本机备份，预览无误后点击确认导入。</Text> : null}
        <TextInput style={styles.input} multiline value={text} onChangeText={value => { setText(value); setFileText(null); setPreview(null); setMessage(''); }} placeholder="也可以在这里粘贴 JSON 备份" accessibilityLabel="JSON 备份内容" textAlignVertical="top" />
        <TouchableOpacity style={styles.button} onPress={() => analyze(fileText ?? text)} accessibilityRole="button" accessibilityLabel="预览 JSON 备份"><Text>预览备份</Text></TouchableOpacity>
        {preview ? <View style={styles.card}><Text style={styles.title}>确认合并内容</Text><Text style={styles.hint}>{preview.transactions} 笔账单 · {preview.categories} 个分类 · {preview.templates} 个模板 · {preview.budgets} 个月预算 · {preview.settings} 项账本与功能设置</Text>{preview.skipped ? <Text style={styles.hint}>{preview.skipped} 条无效记录将跳过</Text> : null}<TouchableOpacity style={[styles.button, { backgroundColor: preferences.accent }]} onPress={confirm} accessibilityRole="button" accessibilityLabel="确认合并 JSON 备份"><Text>确认导入</Text></TouchableOpacity></View> : null}
        {message ? <Text style={styles.hint} accessibilityLiveRegion="polite">{message}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({ screen: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', backgroundColor: '#FFFFFF' }, header: { minHeight: 58, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { fontSize: 17, fontWeight: '600', color: '#333333' }, close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' }, content: { padding: 18, paddingBottom: 36, gap: 14 }, hint: { fontSize: 13, color: '#777777', lineHeight: 22 }, input: { minHeight: 160, maxHeight: 280, padding: 12, fontSize: 16, backgroundColor: '#F6F7F8', color: '#333333', borderRadius: 10 }, button: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#F4F5F6' }, card: { backgroundColor: '#FFFAE5', padding: 14, borderRadius: 12, gap: 12 } });
