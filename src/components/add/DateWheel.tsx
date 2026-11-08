import { Colors } from '../../constants/theme';
import React, { useEffect, useMemo, useRef } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { DateWheelProps } from './DateWheel.types';

export function DateWheel({ unit, label, value, min, max, rowHeight, visibleRows, onChange }: DateWheelProps) {
  const list = useRef<FlatList<number>>(null);
  const lastValue = useRef(value);
  const lastHeight = useRef(rowHeight);
  const values = useMemo(() => Array.from({ length: max - min + 1 }, (_, index) => min + index), [min, max]);
  const padding = rowHeight * Math.floor(visibleRows / 2);
  useEffect(() => {
    if (lastValue.current === value && lastHeight.current === rowHeight) return;
    lastValue.current = value;
    lastHeight.current = rowHeight;
    list.current?.scrollToOffset({ offset: (value - min) * rowHeight, animated: false });
  }, [value, min, max, rowHeight]);
  const select = (next: number, scrollTo = false) => {
    const bounded = Math.max(min, Math.min(max, next));
    if (scrollTo) list.current?.scrollToOffset({ offset: (bounded - min) * rowHeight, animated: true });
    if (lastValue.current === bounded) return;
    lastValue.current = bounded;
    onChange(bounded);
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    select(min + Math.round(event.nativeEvent.contentOffset.y / rowHeight));
  };
  return <View style={{ flex: 1, height: rowHeight * visibleRows }}>
    <FlatList ref={list} data={values} extraData={value} keyExtractor={item => String(item)}
      testID={`date-wheel-${unit}`} accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: `${value}${label}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event => select(value + (event.nativeEvent.actionName === 'increment' ? 1 : -1), true)}
      style={styles.list} contentContainerStyle={{ paddingVertical: padding }}
      getItemLayout={(_, index) => ({ length: rowHeight, offset: index * rowHeight, index })}
      initialScrollIndex={value - min} initialNumToRender={visibleRows + 4} windowSize={5}
      snapToInterval={rowHeight} decelerationRate="fast" bounces={false}
      showsVerticalScrollIndicator={false} nestedScrollEnabled scrollEventThrottle={16}
      onScroll={onScroll} onMomentumScrollEnd={onScroll}
      renderItem={({ item }) => {
        const distance = Math.abs(item - value);
        return <TouchableOpacity style={{ height: rowHeight, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => select(item, true)} accessibilityRole="button" accessibilityLabel={`选择${label} ${item}`} accessibilityState={{ selected: item === value }}>
          <Text style={[styles.text, { fontSize: distance === 0 ? 20 : 16, opacity: distance === 0 ? 1 : distance === 1 ? 0.45 : 0.18, fontWeight: distance === 0 ? '500' : '400' }]}>
            {unit === 'year' ? item : String(item).padStart(2, '0')}
          </Text>
        </TouchableOpacity>;
      }} />
  </View>;
}

const styles = StyleSheet.create({ list: { flex: 1 }, text: { color: Colors.textDark, fontVariant: ['tabular-nums'] } });
