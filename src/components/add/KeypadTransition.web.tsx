import React, { useState } from 'react';
import { View } from 'react-native';

/** One reserve owns both keypad and home-indicator space so neither remains above the keyboard. */
export function KeypadTransition({ editing, children }: { editing: boolean; children: React.ReactNode }) {
  const [height, setHeight] = useState(0);
  return <div data-testid="keypad-transition" style={{
    flexShrink: 0, overflow: 'hidden',
    height: height ? `max(0px, calc(${height}px + env(safe-area-inset-bottom, 0px) - var(--app-keyboard-height, 0px)))` : undefined,
    paddingBottom: height ? undefined : 'env(safe-area-inset-bottom, 0px)',
    pointerEvents: editing ? 'none' : undefined,
  }}>
    <div aria-hidden={editing} inert={editing}>
      <View onLayout={event => setHeight(event.nativeEvent.layout.height)}>{children}</View>
    </div>
  </div>;
}
