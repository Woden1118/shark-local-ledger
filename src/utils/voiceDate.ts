import { calendarDateString, clampCalendarDate, daysInMonth, localDateString } from './calendar';

export interface TextSpan {
  start: number;
  end: number;
  text: string;
}

export interface VoiceDateParseResult {
  date: string;
  explicit: boolean;
  isFuzzy: boolean;
  hint?: string;
  matchedSpans: TextSpan[];
}

const WEEKDAY_MAP: Record<string, number> = {
  一: 0,
  '1': 0,
  二: 1,
  '2': 1,
  三: 2,
  '3': 2,
  四: 3,
  '4': 3,
  五: 4,
  '5': 4,
  六: 5,
  '6': 5,
  日: 6,
  天: 6,
  '7': 6,
};

const CN_DIGIT: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function parseSmallCnOrArabicInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  if (trimmed === '十') return 10;
  if (trimmed.length === 1 && trimmed in CN_DIGIT) return CN_DIGIT[trimmed];
  const tenIndex = trimmed.indexOf('十');
  if (tenIndex >= 0) {
    const tensChar = trimmed.slice(0, tenIndex);
    const onesChar = trimmed.slice(tenIndex + 1);
    const tens = tensChar ? CN_DIGIT[tensChar] : 1;
    const ones = onesChar ? CN_DIGIT[onesChar] : 0;
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  return null;
}

function parseIsoParts(iso: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    const fallback = localDateString();
    const parts = fallback.split('-').map(Number);
    return [parts[0], parts[1], parts[2]];
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = parseIsoParts(baseIso);
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(y, m - 1, d + deltaDays);
  return localDateString(date);
}

function weekdayIndexMon0(baseIso: string): number {
  const [y, m, d] = parseIsoParts(baseIso);
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(y, m - 1, d);
  return (date.getDay() + 6) % 7;
}

function previousMonth(year: number, month: number): [number, number] {
  return month === 1 ? [Math.max(1, year - 1), 12] : [year, month - 1];
}

function addSpan(spans: TextSpan[], start: number, text: string): void {
  if (!text) return;
  const end = start + text.length;
  if (spans.some(span => start < span.end && end > span.start)) return;
  spans.push({ start, end, text });
}

export function maskTextSpans(text: string, spans: readonly TextSpan[]): string {
  if (!spans.length) return text;
  const chars = Array.from(text);
  for (const span of spans) {
    const s = Math.max(0, span.start);
    const e = Math.min(chars.length, span.end);
    for (let i = s; i < e; i++) {
      chars[i] = ' ';
    }
  }
  return chars.join('');
}

export function parseVoiceDate(text: string, todayInput?: string): VoiceDateParseResult {
  const today = todayInput && /^\d{4}-\d{2}-\d{2}$/.test(todayInput) ? todayInput : localDateString();
  const [todayYear, todayMonth, todayDay] = parseIsoParts(today);
  const matchedSpans: TextSpan[] = [];

  // 1. Explicit YYYY年M月D日/号 or YYYY-M-D / YYYY/M/D
  const fullCnMatch = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/.exec(text);
  if (fullCnMatch && fullCnMatch.index !== undefined) {
    const y = Number(fullCnMatch[1]);
    const m = Number(fullCnMatch[2]);
    const d = Number(fullCnMatch[3]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      addSpan(matchedSpans, fullCnMatch.index, fullCnMatch[0]);
      return {
        date: calendarDateString(clampCalendarDate(y, m, d)),
        explicit: true,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  const fullIsoMatch = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text);
  if (fullIsoMatch && fullIsoMatch.index !== undefined) {
    const y = Number(fullIsoMatch[1]);
    const m = Number(fullIsoMatch[2]);
    const d = Number(fullIsoMatch[3]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      addSpan(matchedSpans, fullIsoMatch.index, fullIsoMatch[0]);
      return {
        date: calendarDateString(clampCalendarDate(y, m, d)),
        explicit: true,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  // 2. M月D日/号 (Arabic or Chinese numerals, optionally preceded by 去年/今年)
  const monthDayRegex = /(去年|今年)?(\d{1,2}|十[一二]?|[一二三四五六七八九])\s*月\s*(\d{1,2}|[二三]?十[一二三四五六七八九]?|[一二三四五六七八九])\s*[日号]/;
  const monthDayMatch = monthDayRegex.exec(text);
  if (monthDayMatch && monthDayMatch.index !== undefined) {
    const yearPrefix = monthDayMatch[1];
    const m = parseSmallCnOrArabicInt(monthDayMatch[2]);
    const d = parseSmallCnOrArabicInt(monthDayMatch[3]);
    if (m !== null && d !== null && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let y = yearPrefix === '去年' ? todayYear - 1 : todayYear;
      if (!yearPrefix) {
        const candidate = calendarDateString(clampCalendarDate(y, m, d));
        // If user says e.g. "12月20号" in January, assume previous year.
        const maxFuture = shiftIsoDays(today, 31);
        if (candidate > maxFuture) {
          y = todayYear - 1;
        }
      }
      addSpan(matchedSpans, monthDayMatch.index, monthDayMatch[0]);
      return {
        date: calendarDateString(clampCalendarDate(y, m, d)),
        explicit: true,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  // 3. Exact relative day expressions (check longer phrases first!)
  const exactRelatives: { pattern: RegExp; delta: number; explicit: boolean }[] = [
    { pattern: /大前天(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?/, delta: -3, explicit: true },
    { pattern: /(?:前天(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?|前晚)/, delta: -2, explicit: true },
    { pattern: /(?:昨天(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?|昨日|昨晚|昨早)/, delta: -1, explicit: true },
    { pattern: /(?:今天(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?|今日|今晚|今早|刚刚|刚才)/, delta: 0, explicit: true },
  ];

  for (const item of exactRelatives) {
    const match = item.pattern.exec(text);
    if (match && match.index !== undefined) {
      addSpan(matchedSpans, match.index, match[0]);
      return {
        date: shiftIsoDays(today, item.delta),
        explicit: item.explicit,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  // 4. Fuzzy relative expressions
  const fuzzyChecks: { pattern: RegExp; resolve: () => { date: string; hint: string } }[] = [
    {
      pattern: /上(?:个)?月底/,
      resolve: () => {
        const [py, pm] = previousMonth(todayYear, todayMonth);
        return {
          date: calendarDateString([py, pm, daysInMonth(py, pm)]),
          hint: '日期为模糊推断（上月底）',
        };
      },
    },
    {
      pattern: /上(?:个)?月初/,
      resolve: () => {
        const [py, pm] = previousMonth(todayYear, todayMonth);
        return {
          date: calendarDateString([py, pm, 1]),
          hint: '日期为模糊推断（上月初）',
        };
      },
    },
    {
      pattern: /(?:这个?|本)?月初/,
      resolve: () => ({
        date: calendarDateString([todayYear, todayMonth, 1]),
        hint: '日期为模糊推断（月初）',
      }),
    },
    {
      pattern: /上(?:个)?周末/,
      resolve: () => {
        const currentDow = weekdayIndexMon0(today); // 0=Mon..6=Sun
        // Last Saturday: go back to previous week's Saturday (index 5)
        const delta = -(currentDow + 2);
        return {
          date: shiftIsoDays(today, delta),
          hint: '日期为模糊推断（上周末）',
        };
      },
    },
    {
      pattern: /前两天/,
      resolve: () => ({
        date: shiftIsoDays(today, -2),
        hint: '日期为模糊推断（前两天）',
      }),
    },
    {
      pattern: /前(?:几天|些天)/,
      resolve: () => ({
        date: shiftIsoDays(today, -3),
        hint: '日期为模糊推断（前几天）',
      }),
    },
    {
      pattern: /前(?:一阵子?|阵子)/,
      resolve: () => ({
        date: shiftIsoDays(today, -5),
        hint: '日期为模糊推断（前一阵）',
      }),
    },
  ];

  for (const check of fuzzyChecks) {
    const match = check.pattern.exec(text);
    if (match && match.index !== undefined) {
      addSpan(matchedSpans, match.index, match[0]);
      const resolved = check.resolve();
      return {
        date: resolved.date,
        explicit: true,
        isFuzzy: true,
        hint: resolved.hint,
        matchedSpans,
      };
    }
  }

  // 5. Weekday expressions (上周三 / 这周五 / 礼拜二 / 星期天)
  const weekdayRegex = /(上个?|这个?|本)?(?:周|星期|礼拜)([一二三四五六日天1-7])/;
  const weekdayMatch = weekdayRegex.exec(text);
  if (weekdayMatch && weekdayMatch.index !== undefined) {
    const prefix = weekdayMatch[1] || '';
    const targetDow = WEEKDAY_MAP[weekdayMatch[2]];
    if (targetDow !== undefined) {
      const currentDow = weekdayIndexMon0(today);
      let delta = targetDow - currentDow;
      if (prefix.startsWith('上')) {
        delta = -(currentDow + 7 - targetDow);
      } else if (!prefix && targetDow > currentDow) {
        // Bare "周六买菜" spoken on Tuesday refers to the most recent Saturday
        delta -= 7;
      }
      addSpan(matchedSpans, weekdayMatch.index, weekdayMatch[0]);
      return {
        date: shiftIsoDays(today, delta),
        explicit: true,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  // 6. Standalone day-of-month (e.g. "15号交房租", "五号发的工资"), avoiding "1号店/2号线/3号楼"
  const dayOnlyRegex = /(?:^|[^\d一二三四五六七八九十百千万])(\d{1,2}|[二三]?十[一二三四五六七八九]?|[一二三四五六七八九])(号|日)(?![店线楼栋座房室门街路院站口台机码人位])/;
  const dayOnlyMatch = dayOnlyRegex.exec(text);
  if (dayOnlyMatch && dayOnlyMatch.index !== undefined) {
    const dayStr = dayOnlyMatch[1];
    const unitStr = dayOnlyMatch[2];
    const d = parseSmallCnOrArabicInt(dayStr);
    if (d !== null && d >= 1 && d <= 31) {
      const tokenStart = dayOnlyMatch.index + dayOnlyMatch[0].indexOf(dayStr);
      const tokenText = dayStr + unitStr;
      let targetYear = todayYear;
      let targetMonth = todayMonth;
      if (d > todayDay) {
        [targetYear, targetMonth] = previousMonth(todayYear, todayMonth);
      }
      addSpan(matchedSpans, tokenStart, tokenText);
      return {
        date: calendarDateString(clampCalendarDate(targetYear, targetMonth, d)),
        explicit: true,
        isFuzzy: false,
        matchedSpans,
      };
    }
  }

  // 7. Time-of-day only (早上/中午/下午/晚上): does NOT mark explicit=true so multi-clause dates can propagate!
  const todMatch = /(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里|半夜)/.exec(text);
  if (todMatch && todMatch.index !== undefined) {
    addSpan(matchedSpans, todMatch.index, todMatch[0]);
  }

  return {
    date: today,
    explicit: false,
    isFuzzy: false,
    matchedSpans,
  };
}
