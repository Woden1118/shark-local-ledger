import React from 'react';
import { Path } from 'react-native-svg';

export interface ChartSliceProps {
  d: string;
  fill: string;
  label: string;
  onPress: () => void;
}

export function ChartSlice({ d, fill, onPress }: ChartSliceProps) {
  return <Path d={d} fill={fill} onPress={onPress} />;
}
