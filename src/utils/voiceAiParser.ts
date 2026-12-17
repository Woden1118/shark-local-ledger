import { Category, Transaction, TransactionType } from '../types';
import {
  VoiceAiConfig,
  VoiceCategoryCandidate,
  VoiceConfidenceLevel,
  VoiceDraftItem,
  VoiceFuzzyFlag,
  VoiceParseContext,
  VoiceParseResult,
} from '../types/voice';
import { normalizeBaseUrl } from '../database/voiceAiConfig';
import { cleanTags, isLedgerDate } from './advanced';
import { localDateString } from './calendar';
import { rankVoiceCategories } from './voiceSemanticParser';

const AI_REQUEST_TIMEOUT_MS = 12000;
const MAX_AMOUNT = 99999999;
const MAX_REMARK_LENGTH = 120;
const MAX_RECENT_EXAMPLES = 12;
const MAX_CATEGORY_CANDIDATES = 5;

const WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const VALID_FUZZY_FLAGS: ReadonlySet<VoiceFuzzyFlag> = new Set<VoiceFuzzyFlag>([
  'fuzzy_amount',
  'missing_amount',
  'aa_split',
  'quantity_calc',
  'fuzzy_date',
  'ambiguous_category',
  'inferred_type',
]);

let draftCounter = 0;

function nextDraftId(): string {
  draftCounter += 1;
  return `voice_ai_${Date.now().toString(36)}_${draftCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

function createAbortError(): Error {
  const error = new Error('AI 解析请求已取消');
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function weekdayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(y, m - 1, d);
  return WEEKDAY_NAMES[date.getDay()] ?? '';
}

function formatCategoriesForPrompt(categories: Category[], type: TransactionType): string {
  const list = categories.filter((category) => category.type === type);
  if (list.length === 0) return '（无）';
  return list
    .map((category) => `${category.id}: ${category.name.replace(/[\r\n]+/g, ' ').trim()}`)
    .join('、');
}

function formatRecentExamples(recentTransactions?: Transaction[]): string {
  if (!Array.isArray(recentTransactions) || recentTransactions.length === 0) {
    return '';
  }

  const sorted = [...recentTransactions].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  const seen = new Set<string>();
  const lines: string[] = [];

  for (const tx of sorted) {
    const remark = typeof tx.remark === 'string' ? tx.remark.replace(/[\r\n]+/g, ' ').trim() : '';
    if (!remark) continue;
    const dedupeKey = `${tx.type}:${remark.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const shortRemark = remark.slice(0, 24);
    const typeLabel = tx.type === 'income' ? '收入' : '支出';
    lines.push(`- "${shortRemark}" -> ${tx.categoryId}(${tx.categoryName}, ${typeLabel})`);
    if (lines.length >= MAX_RECENT_EXAMPLES) break;
  }

  return lines.join('\n');
}

function buildSystemPrompt(context: VoiceParseContext, today: string): string {
  const expenseList = formatCategoriesForPrompt(context.categories, 'expense');
  const incomeList = formatCategoriesForPrompt(context.categories, 'income');
  const recentExamples = formatRecentExamples(context.recentTransactions);
  const todayLabel = `${today}（${weekdayLabel(today)}）`;

  const sections: string[] = [
    '你是中文个人记账语义解析引擎，负责把自然口语记账内容拆解为严格 JSON。',
    `当前参考日期：${todayLabel}。`,
    '',
    '可用分类（请严格优先从以下分类 ID 中选择）：',
    `- 支出分类（id: 名称）：${expenseList}`,
    `- 收入分类（id: 名称）：${incomeList}`,
  ];

  if (recentExamples) {
    sections.push('', '用户历史记账习惯参考（商户/备注 -> 常用分类）：', recentExamples);
  }

  sections.push(
    '',
    '解析规则：',
    '1. 一句话可能包含多笔消费或收入，需拆分为多条 items，每条 sourceText 保留对应的原句片段。',
    '2. 准确识别中文口语金额（如“两百五”=250、“三块五”=3.5、“一顿饭五十多”等）。',
    '3. 若金额为模糊估算/区间（如“大概三十多”“四五十块”“不到一百”），给出最合理的估算 amount，设 isFuzzy=true，fuzzyFlags 包含 "fuzzy_amount"，并在 amountSuggestions 提供 2~4 个常见快捷候选金额。',
    '4. 若未提到金额，amount 设为 null，isFuzzy=true，fuzzyFlags 包含 "missing_amount"。',
    '5. 若涉及 AA 分摊（如“三个人吃饭AA共180”），计算个人承担金额作为 amount，fuzzyFlags 包含 "aa_split"，并在 fuzzyHints 说明算法。',
    '6. 若涉及单价×数量（如“买了两杯咖啡每杯18”），计算总额作为 amount，fuzzyFlags 包含 "quantity_calc"，并在 fuzzyHints 说明算法。',
    '7. 根据当前参考日期推算相对日期（今天/昨天/前天/上周五/本月3号等）为 YYYY-MM-DD；若日期模糊（如“前两天”“最近”），给出合理日期并在 fuzzyFlags 包含 "fuzzy_date"。',
    '8. 准确区分支出(expense)与收入(income，如工资/奖金/报销/兼职/理财收益/收礼金/退款等)；若收支方向存在推断，可在 fuzzyFlags 加入 "inferred_type"。',
    '9. remark 提炼简洁明了的消费/收入摘要（不含冗余日期和金额词，尽量 20 字以内，不超过 120 字）；tags 提取可选的简短标签数组（无则返回 []）。',
    '10. fuzzyFlags 仅允许使用以下值："fuzzy_amount"、"missing_amount"、"aa_split"、"quantity_calc"、"fuzzy_date"、"ambiguous_category"、"inferred_type"。',
    '11. fuzzyHints 用简洁简体中文向用户说明推断或模糊字段。',
    '12. 仅输出合法 JSON 对象，不要包含 Markdown 代码块或任何额外解释文字。',
    '',
    '返回 JSON 格式：',
    '{"items":[{"sourceText":"string","type":"expense|income","amount":number|null,"categoryId":"string","categoryName":"string","remark":"string","date":"YYYY-MM-DD","tags":["string"],"confidence":0.0,"isFuzzy":false,"fuzzyFlags":["string"],"fuzzyHints":["string"],"amountSuggestions":[number]}],"warnings":["string"]}'
  );

  return sections.join('\n');
}

function createMergedSignal(externalSignal?: AbortSignal): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AI_REQUEST_TIMEOUT_MS);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function extractMessageContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const first = choices[0] as { message?: { content?: unknown } };
  const content = first?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') {
          return part.text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

function parseJsonDefensively(rawContent: string): unknown {
  let cleaned = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');

    if (
      firstBracket !== -1 &&
      lastBracket > firstBracket &&
      (firstBrace === -1 || firstBracket < firstBrace)
    ) {
      try {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      } catch {
        // Fall through to object slice attempt.
      }
    }

    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('AI 返回内容不是有效的 JSON 格式');
  }
}

function parseValidAmount(value: unknown): number | null {
  let numeric: number;
  if (typeof value === 'number') {
    numeric = value;
  } else if (typeof value === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(value)) {
    numeric = Number(value.trim());
  } else {
    return null;
  }

  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > MAX_AMOUNT) {
    return null;
  }

  const rounded = Math.round(numeric * 100) / 100;
  return rounded > 0 && rounded <= MAX_AMOUNT ? rounded : null;
}

function sanitizeAmountSuggestions(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<number>();
  const suggestions: number[] = [];
  for (const entry of value) {
    const valid = parseValidAmount(entry);
    if (valid === null || seen.has(valid)) continue;
    seen.add(valid);
    suggestions.push(valid);
    if (suggestions.length >= 5) break;
  }
  return suggestions;
}

function sanitizeFuzzyFlags(value: unknown, hasAmount: boolean): VoiceFuzzyFlag[] {
  const flags: VoiceFuzzyFlag[] = [];
  if (Array.isArray(value)) {
    for (const flag of value) {
      if (
        typeof flag === 'string' &&
        VALID_FUZZY_FLAGS.has(flag as VoiceFuzzyFlag) &&
        !flags.includes(flag as VoiceFuzzyFlag)
      ) {
        if (hasAmount && flag === 'missing_amount') continue;
        flags.push(flag as VoiceFuzzyFlag);
      }
    }
  }
  if (!hasAmount && !flags.includes('missing_amount')) {
    flags.push('missing_amount');
  }
  return flags;
}

function sanitizeStringList(value: unknown, maxLength: number, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    list.push(cleaned);
    if (list.length >= maxItems) break;
  }
  return list;
}

function normalizeConfidence(
  rawConfidence: unknown,
  hasAmount: boolean,
  hasFuzzyFlags: boolean
): number {
  let score: number;
  if (typeof rawConfidence === 'number' && Number.isFinite(rawConfidence)) {
    score = rawConfidence > 1 && rawConfidence <= 100 ? rawConfidence / 100 : rawConfidence;
  } else {
    score = !hasAmount ? 0.45 : hasFuzzyFlags ? 0.68 : 0.88;
  }
  score = Math.max(0, Math.min(1, score));
  if (!hasAmount) {
    score = Math.min(score, 0.5);
  }
  return Math.round(score * 100) / 100;
}

function toConfidenceLevel(confidence: number, hasAmount: boolean): VoiceConfidenceLevel {
  if (!hasAmount) return 'low';
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.55) return 'medium';
  return 'low';
}

interface ResolvedCategoryInfo {
  id: string;
  name: string;
  icon: string;
  color: string;
}

function resolveCategoryAndCandidates(
  rawCategoryId: string,
  rawCategoryName: string,
  rankingText: string,
  type: TransactionType,
  context: VoiceParseContext
): {
  selected: ResolvedCategoryInfo;
  candidates: VoiceCategoryCandidate[];
} {
  const sameTypeCategories = context.categories.filter((category) => category.type === type);
  const ranked: VoiceCategoryCandidate[] = rankVoiceCategories(rankingText, type, context);

  const byId = rawCategoryId
    ? sameTypeCategories.find((category) => category.id === rawCategoryId)
    : undefined;

  const byName =
    !byId && rawCategoryName
      ? sameTypeCategories.find((category) => category.name.trim() === rawCategoryName)
      : undefined;

  let selected: ResolvedCategoryInfo | null = null;
  const matchedCategory = byId ?? byName;

  if (matchedCategory) {
    selected = {
      id: matchedCategory.id,
      name: matchedCategory.name,
      icon: matchedCategory.icon,
      color: matchedCategory.color,
    };
  } else if (ranked.length > 0) {
    const topRanked = ranked[0];
    const fromContext = sameTypeCategories.find((category) => category.id === topRanked.categoryId);
    selected = fromContext
      ? {
          id: fromContext.id,
          name: fromContext.name,
          icon: fromContext.icon,
          color: fromContext.color,
        }
      : {
          id: topRanked.categoryId,
          name: topRanked.categoryName,
          icon: topRanked.categoryIcon,
          color: topRanked.categoryColor,
        };
  } else {
    const fallbackCategory =
      sameTypeCategories.find((category) => category.name === '其它' || category.name === '其他') ??
      sameTypeCategories[0] ??
      context.categories[0];

    selected = fallbackCategory
      ? {
          id: fallbackCategory.id,
          name: fallbackCategory.name,
          icon: fallbackCategory.icon,
          color: fallbackCategory.color,
        }
      : {
          id: type === 'income' ? 'inc_other' : 'exp_other',
          name: '其它',
          icon: 'ellipsis-horizontal-outline',
          color: '#78909C',
        };
  }

  const rankedSelected = ranked.find((candidate) => candidate.categoryId === selected.id);
  const topRankScore = ranked[0]?.score ?? 0;
  const selectedScore =
    topRankScore > 1
      ? Math.max(rankedSelected?.score ?? 0, topRankScore)
      : Math.min(1, Math.max(rankedSelected?.score ?? 0.9, topRankScore, 0.9));

  const candidates: VoiceCategoryCandidate[] = [
    {
      categoryId: selected.id,
      categoryName: selected.name,
      categoryIcon: selected.icon,
      categoryColor: selected.color,
      score: selectedScore,
      reason: rankedSelected?.reason ?? 'AI 语义匹配',
    },
  ];

  const seenIds = new Set<string>([selected.id]);
  for (const candidate of ranked) {
    if (seenIds.has(candidate.categoryId)) continue;
    seenIds.add(candidate.categoryId);
    candidates.push(candidate);
    if (candidates.length >= MAX_CATEGORY_CANDIDATES) break;
  }

  return { selected, candidates };
}

function normalizeDraftItem(
  raw: unknown,
  fallbackSourceText: string,
  today: string,
  context: VoiceParseContext
): VoiceDraftItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const type: TransactionType = item.type === 'income' ? 'income' : 'expense';
  const sourceText =
    typeof item.sourceText === 'string' && item.sourceText.trim()
      ? item.sourceText.replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
      : fallbackSourceText.slice(0, 200);

  const amount = parseValidAmount(item.amount);
  const hasAmount = amount !== null;
  const date = isLedgerDate(item.date) ? item.date : today;
  const remark =
    typeof item.remark === 'string'
      ? item.remark.replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_REMARK_LENGTH)
      : '';
  const tags = cleanTags(item.tags);

  const fuzzyFlags = sanitizeFuzzyFlags(item.fuzzyFlags, hasAmount);
  const fuzzyHints = sanitizeStringList(item.fuzzyHints, 80, 5);
  if (!hasAmount && fuzzyHints.length === 0) {
    fuzzyHints.push('未识别到明确金额，请补充金额');
  }
  const amountSuggestions = sanitizeAmountSuggestions(item.amountSuggestions);
  const isFuzzy = item.isFuzzy === true || fuzzyFlags.length > 0 || !hasAmount;

  const confidence = normalizeConfidence(item.confidence, hasAmount, fuzzyFlags.length > 0);
  const confidenceLevel = toConfidenceLevel(confidence, hasAmount);

  const rawCategoryId = typeof item.categoryId === 'string' ? item.categoryId.trim() : '';
  const rawCategoryName = typeof item.categoryName === 'string' ? item.categoryName.trim() : '';
  const rankingText = [remark, sourceText, rawCategoryName].filter(Boolean).join(' ');

  const { selected, candidates } = resolveCategoryAndCandidates(
    rawCategoryId,
    rawCategoryName,
    rankingText,
    type,
    context
  );

  return {
    draftId: nextDraftId(),
    sourceText,
    type,
    amount,
    categoryId: selected.id,
    categoryName: selected.name,
    categoryIcon: selected.icon,
    categoryColor: selected.color,
    remark,
    date,
    tags,
    confidence,
    confidenceLevel,
    isFuzzy,
    fuzzyFlags,
    fuzzyHints,
    amountSuggestions,
    categoryCandidates: candidates,
    parseSource: 'ai',
  };
}

export async function parseVoiceWithAi(
  rawText: string,
  context: VoiceParseContext,
  config: VoiceAiConfig,
  signal?: AbortSignal
): Promise<VoiceParseResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('没有可解析的语音内容');
  }

  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const model = config.model.trim();
  if (!baseUrl || !model) {
    throw new Error('AI 接口地址或模型未配置');
  }

  const today = isLedgerDate(context.today) ? context.today : localDateString();
  const endpoint = `${baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const basePayload = {
    model,
    temperature: 0.1,
    messages: [
      { role: 'system', content: buildSystemPrompt(context, today) },
      { role: 'user', content: trimmed },
    ],
  };

  const merged = createMergedSignal(signal);

  try {
    let response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...basePayload,
        response_format: { type: 'json_object' },
      }),
      signal: merged.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      if (response.status === 400 && /response_format|json_object/i.test(errorText)) {
        response = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(basePayload),
          signal: merged.signal,
        });
      } else {
        throw new Error(`AI 接口请求失败（HTTP ${response.status}）`);
      }
    }

    if (!response.ok) {
      throw new Error(`AI 接口请求失败（HTTP ${response.status}）`);
    }

    const payload: unknown = await response.json();
    const content = extractMessageContent(payload);
    if (!content.trim()) {
      throw new Error('AI 返回内容为空');
    }

    const parsed = parseJsonDefensively(content);
    const root: Record<string, unknown> = Array.isArray(parsed)
      ? { items: parsed }
      : parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : {};

    const rawItems = Array.isArray(root.items) ? root.items : [];
    const normalizedText = trimmed.replace(/\s+/g, ' ');
    const items = rawItems
      .map((entry) => normalizeDraftItem(entry, normalizedText, today, context))
      .filter((entry): entry is VoiceDraftItem => entry !== null);

    if (items.length === 0) {
      throw new Error('AI 未解析出有效的记账条目');
    }

    const warnings = sanitizeStringList(root.warnings, 120, 5);

    return {
      rawText,
      normalizedText,
      items,
      parseSource: 'ai',
      warnings,
    };
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (merged.didTimeout()) {
      throw new Error('AI 解析请求超时');
    }
    if (isAbortError(error)) {
      throw createAbortError();
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('AI 解析请求失败');
  } finally {
    merged.cleanup();
  }
}
