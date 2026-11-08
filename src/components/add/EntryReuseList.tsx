import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Transaction, TransactionTemplate } from '../../types';
import { Typography, Colors } from '../../constants/theme';
import { EntryContent } from '../../utils/entryReuse';

interface Props {
  mode: 'recent' | 'templates';
  entries: (Transaction | TransactionTemplate)[];
  selectedId: string | null;
  onSelect: (entry: EntryContent, id: string) => void;
  scrollEnabled: boolean;
}
export function EntryReuseList({ mode, entries, selectedId, onSelect, scrollEnabled }: Props) {
  const recent = mode === 'recent';
  return <ScrollView style={scrollEnabled ? styles.scroll : styles.expanded} contentContainerStyle={styles.content} scrollEnabled={scrollEnabled} nestedScrollEnabled keyboardShouldPersistTaps="handled">
    <Text style={styles.hint}>{recent ? '最近记过 · 点选带入金额、分类和备注' : '常用内容 · 点选后可继续修改'}</Text>
    {entries.length ? entries.map(entry => {
      const name = 'name' in entry ? entry.name : entry.remark || entry.categoryName;
      const selected = selectedId === entry.id;
      return <TouchableOpacity key={entry.id} style={[styles.row, selected && styles.selected]} onPress={() => onSelect(entry, entry.id)}
        accessibilityRole="button" accessibilityLabel={`使用${recent ? '最近账单' : '常用模板'} ${name} ${entry.amount.toFixed(2)}`} accessibilityState={{ selected }}>
        <View style={styles.icon}><Ionicons name={(entry.categoryIcon || 'pricetag-outline') as any} size={21} color={Colors.textDark} /></View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.detail} numberOfLines={1}>{entry.categoryName}{'date' in entry ? ` · ${entry.date}` : ' · 常用'}</Text>
        </View>
        <Text style={styles.amount}>¥{entry.amount.toFixed(2)}</Text>
        <Ionicons name={selected ? 'checkmark-circle-outline' : 'arrow-down-circle-outline'} size={19} color={selected ? '#B28600' : Colors.textSecondary} />
      </TouchableOpacity>;
    }) : <View style={styles.empty}>
      <Ionicons name={recent ? 'time-outline' : 'bookmark-outline'} size={30} color="#C3C5C8" />
      <Text style={styles.emptyTitle}>{recent ? '还没有可复用的记录' : '把常记的内容留在这里'}</Text>
      <Text style={styles.emptyText}>{recent ? '保存第一笔后，下次记账就能在这里直接选用。' : '填写金额和备注，勾选下方“存为常用”后保存。'}</Text>
    </View>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  scroll: { flex: 1, minHeight: 0 }, expanded: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16 },
  hint: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, borderRadius: 12, backgroundColor: Colors.background, borderWidth: 1, borderColor: 'transparent' },
  selected: { backgroundColor: Colors.primaryYellowLight, borderColor: Colors.primaryYellowDark }, icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  info: { flex: 1, minWidth: 0 }, name: { color: Colors.textDark, ...Typography.bodyStrong },
  detail: { color: Colors.textSecondary, ...Typography.caption, marginTop: 3 }, amount: { color: Colors.textDark, ...Typography.bodyStrong, fontVariant: ['tabular-nums'], maxWidth: '34%' },
  empty: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16 }, emptyTitle: { fontSize: 14, color: Colors.textRegular }, emptyText: { fontSize: 12, lineHeight: 20, color: Colors.textSecondary, textAlign: 'center' },
});
