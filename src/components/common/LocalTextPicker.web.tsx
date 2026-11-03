import React from 'react';
import { LocalTextPickerProps } from './LocalTextPicker';
export function LocalTextPicker({ format, onRead, onError }: LocalTextPickerProps) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, color: '#555555' }}>选择本机 {format.toUpperCase()} 文件
    <input type="file" accept={format === 'json' ? '.json,application/json,text/plain' : '.csv,text/csv,text/plain'} aria-label={`选择 ${format.toUpperCase()} 文件`} style={{ maxWidth: '100%', fontSize: 16 }} onChange={async event => {
      const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (!file) return;
      const limit = format === 'json' ? 10000000 : 2000000;
      if (file.size > limit) { onError(`请选择小于 ${limit / 1000000} MB 的文件`); return; }
      try { onRead(await file.text()); } catch { onError('文件读取失败，请重试'); }
    }} />
  </label>;
}
