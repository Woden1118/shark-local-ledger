import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export interface BottomBarFrameProps {
  children: React.ReactNode;
  style: StyleProp<ViewStyle>;
  contentHeight: number;
}

export function BottomBarFrame({ children, style }: BottomBarFrameProps) {
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={style}>
      {children}
    </SafeAreaView>
  );
}
