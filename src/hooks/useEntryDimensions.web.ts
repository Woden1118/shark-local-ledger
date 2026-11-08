import { useWindowDimensions } from 'react-native';

/** Keyboard resize changes available space, not the entry form's size class. */
export function useEntryDimensions() {
  const dimensions = useWindowDimensions();
  if (typeof document === 'undefined') return dimensions;
  const style = document.documentElement.style;
  const viewportHeight = parseFloat(style.getPropertyValue('--app-viewport-height'));
  const keyboardHeight = parseFloat(style.getPropertyValue('--app-keyboard-height')) || 0;
  return { ...dimensions, height: viewportHeight > 0 ? viewportHeight + keyboardHeight : dimensions.height };
}
