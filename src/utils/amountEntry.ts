// Keep the entry calculator in integer cents, so 0.1 + 0.2 is exactly 0.30.
export const MAX_ENTRY_CENTS = 9_999_999_999; // ¥99,999,999.99

export type AmountResult = { cents: number | null; error: string };

function operandCents(value: string): number | null {
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) return null;
  const [whole, decimals = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_ENTRY_CENTS ? cents : null;
}

export function calculateAmount(expression: string): AmountResult {
  const match = /^(\d+(?:\.\d{0,2})?)(?:([+-])(\d+(?:\.\d{0,2})?))?$/.exec(expression);
  if (!match) return { cents: null, error: '请先完成金额计算' };
  const first = operandCents(match[1]);
  const second = match[3] === undefined ? 0 : operandCents(match[3]);
  if (first === null || second === null) return { cents: null, error: '金额过大，请减少金额' };
  const cents = match[2] === '+' ? first + second : match[2] === '-' ? first - second : first;
  if (cents < 0) return { cents: null, error: '金额不能为负数' };
  if (cents > MAX_ENTRY_CENTS) return { cents: null, error: '金额过大，请减少金额' };
  return { cents, error: '' };
}

export function pressAmountKey(expression: string, key: string, replaceExisting = false): { expression: string; error: string } {
  if (key === '清除') return { expression: '0', error: '' };
  if (key === '⌫') return { expression: expression.length > 1 ? expression.slice(0, -1) : '0', error: '' };
  if (key === '=') {
    const result = calculateAmount(expression);
    return result.cents === null ? { expression, error: result.error } : { expression: (result.cents / 100).toString(), error: '' };
  }
  if (key === '+' || key === '-') {
    if (/[+-]$/.test(expression)) return { expression: expression.slice(0, -1) + key, error: '' };
    if (/[+-]/.test(expression)) {
      const result = calculateAmount(expression);
      return result.cents === null ? { expression, error: result.error } : { expression: `${result.cents / 100}${key}`, error: '' };
    }
    return { expression: `${expression}${key}`, error: '' };
  }

  const base = replaceExisting && (key === '.' || /^[0-9]$/.test(key)) ? '0' : expression;
  const split = Math.max(base.lastIndexOf('+'), base.lastIndexOf('-'));
  const segment = base.slice(split + 1);
  if (key === '.') {
    if (segment.includes('.')) return { expression: base, error: '' };
    return { expression: `${base}${segment ? '' : '0'}.`, error: '' };
  }
  if (!/^[0-9]$/.test(key)) return { expression, error: '' };
  if (segment.includes('.') && segment.split('.')[1].length >= 2) return { expression: base, error: '' };
  const next = segment === '0' ? base.slice(0, -1) + key : base + key;
  // Reject an oversized operand before it can turn into exponent notation.
  const nextSegment = next.slice(split + 1);
  if (operandCents(nextSegment) === null) return { expression: base, error: '金额过大，请减少金额' };
  return { expression: next, error: '' };
}
