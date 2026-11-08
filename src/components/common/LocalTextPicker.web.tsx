import { Colors } from '../../constants/theme';
import React from 'react';
import { LocalTextPickerProps } from './LocalTextPicker';
export function LocalTextPicker({ format, onRead, onError }: LocalTextPickerProps) {
  return <label data-local-picker="true" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 14px', borderRadius: 8, background: Colors.primaryYellowLight, fontSize: 14, lineHeight: '22px', fontWeight: 500, color: Colors.textDark, cursor: 'pointer' }}>
    <span>选择本机 {format.toUpperCase()} 文件</span>
    <input type="file" accept={format === 'json' ? '.json,application/json,text/plain' : '.csv,text/csv,text/plain'} aria-label={`选择 ${format.toUpperCase()} 文件`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 16 }} onChange={async event => {
      const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (!file) return;
      const limit = format === 'json' ? 10000000 : 2000000;
      if (file.size > limit) { onError(`请选择小于 ${limit / 1000000} MB 的文件`); return; }
      try { onRead(await file.text()); } catch { onError('文件读取失败，请重试'); }
    }} />
  </label>;
}
