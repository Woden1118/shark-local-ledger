import React, { useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as db from '../../database/db';
import { Colors } from '../../constants/theme';
import { CSV_EXAMPLE, CsvPreview, parseLedgerCSV } from '../../utils/csv';
import { exportTextFile } from '../../utils/exportTextFile';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { LocalCsvPicker } from '../common/LocalCsvPicker';

export function CsvImportModal({ onClose }: { onClose: () => void }) {
  const { refreshData } = useBookkeeping();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const change = (value: string) => { setText(value); setPreview(null); setError(''); setSuccess(''); };
  const analyze = () => {
    setError(''); setSuccess(''); setPreview(null);
    try { setPreview(parseLedgerCSV(text, db.getCategories(), db.getAllTransactions(true))); }
    catch (e) { setError((e as Error).message); }
  };
  const save = () => {
    try {
      // Recheck duplicates at confirmation time in case the ledger changed.
      const latest = parseLedgerCSV(text, db.getCategories(), db.getAllTransactions(true));
      if (!latest.transactions.length) { setPreview(latest); return; }
      if (!db.importFromJSON(JSON.stringify({ transactions: latest.transactions, categories: latest.categories }))) throw new Error('本机存储写入失败，请检查可用空间后重试。');
      refreshData(); setPreview(null); setText('');
      setSuccess(`已导入 ${latest.transactions.length} 笔，跳过 ${latest.duplicates} 笔重复和 ${latest.invalid} 笔无效记录。`);
    } catch (e) { setError((e as Error).message); }
  };
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.page}>
      <View style={styles.header}><Text style={styles.title}>导入 CSV 账单</Text><TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="关闭 CSV 导入"><Text>关闭</Text></TouchableOpacity></View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.hint}>选择 UTF-8 CSV 文件或粘贴内容。需要“类型、金额、日期”三列，可带“分类、备注、ID”。文件在本机解析。</Text>
        <TouchableOpacity style={styles.secondary} accessibilityRole="button" accessibilityLabel="下载 CSV 示例" onPress={async () => {
          try { await exportTextFile('\uFEFF' + CSV_EXAMPLE, 'shark-csv-example.csv', { mimeType: 'text/csv', title: 'CSV 示例', uti: 'public.comma-separated-values-text' }); } catch (e) { setError((e as Error).message); }
        }}><Text>下载示例格式</Text></TouchableOpacity>
        <LocalCsvPicker onRead={change} onError={setError} />
        <TextInput style={styles.input} multiline value={text} onChangeText={change} maxLength={2_000_000} placeholder="在此粘贴 CSV 内容" accessibilityLabel="CSV 账单内容" />
        <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel="预览 CSV 导入" onPress={analyze}><Text style={styles.buttonText}>预览导入</Text></TouchableOpacity>
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {success ? <Text style={styles.success} accessibilityRole="alert">{success}</Text> : null}
        {preview ? <View style={styles.preview}>
          <Text style={styles.title}>新增 {preview.transactions.length} 笔</Text>
          <Text style={styles.hint}>重复 {preview.duplicates} 笔 · 无效 {preview.invalid} 笔（会跳过）</Text>
          <Text style={styles.hint}>已存在的账单不会被覆盖。重复导入同一份文件会跳过已导入记录。</Text>
          {preview.transactions.slice(0, 5).map(tx => <View key={tx.id} style={styles.row}><Text style={styles.rowText}>{tx.date} · {tx.categoryName}{tx.remark ? ` · ${tx.remark}` : ''}</Text><Text>{tx.type === 'expense' ? '−' : '+'}{tx.amount.toFixed(2)}</Text></View>)}
          {preview.transactions.length > 5 ? <Text style={styles.hint}>以上仅预览前 5 笔</Text> : null}
          {preview.errors.map(line => <Text key={line} style={styles.error}>{line}</Text>)}
          {preview.transactions.length ? <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={`确认导入 ${preview.transactions.length} 笔账单`} onPress={save}><Text style={styles.buttonText}>确认导入 {preview.transactions.length} 笔</Text></TouchableOpacity> : <Text style={styles.hint}>没有可新增的记录，请更换文件或修正无效行。</Text>}
        </View> : null}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', backgroundColor: '#FFF' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.primaryYellow, paddingLeft: 20 },
  title: { fontSize: 18, fontWeight: '600', color: Colors.textDark }, close: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 20 },
  content: { padding: 20, gap: 16 }, hint: { fontSize: 13, lineHeight: 21, color: Colors.textSecondary },
  input: { minHeight: 140, maxHeight: 240, borderColor: '#DDD', borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  button: { backgroundColor: Colors.primaryYellow, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10, padding: 10 }, buttonText: { fontWeight: '600', fontSize: 15 },
  secondary: { backgroundColor: '#F4F5F6', alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 8, paddingHorizontal: 14 },
  error: { color: '#B42318', fontSize: 13, lineHeight: 20 }, success: { color: '#21714D', fontSize: 14, lineHeight: 22 },
  preview: { gap: 12, paddingTop: 8 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EEE' }, rowText: { flex: 1, minWidth: 160, fontSize: 13, lineHeight: 20 },
});
