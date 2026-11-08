import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../../constants/theme';

/** Keep the status-bar area and page header on one continuous surface. */
export function HeaderFrame({ children, accent = Colors.primaryYellow }: { children: React.ReactNode; accent?: string }) {
  return <SafeAreaView edges={['top']} style={{ backgroundColor: accent }}>{children}</SafeAreaView>;
}
