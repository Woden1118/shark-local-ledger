import { useEffect } from 'react';
import { useBookkeeping } from '../../context/BookkeepingContext';
export function AppearanceRuntime() {
  const { preferences } = useBookkeeping();
  useEffect(() => { document.documentElement.style.backgroundColor = preferences.accent; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', preferences.accent); }, [preferences.accent]);
  return null;
}
