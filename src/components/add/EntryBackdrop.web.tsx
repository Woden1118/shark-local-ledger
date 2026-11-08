import React from 'react';
import type { EntryBackdropProps } from './EntryBackdrop';

export function EntryBackdrop({ visible, onDismiss, testID }: EntryBackdropProps) {
  return <button type="button" tabIndex={-1} aria-label="返回金额输入" aria-hidden={!visible}
    data-testid={testID} data-entry-backdrop="true" onClick={onDismiss} style={{
      position: 'absolute', inset: 0, width: '100%', height: '100%', padding: 0, margin: 0,
      border: 0, borderRadius: 0, background: 'rgba(0, 0, 0, 0.48)',
      opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none',
      transition: 'opacity 160ms ease-out', cursor: visible ? 'pointer' : undefined,
    }} />;
}
