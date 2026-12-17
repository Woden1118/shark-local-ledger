import { useEffect } from 'react';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { DEFAULT_HEADER_TITLE } from '../../utils/advanced';
export function AppearanceRuntime() {
  const { preferences } = useBookkeeping();
  useEffect(() => {
    document.documentElement.style.backgroundColor = preferences.accent;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', preferences.accent);
    document.title = preferences.headerTitle || DEFAULT_HEADER_TITLE;
  }, [preferences.accent, preferences.headerTitle]);
  return null;
}
