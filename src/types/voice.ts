import { Category, Transaction, TransactionTemplate, TransactionType } from './index';

export type VoiceParseSource = 'local' | 'ai';

export type VoiceConfidenceLevel = 'high' | 'medium' | 'low';

export type VoiceFuzzyFlag =
  | 'fuzzy_amount'
  | 'missing_amount'
  | 'aa_split'
  | 'quantity_calc'
  | 'fuzzy_date'
  | 'ambiguous_category'
  | 'inferred_type';

export interface VoiceCategoryCandidate {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  score: number;
  reason?: string;
}

export interface VoiceDraftItem {
  draftId: string;
  sourceText: string;
  type: TransactionType;
  /** Parsed amount in yuan; null when no amount could be detected and user input is needed. */
  amount: number | null;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  remark: string;
  /** Local date string YYYY-MM-DD */
  date: string;
  tags: string[];
  /** Confidence score in [0, 1] */
  confidence: number;
  confidenceLevel: VoiceConfidenceLevel;
  isFuzzy: boolean;
  fuzzyFlags: VoiceFuzzyFlag[];
  /** Concise Simplified Chinese explanations shown to user for fuzzy / inferred fields */
  fuzzyHints: string[];
  /** Quick-pick amount suggestions in yuan for fuzzy ranges/approximations (e.g. [30, 35, 40]) */
  amountSuggestions: number[];
  /** Top alternative categories for 1-tap reassignment */
  categoryCandidates: VoiceCategoryCandidate[];
  parseSource: VoiceParseSource;
}

export interface VoiceParseResult {
  rawText: string;
  normalizedText: string;
  items: VoiceDraftItem[];
  parseSource: VoiceParseSource;
  warnings: string[];
}

export interface VoiceParseContext {
  categories: Category[];
  recentTransactions?: Transaction[];
  templates?: TransactionTemplate[];
  /** Reference date YYYY-MM-DD; defaults to localDateString() */
  today?: string;
}

export interface VoiceAiConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface VoiceAiPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  hint: string;
}

export interface VoiceEngineResult {
  result: VoiceParseResult;
  usedAi: boolean;
  fallbackNotice?: string;
}

export type VoiceSpeechStatus = 'idle' | 'starting' | 'listening' | 'processing' | 'error';

export type VoiceSpeechErrorCode =
  | 'unsupported'
  | 'permission_denied'
  | 'no_speech'
  | 'audio_capture'
  | 'network'
  | 'aborted'
  | 'unknown';

export interface VoiceSpeechError {
  code: VoiceSpeechErrorCode;
  message: string;
}

export interface VoiceSpeechResultPayload {
  transcript: string;
  interimTranscript: string;
  isFinal: boolean;
}

export interface VoiceSpeechCallbacks {
  onStart?: () => void;
  onResult?: (payload: VoiceSpeechResultPayload) => void;
  onError?: (error: VoiceSpeechError) => void;
  onEnd?: () => void;
}

export interface VoiceSpeechController {
  stop: () => void;
  abort: () => void;
}
