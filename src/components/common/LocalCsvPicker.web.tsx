import React from 'react';
import type { LocalCsvPickerProps } from './LocalCsvPicker';
export function LocalCsvPicker({ onRead, onError }: LocalCsvPickerProps) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, color: '#555' }}>
    选择本机 CSV 文件
    <input type="file" accept=".csv,text/csv" aria-label="选择 CSV 文件" style={{ maxWidth: '100%', fontSize: 16 }} onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (!file) return;
      if (file.size > 2_000_000) { onError('文件过大，请选择小于 2 MB 的 CSV。'); return; }
      try { onRead(await file.text()); } catch { onError('文件无法读取，请重试。'); }
    }} />
  </label>;
}
