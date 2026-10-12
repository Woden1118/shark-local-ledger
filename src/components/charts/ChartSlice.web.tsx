import React from 'react';
import type { ChartSliceProps } from './ChartSlice';

export function ChartSlice({ d, fill, label, onPress }: ChartSliceProps) {
  return (
    <path
      d={d}
      fill={fill}
      role="button"
      aria-label={label}
      tabIndex={0}
      onClick={onPress}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPress();
        }
      }}
    />
  );
}
