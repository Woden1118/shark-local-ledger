export interface DateWheelProps {
  unit: 'year' | 'month' | 'day';
  label: string;
  value: number;
  min: number;
  max: number;
  rowHeight: number;
  visibleRows: number;
  onChange: (value: number) => void;
}
