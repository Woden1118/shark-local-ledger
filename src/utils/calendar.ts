export function localDateString(date = new Date()): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export type CalendarDate = [year: number, month: number, day: number];

export function daysInMonth(year: number, month: number): number {
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(year, month, 0);
  return date.getDate();
}

export function clampCalendarDate(year: number, month: number, day: number): CalendarDate {
  const y = Math.max(1, Math.min(9999, Math.trunc(year)));
  const m = Math.max(1, Math.min(12, Math.trunc(month)));
  return [y, m, Math.max(1, Math.min(daysInMonth(y, m), Math.trunc(day)))];
}

export function calendarDateString([year, month, day]: CalendarDate): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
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
