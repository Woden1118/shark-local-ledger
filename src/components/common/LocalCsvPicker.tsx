import React from 'react';
import { LocalTextPicker } from './LocalTextPicker';
export interface LocalCsvPickerProps { onRead: (text: string) => void; onError: (message: string) => void; }
export function LocalCsvPicker(props: LocalCsvPickerProps) { return <LocalTextPicker format="csv" {...props} />; }
