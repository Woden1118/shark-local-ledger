import { Colors } from '../../constants/theme';
import React from 'react';
import type { LocalCsvPickerProps } from './LocalCsvPicker';
export function LocalCsvPicker({ onRead, onError }: LocalCsvPickerProps) {
  return <label data-local-picker="true" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 14px', borderRadius: 8, background: Colors.primaryYellowLight, fontSize: 14, lineHeight: '22px', fontWeight: 500, color: Colors.textDark, cursor: 'pointer' }}>
    <span>选择本机 CSV 文件</span>
    <input type="file" accept=".csv,text/csv" aria-label="选择 CSV 文件" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 16 }} onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (!file) return;
      if (file.size > 2_000_000) { onError('文件过大，请选择小于 2 MB 的 CSV。'); return; }
      try { onRead(await file.text()); } catch { onError('文件无法读取，请重试。'); }
    }} />
  </label>;
}
