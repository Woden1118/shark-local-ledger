import React, { useRef, useState } from 'react';
import type { SwipeableRowProps } from './SwipeableRow';
const ACTIONS_WIDTH = 72;

export function SwipeableRow({ children, actions, open, onOpenChange }: SwipeableRowProps) {
  const gesture = useRef({ x: 0, y: 0, start: 0, active: false, dragging: false, vertical: false });
  const [offset, setOffset] = useState<number | null>(null);
  const suppressClick = useRef(false);
  const end = (cancelled: boolean) => {
    const g = gesture.current;
    if (!g.active) return;
    g.active = false;
    if (g.dragging && !cancelled) onOpenChange((offset ?? g.start) < -ACTIONS_WIDTH / 3);
    setOffset(null);
  };
  return <div style={{ position: 'relative', overflow: 'hidden' }} data-testid="swipeable-transaction" data-open={open}>
    <div aria-hidden={!open} style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: ACTIONS_WIDTH, display: 'flex', visibility: open || offset !== null ? 'visible' : 'hidden', pointerEvents: open ? 'auto' : 'none' }}>{actions}</div>
    <div
      style={{ transform: `translateX(${offset ?? (open ? -ACTIONS_WIDTH : 0)}px)`, transition: offset === null ? 'transform 160ms ease-out' : 'none', touchAction: 'pan-y pinch-zoom', userSelect: 'none' }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        gesture.current = { x: event.clientX, y: event.clientY, start: open ? -ACTIONS_WIDTH : 0, active: true, dragging: false, vertical: false };
      }}
      onPointerMove={event => {
        const g = gesture.current;
        if (!g.active || g.vertical) return;
        const dx = event.clientX - g.x, dy = event.clientY - g.y;
        if (!g.dragging) {
          if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { g.vertical = true; return; }
          if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
          g.dragging = true;
          suppressClick.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        setOffset(Math.max(-ACTIONS_WIDTH, Math.min(0, g.start + dx)));
      }}
      onPointerUp={() => end(false)}
      onPointerCancel={() => end(true)}
      onLostPointerCapture={event => {
        // Touch starts with implicit capture on a nested button/text. Moving
        // capture to this row emits a bubbling loss on that child, not a cancel.
        if (event.target === event.currentTarget) end(true);
      }}
      onClickCapture={event => {
        if (suppressClick.current || open) {
          event.preventDefault(); event.stopPropagation();
          if (!suppressClick.current) onOpenChange(false);
          suppressClick.current = false;
        }
      }}
    >{children}</div>
  </div>;
}
