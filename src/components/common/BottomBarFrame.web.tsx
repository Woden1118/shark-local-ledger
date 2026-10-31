import React from 'react';
import { View } from 'react-native';
import type { BottomBarFrameProps } from './BottomBarFrame';

export function BottomBarFrame({ children, style }: BottomBarFrameProps) {
  return (
    <nav
      aria-label="底部导航"
      data-testid="bottom-tab-dock"
      style={{
        // The root owns the app viewport. Keeping the bar in the same flex
        // layout avoids two independently positioned surfaces on Safari.
        flexShrink: 0,
        width: '100%',
        boxSizing: 'border-box',
        backgroundColor: '#FFFFFF',
        paddingBottom: 'var(--app-bottom-inset, env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
    >
      <View style={style}>{children}</View>
    </nav>
  );
}
