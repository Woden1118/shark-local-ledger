import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';

export interface EntryBackdropProps {
  visible: boolean;
  onDismiss: () => void;
  testID?: string;
}

export function EntryBackdrop({ visible, onDismiss, testID }: EntryBackdropProps) {
  return visible ? <TouchableOpacity testID={testID} activeOpacity={1} onPress={onDismiss}
    accessibilityRole="button" accessibilityLabel="返回金额输入"
    style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.48)' }]} /> : null;
}
