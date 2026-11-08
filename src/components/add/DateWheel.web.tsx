import { Colors } from '../../constants/theme';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DateWheelProps } from './DateWheel.types';

// Keep a small visible window even when the year range spans 1–9999.
export function DateWheel({ unit, label, value, min, max, rowHeight, visibleRows, onChange }: DateWheelProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const selected = useRef(value);
  const lastHeight = useRef(rowHeight);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [center, setCenter] = useState(value);
  const paddingRows = Math.floor(visibleRows / 2);

  useLayoutEffect(() => {
    if (selected.current === value && lastHeight.current === rowHeight && scroll.current && Math.abs(scroll.current.scrollTop - (value - min) * rowHeight) < rowHeight / 2) return;
    selected.current = value;
    lastHeight.current = rowHeight;
    setCenter(value);
    scroll.current?.scrollTo({ top: (value - min) * rowHeight, behavior: 'instant' });
  }, [value, min, max, rowHeight]);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  const select = (next: number) => {
    const bounded = Math.max(min, Math.min(max, next));
    clearTimeout(settleTimer.current);
    selected.current = bounded;
    setCenter(bounded);
    scroll.current?.scrollTo({ top: (bounded - min) * rowHeight, behavior: 'instant' });
    onChange(bounded);
  };
  const handleScroll = () => {
    const element = scroll.current;
    if (!element) return;
    const next = Math.max(min, Math.min(max, min + Math.round(element.scrollTop / rowHeight)));
    setCenter(next);
    if (selected.current !== next) {
      selected.current = next;
      onChange(next);
    }
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const offset = (selected.current - min) * rowHeight;
      if (Math.abs(element.scrollTop - offset) > 0.5) element.scrollTo({ top: offset, behavior: 'smooth' });
    }, 100);
  };
  const start = Math.max(min, center - 8);
  const end = Math.min(max, center + 8);
  return <div ref={scroll} role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value}${label}`}
    tabIndex={0} data-testid={`date-wheel-${unit}`} onScroll={handleScroll}
    onKeyDown={event => {
      const next = event.key === 'ArrowUp' ? value + 1 : event.key === 'ArrowDown' ? value - 1
        : event.key === 'PageUp' ? value + 10 : event.key === 'PageDown' ? value - 10
          : event.key === 'Home' ? min : event.key === 'End' ? max : undefined;
      if (next === undefined) return;
      event.preventDefault();
      select(next);
    }}
    style={{ flex: 1, height: rowHeight * visibleRows, overflowY: 'auto', overscrollBehaviorY: 'contain', scrollbarWidth: 'none', touchAction: 'pan-y', outlineOffset: -2, borderRadius: 12 }}>
    <div style={{ height: (max - min + 1 + paddingRows * 2) * rowHeight, position: 'relative' }}>
      {Array.from({ length: end - start + 1 }, (_, index) => start + index).map(item => {
        const distance = Math.abs(item - value);
        return <div key={item} aria-hidden="true" onClick={() => select(item)} data-testid={`date-wheel-${unit}-${item}`}
          style={{ position: 'absolute', top: (item - min + paddingRows) * rowHeight, width: '100%', height: rowHeight, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', userSelect: 'none', color: Colors.textDark, fontSize: distance === 0 ? 20 : 16, fontWeight: distance === 0 ? 500 : 400, opacity: distance === 0 ? 1 : distance === 1 ? 0.45 : 0.18, fontVariantNumeric: 'tabular-nums' }}>
          {unit === 'year' ? item : String(item).padStart(2, '0')}
        </div>;
      })}
    </div>
  </div>;
}
