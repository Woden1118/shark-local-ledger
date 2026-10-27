import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { View } from 'react-native';
import type { BottomBarFrameProps } from './BottomBarFrame';

const bottomInset = 'env(safe-area-inset-bottom, 0px)';
const subscribe = () => () => {};
const getHost = () => document.body;
const getServerHost = () => null;

export function BottomBarFrame({ children, style, contentHeight }: BottomBarFrameProps) {
  const host = useSyncExternalStore(subscribe, getHost, getServerHost);

  return (
    <>
      <div
        aria-hidden="true"
        style={{ height: `calc(${contentHeight}px + ${bottomInset})`, flexShrink: 0 }}
      />
      {host && createPortal(
        // Match the visible viewport used by the app and modals, including Safari
        // keyboard/toolbar changes. The spacer reserves exactly the dock height.
        <nav
          aria-label="底部导航"
          data-testid="bottom-tab-dock"
          style={{
            position: 'fixed',
            left: 'calc(var(--app-viewport-left, 0px) + var(--app-viewport-width, 100%) / 2)',
            transform: 'translateX(-50%)',
            width: 'var(--app-viewport-width, 100%)',
            maxWidth: 720,
            top: `calc(var(--app-viewport-top, 0px) + var(--app-viewport-height, 100dvh) - ${contentHeight}px - ${bottomInset})`,
            zIndex: 10,
            boxSizing: 'border-box',
            backgroundColor: '#FFFFFF',
            paddingBottom: bottomInset,
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}
        >
          <View style={style}>{children}</View>
        </nav>,
        host,
      )}
    </>
  );
}
