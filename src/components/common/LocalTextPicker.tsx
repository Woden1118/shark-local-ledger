import { Colors, Layout, Typography } from '../../constants/theme';
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
export interface LocalTextPickerProps { format: 'json' | 'csv'; onRead: (text: string) => void; onError: (message: string) => void; }
export function LocalTextPicker({ format, onRead, onError }: LocalTextPickerProps) {
  const read = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: format === 'json' ? ['application/json', 'text/plain'] : ['text/csv', 'text/comma-separated-values', 'text/plain'], copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0]; const limit = format === 'json' ? 10000000 : 2000000;
      if ((asset.size || 0) > limit) throw new Error(`请选择小于 ${limit / 1000000} MB 的文件`);
      onRead(await new File(asset.uri).text());
    } catch (cause) { onError(cause instanceof Error ? cause.message : '文件读取失败，请重试'); }
  };
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`选择 ${format.toUpperCase()} 文件`} onPress={() => { void read(); }} style={{ minHeight: Layout.touch, borderRadius: Layout.controlRadius, backgroundColor: Colors.primaryYellowLight, alignItems: 'center', justifyContent: 'center' }}><Text style={{ ...Typography.bodyStrong, color: Colors.textDark }}>选择本机 {format.toUpperCase()} 文件</Text></TouchableOpacity>;
}
