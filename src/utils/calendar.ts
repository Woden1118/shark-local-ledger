export function localDateString(date = new Date()): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function monthDays(year: number, month: number): (number | null)[] {
  // Use local noon and setFullYear to handle DST and years below 100.
  const first = new Date(2000, 0, 1, 12);
  first.setFullYear(year, month - 1, 1);
  const last = new Date(first);
  last.setMonth(last.getMonth() + 1, 0);
  const days: (number | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; day <= last.getDate(); day++) days.push(day);
  while (days.length < 42) days.push(null);
  return days;
}

export function shiftMonth(year: number, month: number, delta: number): [number, number] {
  const total = Math.max(12, Math.min(9999 * 12 + 11, year * 12 + month - 1 + delta));
  return [Math.floor(total / 12), total % 12 + 1];
}
