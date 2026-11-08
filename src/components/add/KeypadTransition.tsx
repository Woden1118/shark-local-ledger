import React from 'react';
import { View } from 'react-native';

export function KeypadTransition({ editing, children }: { editing: boolean; children: React.ReactNode }) {
  return editing ? null : <View>{children}</View>;
}
