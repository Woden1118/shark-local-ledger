import { VoiceFuzzyFlag } from '../types/voice';
import { maskTextSpans, TextSpan } from './voiceDate';

export interface VoiceAmountParseResult {
  amount: number | null;
  isFuzzy: boolean;
  fuzzyFlags: VoiceFuzzyFlag[];
  fuzzyHints: string[];
  amountSuggestions: number[];
  matchedSpans: TextSpan[];
}

const MAX_AMOUNT = 99_999_999;

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  壹: 1,
  二: 2,
  贰: 2,
  两: 2,
  俩: 2,
  三: 3,
  叁: 3,
  四: 4,
  肆: 4,
  五: 5,
  伍: 5,
  六: 6,
  陆: 6,
  七: 7,
  柒: 7,
  八: 8,
  捌: 8,
  九: 9,
  玖: 9,
};

const CN_UNIT: Record<string, number> = {
  十: 10,
  拾: 10,
  百: 100,
  佰: 100,
  千: 1000,
  仟: 1000,
  万: 10000,
  萬: 10000,
};

const NUM_CHARS = '0-9零〇一壹二贰两俩三叁四肆五伍六陆七柒八捌九玖十拾百佰千仟万萬点\\.';
const CN_SMALL_DIGITS = '一二两三四五六七八九';

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatYuan(value: number): string {
  const rounded = roundMoney(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
}

function uniqueSuggestions(values: number[]): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const raw of values) {
    const rounded = roundMoney(raw);
    if (!Number.isFinite(rounded) || rounded <= 0 || rounded > MAX_AMOUNT) continue;
    if (seen.has(rounded)) continue;
    seen.add(rounded);
    result.push(rounded);
    if (result.length >= 4) break;
  }
  return result;
}

/**
 * Parse a Chinese / Arabic spoken number (without currency suffix), supporting:
 * - Arabic decimals & units: 12.5, 1.5k, 2.3万, 1万2, 2百3, 1千5
 * - Chinese integers & decimals: 十二, 两百三 (230), 三百零五 (305), 八千五 (8500), 一万二 (12000), 十二点五 (12.5), 半百 (50)
 */
export function parseSpokenNumber(raw: string): number | null {
  const text = raw.trim().replace(/,/g, '');
  if (!text) return null;
  if (text === '半百') return 50;
  if (text === '半千') return 500;
  if (text === '半万') return 5000;

  // Mixed Arabic + k/w/千/万/百 (e.g. 1.5k, 2.3万, 1万2, 1千5, 2百3)
  const mixedShort = /^(\d+(?:\.\d+)?)\s*([kKwW万萬千仟百佰])(\d)?$/.exec(text);
  if (mixedShort) {
    const base = Number.parseFloat(mixedShort[1]);
    const unitChar = mixedShort[2];
    const trail = mixedShort[3] ? Number.parseInt(mixedShort[3], 10) : null;
    const mult =
      unitChar === 'k' || unitChar === 'K' || unitChar === '千' || unitChar === '仟'
        ? 1000
        : unitChar === 'w' || unitChar === 'W' || unitChar === '万' || unitChar === '萬'
          ? 10000
          : 100;
    if (!Number.isFinite(base)) return null;
    if (trail !== null && Number.isInteger(base)) {
      return roundMoney(base * mult + trail * (mult / 10));
    }
    return roundMoney(base * mult);
  }

  // Pure Arabic number
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const value = Number.parseFloat(text);
    return Number.isFinite(value) ? roundMoney(value) : null;
  }

  // Handle decimal 点 / . in Chinese numbers (e.g. 十二点五, 三点一四, 零点五)
  const dotMatch = /^([^点.]+)[点.]([0-9零〇一二三四五六七八九]+)$/.exec(text);
  if (dotMatch) {
    const rawInt = dotMatch[1].trim();
    const intPart = /^[0零〇]+$/.test(rawInt) ? 0 : parseSpokenNumber(rawInt);
    if (intPart === null) return null;
    let fracStr = '';
    for (const ch of dotMatch[2]) {
      if (/\d/.test(ch)) {
        fracStr += ch;
      } else if (ch in CN_DIGITS) {
        fracStr += String(CN_DIGITS[ch]);
      } else {
        return null;
      }
    }
    const combined = roundMoney(intPart + Number.parseFloat(`0.${fracStr}`));
    return combined > 0 ? combined : null;
  }

  // Pure Chinese numerals (including colloquial shorthand like 两百三 = 230, 八千五 = 8500, 一万二 = 12000)
  let total = 0;
  let section = 0;
  let current = 0;
  let hasDigit = false;
  let lastUnit = 0;
  let hadZero = false;

  for (const ch of text) {
    if (ch in CN_DIGITS) {
      const digit = CN_DIGITS[ch];
      if (digit === 0) {
        hadZero = true;
      } else {
        current = current * 10 + digit;
        hasDigit = true;
      }
      continue;
    }
    if (ch in CN_UNIT) {
      const unit = CN_UNIT[ch];
      if (unit === 10000) {
        section = (section + (hasDigit ? current : section === 0 ? 1 : 0)) * 10000;
        total += section;
        section = 0;
      } else {
        const factor = hasDigit ? current : unit === 10 && section === 0 && total === 0 ? 1 : 1;
        section += factor * unit;
      }
      current = 0;
      hasDigit = false;
      lastUnit = unit;
      hadZero = false;
      continue;
    }
    return null;
  }

  if (hasDigit) {
    // Colloquial shorthand: 两百三 -> 230, 八千五 -> 8500, 一万二 -> 12000
    if (!hadZero && lastUnit >= 100 && current >= 1 && current <= 9) {
      section += current * (lastUnit / 10);
    } else {
      section += current;
    }
  }

  const result = total + section;
  return result > 0 && Number.isFinite(result) ? roundMoney(result) : null;
}

/**
 * Parse spoken currency amount such as:
 * - 十二块五 (12.5), 八块五毛 (8.5), 三块二毛五 (3.25), 两块零五 (2.05)
 * - 五毛 (0.5), 两毛五 (0.25), 五分 (0.05)
 * - 35元, ¥88.5, 两百三块, 1.5k
 */
export function parseSpokenCurrency(raw: string): number | null {
  const text = raw.trim().replace(/^[¥￥]\s*/, '').replace(/钱$/, '');
  if (!text) return null;

  // Pattern A: <yuan>(块|元)[零〇]?<jiao>[毛角]?<fen>?分?
  const subDigit = '0-9一二两三四五六七八九';
  const parseSubDigit = (ch: string): number => (/\d/.test(ch) ? Number(ch) : CN_DIGITS[ch]);
  const yuanPattern = new RegExp(
    `^([${NUM_CHARS}kKwW]+|半百|半千|半万)(?:块钱|块|元)(?:[零〇]([${subDigit}])分?|([${subDigit}])分|([${subDigit}])(?:[毛角](?:([${subDigit}])分?)?)?)?$`
  );
  const yuanMatch = yuanPattern.exec(text);
  if (yuanMatch) {
    const yuan = parseSpokenNumber(yuanMatch[1]);
    if (yuan === null) return null;
    let extra = 0;
    if (yuanMatch[2]) {
      // e.g. 两块零五 / 两块零五分 -> 2.05
      extra += parseSubDigit(yuanMatch[2]) * 0.01;
    } else if (yuanMatch[3]) {
      // e.g. 两块五分 -> 2.05
      extra += parseSubDigit(yuanMatch[3]) * 0.01;
    } else if (yuanMatch[4]) {
      // e.g. 十二块五 -> 12.5, 八块五毛 -> 8.5, 三块二毛五 -> 3.25
      extra += parseSubDigit(yuanMatch[4]) * 0.1;
      if (yuanMatch[5]) {
        extra += parseSubDigit(yuanMatch[5]) * 0.01;
      }
    }
    return roundMoney(yuan + extra);
  }

  // Pattern B: sub-yuan only (五毛, 两毛五, 五分, 5角)
  const jiaoFenMatch = /^([0-9一二两三四五六七八九])[毛角]([0-9一二两三四五六七八九])?分?$/.exec(text);
  if (jiaoFenMatch) {
    const jiao = /\d/.test(jiaoFenMatch[1]) ? Number(jiaoFenMatch[1]) : CN_DIGITS[jiaoFenMatch[1]];
    const fen = jiaoFenMatch[2]
      ? /\d/.test(jiaoFenMatch[2])
        ? Number(jiaoFenMatch[2])
        : CN_DIGITS[jiaoFenMatch[2]]
      : 0;
    return roundMoney(jiao * 0.1 + fen * 0.01);
  }

  const fenOnlyMatch = /^([0-9一二两三四五六七八九])分钱?$/.exec(text);
  if (fenOnlyMatch) {
    const fen = /\d/.test(fenOnlyMatch[1]) ? Number(fenOnlyMatch[1]) : CN_DIGITS[fenOnlyMatch[1]];
    return roundMoney(fen * 0.01);
  }

  // Pattern C: plain spoken number without currency unit
  return parseSpokenNumber(text);
}

function buildApproxSuggestions(base: number, mode: 'over' | 'under' | 'around'): number[] {
  let step: number;
  if (base < 10) step = 1;
  else if (base < 30) step = 2;
  else if (base < 100) step = 5;
  else if (base < 500) step = 10;
  else if (base < 2000) step = 50;
  else step = 100;

  if (mode === 'over') {
    const est = roundMoney(base + step);
    const bigStep = base >= 100 ? step * 5 : step * 2;
    return uniqueSuggestions([base, est, roundMoney(base + step * 2), roundMoney(base + bigStep)]);
  }
  if (mode === 'under') {
    const est = roundMoney(Math.max(1, base - step));
    const close = roundMoney(Math.max(1, base - Math.max(1, Math.round(step * 0.4))));
    return uniqueSuggestions([roundMoney(Math.max(1, base - step * 2)), est, close, base]);
  }
  return uniqueSuggestions([roundMoney(Math.max(0.5, base - step)), base, roundMoney(base + step)]);
}

function extractHeadcount(text: string): { count: number | null; span: TextSpan | null } {
  const patterns: RegExp[] = [
    /(?:一共|总共|共|我们|咱们|和朋友|跟朋友|跟同事|和同事)?(\d{1,2}|[两俩二三四五六七八九十])(?:个|位)?人/,
    /(\d{1,2}|[两俩二三四五六七八九十])人(?:一起|AA|aa|平摊|均摊)/,
    /(?:AA|aa|平摊|均摊)(?:给)?(\d{1,2}|[两俩二三四五六七八九十])(?:个|位)?人?/,
    /(?:俩人|两个人|两人)/,
  ];
  for (const regex of patterns) {
    const match = regex.exec(text);
    if (match && match.index !== undefined) {
      if (!match[1]) {
        return { count: 2, span: { start: match.index, end: match.index + match[0].length, text: match[0] } };
      }
      const n = parseSpokenNumber(match[1]);
      if (n !== null && Number.isInteger(n) && n >= 2 && n <= 30) {
        return { count: n, span: { start: match.index, end: match.index + match[0].length, text: match[0] } };
      }
    }
  }
  return { count: null, span: null };
}

function collectNonMoneyQuantitySpans(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  // People / counts / ordinals / item quantities that are NOT currency
  const patterns = [
    /(?:\d{1,2}|[一二两俩三四五六七八九十])(?:个|位)人/g,
    /(?:俩人|两人)/g,
    /(?:\d{1,2}|[一二两三四五六七八九十])(?:杯|碗|份|顿|斤|瓶|罐|盒|包|袋|张|本|件|双|条|次|套|箱|把|支|只|颗|盘|串|趟|回|遍|间|晚|天|周|个月|年|公里|千米|米|小时|分钟)/g,
    /第(?:\d{1,2}|[一二三四五六七八九十])/g,
    /(?:92|95|98)号?(?:汽油|油)/g,
    /(?:苹果|iPhone|华为|Mate|小米)\s*\d{1,2}/gi,
  ];
  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      spans.push({ start: match.index, end: match.index + match[0].length, text: match[0] });
    }
  }
  return spans;
}

function applyAaAdjustment(
  text: string,
  base: VoiceAmountParseResult,
  headcount: { count: number | null; span: TextSpan | null }
): VoiceAmountParseResult {
  if (base.amount === null) return base;
  const hasAa = /(?:AA|aa|平摊|均摊|A了|平分)/.test(text);
  if (!hasAa) return base;

  const alreadyPerPerson = /(?:每人|人均|各付|各花|各自|我A了|我出了|我摊了|我平摊)/.test(text);
  const matchedSpans = [...base.matchedSpans];
  if (headcount.span) matchedSpans.push(headcount.span);

  if (alreadyPerPerson) {
    return {
      ...base,
      fuzzyFlags: [...new Set<VoiceFuzzyFlag>([...base.fuzzyFlags, 'aa_split'])],
      fuzzyHints: [...base.fuzzyHints, '已按 AA 人均金额记录'],
      matchedSpans,
    };
  }

  if (headcount.count && headcount.count >= 2) {
    const total = base.amount;
    const perPerson = roundMoney(total / headcount.count);
    return {
      amount: perPerson,
      isFuzzy: true,
      fuzzyFlags: [...new Set<VoiceFuzzyFlag>([...base.fuzzyFlags, 'aa_split'])],
      fuzzyHints: [
        ...base.fuzzyHints,
        `AA 均摊：${formatYuan(total)} ÷ ${headcount.count} = ${formatYuan(perPerson)} 元`,
      ],
      amountSuggestions: uniqueSuggestions([perPerson, total, ...base.amountSuggestions]),
      matchedSpans,
    };
  }

  const total = base.amount;
  return {
    amount: total,
    isFuzzy: true,
    fuzzyFlags: [...new Set<VoiceFuzzyFlag>([...base.fuzzyFlags, 'aa_split', 'fuzzy_amount'])],
    fuzzyHints: [...base.fuzzyHints, '提及 AA 未说明人数，暂按总额记录，可点下方快捷均摊'],
    amountSuggestions: uniqueSuggestions([total / 2, total / 3, total / 4, total]),
    matchedSpans,
  };
}

export function parseVoiceAmount(
  text: string,
  dateSpans: readonly TextSpan[] = []
): VoiceAmountParseResult {
  const maskedForDates = maskTextSpans(text, dateSpans);
  const headcount = extractHeadcount(maskedForDates);
  const hasTotalKeyword = /(?:一共|总共|合计|总计|共计|共花|共付|共)/.test(maskedForDates);

  // 1. Unit × Quantity calculation (only when NOT explicitly total)
  // e.g. "两杯奶茶每杯18", "买了3斤苹果每斤8块", "每张门票45买了3张"
  const unitChars = '杯|碗|份|斤|瓶|罐|盒|包|袋|张|本|件|双|条|次|套|箱|把|支|只|颗|盘|串|个';
  if (!hasTotalKeyword) {
    const unitPricePart = `[${NUM_CHARS}]+(?:块钱|(?:块|元)(?:[零〇]?[0-9一二两三四五六七八九](?:[毛角](?:[0-9一二两三四五六七八九]分?)?)?)?|[毛角])?`;
    const qtyThenUnit = new RegExp(
      `(\\d{1,3}|[一二两三四五六七八九十]+)(${unitChars})[^。，；,;]{0,12}?每(?:\\2|个|份|件|杯|斤|张|瓶|盒|袋|次)?(?:花了|要|是)?(${unitPricePart})`
    );
    const unitThenQty = new RegExp(
      `每(${unitChars})[^。，；,;0-9零〇一壹二贰两俩三叁四肆五伍六陆七柒八捌九玖十拾百佰千仟万萬]{0,8}?(${unitPricePart})[^。，；,;]{0,12}?(\\d{1,3}|[一二两三四五六七八九十]+)\\1`
    );

    const m1 = qtyThenUnit.exec(maskedForDates);
    if (m1 && m1.index !== undefined) {
      const qty = parseSpokenNumber(m1[1]);
      const unitPrice = parseSpokenCurrency(m1[3]);
      if (qty !== null && qty >= 2 && qty <= 999 && unitPrice !== null && unitPrice > 0) {
        const total = roundMoney(qty * unitPrice);
        if (total <= MAX_AMOUNT) {
          const span: TextSpan = { start: m1.index, end: m1.index + m1[0].length, text: m1[0] };
          return applyAaAdjustment(
            maskedForDates,
            {
              amount: total,
              isFuzzy: false,
              fuzzyFlags: ['quantity_calc'],
              fuzzyHints: [`单价计算：${formatYuan(qty)} × ${formatYuan(unitPrice)} = ${formatYuan(total)} 元`],
              amountSuggestions: uniqueSuggestions([total, unitPrice]),
              matchedSpans: [span],
            },
            headcount
          );
        }
      }
    }

    const m2 = unitThenQty.exec(maskedForDates);
    if (m2 && m2.index !== undefined) {
      const unitPrice = parseSpokenCurrency(m2[2]);
      const qty = parseSpokenNumber(m2[3]);
      if (qty !== null && qty >= 2 && qty <= 999 && unitPrice !== null && unitPrice > 0) {
        const total = roundMoney(qty * unitPrice);
        if (total <= MAX_AMOUNT) {
          const span: TextSpan = { start: m2.index, end: m2.index + m2[0].length, text: m2[0] };
          return applyAaAdjustment(
            maskedForDates,
            {
              amount: total,
              isFuzzy: false,
              fuzzyFlags: ['quantity_calc'],
              fuzzyHints: [`单价计算：${formatYuan(qty)} × ${formatYuan(unitPrice)} = ${formatYuan(total)} 元`],
              amountSuggestions: uniqueSuggestions([total, unitPrice]),
              matchedSpans: [span],
            },
            headcount
          );
        }
      }
    }
  }

  // Mask non-money quantity spans & headcount before fuzzy/exact amount matching
  const nonMoneySpans = collectNonMoneyQuantitySpans(maskedForDates);
  if (headcount.span) nonMoneySpans.push(headcount.span);
  const cleaned = maskTextSpans(maskedForDates, nonMoneySpans);

  // 2. Explicit numeric range: "30到40块", "30-40元", "30~40", "三十到四十块"
  const explicitRangeRegex = new RegExp(
    `(?:大概|大约|约|差不多)?([${NUM_CHARS}]+)\\s*(?:到|至|-|~|～)\\s*([${NUM_CHARS}]+)(?:块钱|块|元)?`
  );
  const explicitRange = explicitRangeRegex.exec(cleaned);
  if (explicitRange && explicitRange.index !== undefined) {
    const low = parseSpokenNumber(explicitRange[1]);
    const high = parseSpokenNumber(explicitRange[2]);
    if (low !== null && high !== null && low > 0 && high > low && high <= MAX_AMOUNT) {
      const mid = roundMoney((low + high) / 2);
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: mid,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为估算区间（约 ${formatYuan(low)}~${formatYuan(high)} 元）`],
          amountSuggestions: uniqueSuggestions([low, mid, high]),
          matchedSpans: [{ start: explicitRange.index, end: explicitRange.index + explicitRange[0].length, text: explicitRange[0] }],
        },
        headcount
      );
    }
  }

  // 3. Chinese colloquial adjacent digit range: 三四十, 一两百, 两三百, 七八十, 五六块, 一两千
  const adjUnitRegex = new RegExp(
    `(?:大概|大约|约|差不多)?([${CN_SMALL_DIGITS}])([${CN_SMALL_DIGITS}])([十百千万])(?:块钱|块|元|左右)?`
  );
  const adjUnitMatch = adjUnitRegex.exec(cleaned);
  if (adjUnitMatch && adjUnitMatch.index !== undefined) {
    const d1 = CN_DIGITS[adjUnitMatch[1]];
    const d2 = CN_DIGITS[adjUnitMatch[2]];
    const unit = CN_UNIT[adjUnitMatch[3]];
    if (d1 && d2 && d2 === d1 + 1 && unit) {
      const low = d1 * unit;
      const high = d2 * unit;
      const mid = roundMoney((low + high) / 2);
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: mid,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为估算区间（约 ${formatYuan(low)}~${formatYuan(high)} 元）`],
          amountSuggestions: uniqueSuggestions([low, mid, high]),
          matchedSpans: [{ start: adjUnitMatch.index, end: adjUnitMatch.index + adjUnitMatch[0].length, text: adjUnitMatch[0] }],
        },
        headcount
      );
    }
  }

  // Adjacent small yuan range: 五六块, 三四元, 七八块钱
  const adjSmallRegex = new RegExp(
    `(?:大概|大约|约|差不多)?([${CN_SMALL_DIGITS}])([${CN_SMALL_DIGITS}])(?:块钱|块|元)`
  );
  const adjSmallMatch = adjSmallRegex.exec(cleaned);
  if (adjSmallMatch && adjSmallMatch.index !== undefined) {
    const d1 = CN_DIGITS[adjSmallMatch[1]];
    const d2 = CN_DIGITS[adjSmallMatch[2]];
    if (d1 && d2 && d2 === d1 + 1) {
      const mid = roundMoney((d1 + d2) / 2);
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: mid,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为估算区间（约 ${d1}~${d2} 元）`],
          amountSuggestions: uniqueSuggestions([d1, mid, d2]),
          matchedSpans: [{ start: adjSmallMatch.index, end: adjSmallMatch.index + adjSmallMatch[0].length, text: adjSmallMatch[0] }],
        },
        headcount
      );
    }
  }

  // 4. Indeterminate "几" expressions: 十几块, 二十几, 几十块, 几百块, 几千块, 几块钱
  const tensJiMatch = /(?:大概|大约|约|差不多)?([二三四五六七八九])?十[几来](?:块钱|块|元)?/.exec(cleaned);
  if (tensJiMatch && tensJiMatch.index !== undefined) {
    const tens = tensJiMatch[1] ? CN_DIGITS[tensJiMatch[1]] * 10 : 10;
    const est = tens + 5;
    const suggestions = tens === 10 ? [12, 15, 18] : [tens + 2, tens + 5, tens + 8];
    return applyAaAdjustment(
      maskedForDates,
      {
        amount: est,
        isFuzzy: true,
        fuzzyFlags: ['fuzzy_amount'],
        fuzzyHints: [`金额为模糊估算（约 ${tens}~${tens + 9} 元）`],
        amountSuggestions: uniqueSuggestions(suggestions),
        matchedSpans: [{ start: tensJiMatch.index, end: tensJiMatch.index + tensJiMatch[0].length, text: tensJiMatch[0] }],
      },
      headcount
    );
  }

  const jiUnitMatch = /(?:大概|大约|约|差不多)?几(十|百|千|万)?(?:块钱|块|元)/.exec(cleaned) ||
    /(?:大概|大约|约|差不多)?几(十|百|千|万)(?:多)?(?:块钱|块|元)?/.exec(cleaned);
  if (jiUnitMatch && jiUnitMatch.index !== undefined) {
    const unit = jiUnitMatch[1];
    let est = 5;
    let suggestions = [3, 5, 8];
    let label = '几元';
    if (unit === '十') {
      est = 50;
      suggestions = [30, 50, 80];
      label = '几十元';
    } else if (unit === '百') {
      est = 300;
      suggestions = [200, 300, 500];
      label = '几百元';
    } else if (unit === '千') {
      est = 2000;
      suggestions = [1000, 2000, 3000];
      label = '几千元';
    } else if (unit === '万') {
      est = 20000;
      suggestions = [10000, 20000, 30000];
      label = '几万元';
    }
    return applyAaAdjustment(
      maskedForDates,
      {
        amount: est,
        isFuzzy: true,
        fuzzyFlags: ['fuzzy_amount'],
        fuzzyHints: [`金额为模糊估算（${label}，建议核对）`],
        amountSuggestions: uniqueSuggestions(suggestions),
        matchedSpans: [{ start: jiUnitMatch.index, end: jiUnitMatch.index + jiUnitMatch[0].length, text: jiUnitMatch[0] }],
      },
      headcount
    );
  }

  // 5. Approximate qualified numbers: "一百多", "二十来块", "两百出头", "不到五十", "将近两百", "大概50", "80左右"
  const overRegex = new RegExp(
    `(?:大概|大约|约|差不多)?([${NUM_CHARS}kKwW]+)(多|来|出头|余)(?:块钱|块|元)?`
  );
  const overMatch = overRegex.exec(cleaned);
  if (overMatch && overMatch.index !== undefined) {
    const base = parseSpokenNumber(overMatch[1]);
    if (base !== null && base > 0 && base <= MAX_AMOUNT) {
      const qualifier = overMatch[2];
      const suggestions = buildApproxSuggestions(base, 'over');
      const est = suggestions[1] ?? base;
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: est,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为估算值（${formatYuan(base)} ${qualifier}）`],
          amountSuggestions: suggestions,
          matchedSpans: [{ start: overMatch.index, end: overMatch.index + overMatch[0].length, text: overMatch[0] }],
        },
        headcount
      );
    }
  }

  const underRegex = new RegExp(
    `(不到|快到|快|将近|接近|近|差一点)([${NUM_CHARS}kKwW]+)(?:块钱|块|元)?`
  );
  const underMatch = underRegex.exec(cleaned);
  if (underMatch && underMatch.index !== undefined) {
    const base = parseSpokenNumber(underMatch[2]);
    if (base !== null && base > 1 && base <= MAX_AMOUNT) {
      const suggestions = buildApproxSuggestions(base, 'under');
      const est = suggestions[1] ?? roundMoney(base * 0.9);
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: est,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为估算值（${underMatch[1]}${formatYuan(base)} 元）`],
          amountSuggestions: suggestions,
          matchedSpans: [{ start: underMatch.index, end: underMatch.index + underMatch[0].length, text: underMatch[0] }],
        },
        headcount
      );
    }
  }

  const aroundPrefixRegex = new RegExp(
    `(大概|大约|约|差不多|估计)([¥￥]?[${NUM_CHARS}kKwW]+(?:块钱|块[0-9一二两三四五六七八九]?[毛角]?|元|[毛角])?)(?:左右|上下)?`
  );
  const aroundPrefixMatch = aroundPrefixRegex.exec(cleaned);
  if (aroundPrefixMatch && aroundPrefixMatch.index !== undefined) {
    const val = parseSpokenCurrency(aroundPrefixMatch[2]);
    if (val !== null && val > 0 && val <= MAX_AMOUNT) {
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: val,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为约数估算（约 ${formatYuan(val)} 元）`],
          amountSuggestions: buildApproxSuggestions(val, 'around'),
          matchedSpans: [{ start: aroundPrefixMatch.index, end: aroundPrefixMatch.index + aroundPrefixMatch[0].length, text: aroundPrefixMatch[0] }],
        },
        headcount
      );
    }
  }

  const aroundSuffixRegex = new RegExp(
    `([¥￥]?[${NUM_CHARS}kKwW]+(?:块钱|块[0-9一二两三四五六七八九]?[毛角]?|元|[毛角])?)(左右|上下)`
  );
  const aroundSuffixMatch = aroundSuffixRegex.exec(cleaned);
  if (aroundSuffixMatch && aroundSuffixMatch.index !== undefined) {
    const val = parseSpokenCurrency(aroundSuffixMatch[1]);
    if (val !== null && val > 0 && val <= MAX_AMOUNT) {
      return applyAaAdjustment(
        maskedForDates,
        {
          amount: val,
          isFuzzy: true,
          fuzzyFlags: ['fuzzy_amount'],
          fuzzyHints: [`金额为约数估算（${formatYuan(val)} 元${aroundSuffixMatch[2]}）`],
          amountSuggestions: buildApproxSuggestions(val, 'around'),
          matchedSpans: [{ start: aroundSuffixMatch.index, end: aroundSuffixMatch.index + aroundSuffixMatch[0].length, text: aroundSuffixMatch[0] }],
        },
        headcount
      );
    }
  }

  // 6. Exact currency-tagged amount (highest confidence)
  const subDigit = '0-9一二两三四五六七八九';
  const subYuanTail = `(?:[零〇][${subDigit}]分?|[${subDigit}]分|[${subDigit}](?:[毛角](?:[${subDigit}]分?)?)?)?钱?`;
  const currencyRegex = new RegExp(
    `(?:[¥￥]\\s*\\d+(?:\\.\\d{1,2})?|(?:[${NUM_CHARS}kKwW]+|半百|半千|半万)(?:块钱|(?:块|元)${subYuanTail})|[${subDigit}][毛角](?:[${subDigit}]分?)?钱?|[${subDigit}]分钱?)`,
    'g'
  );
  let bestExact: { value: number; span: TextSpan } | null = null;
  let cMatch: RegExpExecArray | null;
  while ((cMatch = currencyRegex.exec(cleaned)) !== null) {
    const val = parseSpokenCurrency(cMatch[0]);
    if (val !== null && val > 0 && val <= MAX_AMOUNT) {
      bestExact = {
        value: val,
        span: { start: cMatch.index, end: cMatch.index + cMatch[0].length, text: cMatch[0] },
      };
    }
  }
  if (bestExact) {
    return applyAaAdjustment(
      maskedForDates,
      {
        amount: bestExact.value,
        isFuzzy: false,
        fuzzyFlags: [],
        fuzzyHints: [],
        amountSuggestions: [],
        matchedSpans: [bestExact.span],
      },
      headcount
    );
  }

  // 7. Standalone Arabic or Chinese number without currency unit (e.g. "打车35", "发工资八千五", "房租两千三")
  const bareRegex = new RegExp(
    `(?:\\d+(?:\\.\\d{1,2})?(?:[kKwW万萬千仟百佰]\\d?)?|[零〇一壹二贰两三叁四肆五伍六陆七柒八捌九玖十拾百佰千仟万萬点]{1,10}|半百|半千|半万)`,
    'g'
  );
  let bestBare: { value: number; span: TextSpan; score: number } | null = null;
  let bMatch: RegExpExecArray | null;
  while ((bMatch = bareRegex.exec(cleaned)) !== null) {
    const token = bMatch[0];
    // Ignore lone single-char filler like "一" inside words like "一下/一点/一起/一般"
    const nextChar = cleaned[bMatch.index + token.length] || '';
    const prevChar = bMatch.index > 0 ? cleaned[bMatch.index - 1] : '';
    if (token === '一' && /[下点起般顿直定块些次个会儿声趟]/.test(nextChar)) continue;
    if (token === '二' && /[手维]/.test(nextChar)) continue;
    if (token === '三' && /[餐明治]/.test(nextChar)) continue;
    if (token === '四' && /[季川件]/.test(nextChar)) continue;
    if (token === '五' && /[一金谷]/.test(nextChar)) continue;
    if (token === '七' && /[夕天]/.test(nextChar)) continue;
    if (token === '八' && /[宝爪]/.test(nextChar)) continue;
    if (token === '十' && /[分足]/.test(nextChar)) continue;
    if (token === '百' && /[货度合]/.test(nextChar)) continue;
    if (token === '千' && /[万层]/.test(nextChar)) continue;
    if (token === '万' && /[一达]/.test(nextChar)) continue;
    if (token === '点' || token === '零' || token === '〇') continue;
    if (prevChar === '第' || nextChar === '号' || nextChar === '楼') continue;

    const val = parseSpokenNumber(token);
    if (val === null || val <= 0 || val > MAX_AMOUNT) continue;

    let score = 10;
    if (/\d/.test(token)) score += 12;
    if (/[百千万kKwW]/.test(token)) score += 10;
    // Boost if preceded by spend/earn cue
    const before = cleaned.slice(Math.max(0, bMatch.index - 4), bMatch.index);
    if (/(?:花了|花|付了|付|用了|一共|总共|共|收了|收到|发了|赚了|充了|交了|给了|工资|奖金|报销|房租|打车|吃饭|聚餐|买)/.test(before)) {
      score += 15;
    }
    // Prefer later money token in Chinese sentences (e.g. "买咖啡35")
    score += bMatch.index / Math.max(1, cleaned.length);

    if (!bestBare || score > bestBare.score) {
      bestBare = {
        value: val,
        span: { start: bMatch.index, end: bMatch.index + token.length, text: token },
        score,
      };
    }
  }

  if (bestBare) {
    return applyAaAdjustment(
      maskedForDates,
      {
        amount: bestBare.value,
        isFuzzy: false,
        fuzzyFlags: [],
        fuzzyHints: [],
        amountSuggestions: [],
        matchedSpans: [bestBare.span],
      },
      headcount
    );
  }

  // 8. Missing amount
  return {
    amount: null,
    isFuzzy: true,
    fuzzyFlags: ['missing_amount'],
    fuzzyHints: ['未识别到金额，请手动补充'],
    amountSuggestions: [],
    matchedSpans: [],
  };
}
