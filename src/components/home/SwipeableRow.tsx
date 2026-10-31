import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';

export interface SwipeableRowProps {
  children: React.ReactNode;
  actions: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
export const ACTIONS_WIDTH = 72;

export function SwipeableRow({ children, actions, open, onOpenChange }: SwipeableRowProps) {
  const [offset] = useState(() => new Animated.Value(0));
  const current = useRef({ open, onOpenChange });
  useEffect(() => { current.current = { open, onOpenChange }; }, [open, onOpenChange]);
  const start = useRef(0);
  const settle = (value: number) => Animated.spring(offset, { toValue: value, useNativeDriver: true, bounciness: 0 }).start();
  useEffect(() => {
    Animated.spring(offset, { toValue: open ? -ACTIONS_WIDTH : 0, useNativeDriver: true, bounciness: 0 }).start();
  }, [open, offset]);
  // PanResponder stores these callbacks; it does not read refs during render.
  // eslint-disable-next-line react-hooks/refs
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderGrant: () => {
      offset.stopAnimation();
      start.current = current.current.open ? -ACTIONS_WIDTH : 0;
    },
    onPanResponderMove: (_, gesture) => offset.setValue(Math.max(-ACTIONS_WIDTH, Math.min(0, start.current + gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      const next = gesture.vx < -0.5 || (gesture.vx <= 0.5 && start.current + gesture.dx < -ACTIONS_WIDTH / 3);
      current.current.onOpenChange(next);
      Animated.spring(offset, { toValue: next ? -ACTIONS_WIDTH : 0, useNativeDriver: true, bounciness: 0 }).start();
    },
    onPanResponderTerminate: () => {
      Animated.spring(offset, { toValue: current.current.open ? -ACTIONS_WIDTH : 0, useNativeDriver: true, bounciness: 0 }).start();
    },
  }), [offset]);
  return <View style={styles.clip}>
    <View style={styles.actions} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} pointerEvents={open ? 'auto' : 'none'}>{actions}</View>
    <Animated.View {...responder.panHandlers} style={{ transform: [{ translateX: offset }] }}
      onStartShouldSetResponderCapture={() => {
        if (!open) return false;
        onOpenChange(false); settle(0); return true;
      }}>{children}</Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  actions: { position: 'absolute', top: 0, bottom: 0, right: 0, width: ACTIONS_WIDTH, flexDirection: 'row' },
});
