import React, { useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category, TransactionType } from '../../types';
import {
  VoiceCategoryCandidate,
  VoiceDraftItem,
  VoiceFuzzyFlag,
} from '../../types/voice';
import { Colors, IconSizes, Layout, Typography } from '../../constants/theme';
import { localDateString } from '../../utils/calendar';
import { isLedgerDate } from '../../utils/advanced';
import { rankVoiceCategories } from '../../utils/voiceSemanticParser';

export interface VoiceDraftCardProps {
  draft: VoiceDraftItem;
  index: number;
  totalCount: number;
  categories: Category[];
  accent: string;
  onChange: (
    draftId: string,
    updater: (prev: VoiceDraftItem) => VoiceDraftItem
  ) => void;
  onRemove: (draftId: string) => void;
}

function softHexTint(hex: string | undefined, alphaHex: string, fallback = Colors.background): string {
  if (hex && /^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return `${hex}${alphaHex}`;
  }
  return fallback;
}

function formatAmountInput(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return '';
  return Number.isInteger(amount) ? String(amount) : Number(amount.toFixed(2)).toString();
}

function sanitizeAmountInput(raw: string): string {
  const normalized = raw.replace(/[，。]/g, '.').replace(/[^0-9.]/g, '');
  const dotIndex = normalized.indexOf('.');
  if (dotIndex === -1) {
    return normalized.slice(0, 9);
  }
  const intPart = normalized.slice(0, dotIndex).slice(0, 9) || '0';
  const fracPart = normalized.slice(dotIndex + 1).replace(/\./g, '').slice(0, 2);
  return `${intPart}.${fracPart}`;
}

function parsePositiveAmount(text: string): number | null {
  if (!text || text === '.') return null;
  const num = Number(text);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function offsetLocalDate(daysDelta: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysDelta);
  return localDateString(d);
}

function clearFuzzyFlags(
  prev: VoiceDraftItem,
  flagsToRemove: VoiceFuzzyFlag[],
  hintMatcher?: RegExp
): Pick<
  VoiceDraftItem,
  'fuzzyFlags' | 'fuzzyHints' | 'isFuzzy' | 'confidenceLevel' | 'confidence'
> {
  const removeSet = new Set(flagsToRemove);
  const nextFlags = prev.fuzzyFlags.filter((flag) => !removeSet.has(flag));
  const nextHints =
    nextFlags.length === 0
      ? []
      : hintMatcher
        ? prev.fuzzyHints.filter((hint) => !hintMatcher.test(hint))
        : prev.fuzzyHints;
  const isFuzzy = nextFlags.length > 0;
  const confidenceLevel = nextFlags.includes('missing_amount')
    ? 'low'
    : isFuzzy
      ? prev.confidenceLevel === 'low'
        ? 'medium'
        : prev.confidenceLevel
      : 'high';
  const confidence = isFuzzy ? prev.confidence : Math.max(prev.confidence, 0.92);
  return {
    fuzzyFlags: nextFlags,
    fuzzyHints: nextHints,
    isFuzzy,
    confidenceLevel,
    confidence,
  };
}

export const VoiceDraftCard: React.FC<VoiceDraftCardProps> = ({
  draft,
  index,
  totalCount,
  categories,
  accent,
  onChange,
  onRemove,
}) => {
  const [amountEditingText, setAmountEditingText] = useState<string | null>(null);
  const [amountFocused, setAmountFocused] = useState(false);
  const [dateEditingText, setDateEditingText] = useState<string | null>(null);
  const [dateFocused, setDateFocused] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);

  const amountText =
    amountEditingText !== null ? amountEditingText : formatAmountInput(draft.amount);
  const dateText = dateEditingText !== null ? dateEditingText : draft.date;

  const typeCategories = useMemo(
    () =>
      categories
        .filter((cat) => cat.type === draft.type)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories, draft.type]
  );

  const quickCategoryChips = useMemo<VoiceCategoryCandidate[]>(() => {
    const seen = new Set<string>();
    const list: VoiceCategoryCandidate[] = [];

    const pushCandidate = (cand: VoiceCategoryCandidate) => {
      if (!cand.categoryId || seen.has(cand.categoryId)) return;
      seen.add(cand.categoryId);
      list.push(cand);
    };

    for (const candidate of draft.categoryCandidates) {
      pushCandidate(candidate);
    }

    if (draft.categoryId && !seen.has(draft.categoryId)) {
      list.unshift({
        categoryId: draft.categoryId,
        categoryName: draft.categoryName,
        categoryIcon: draft.categoryIcon,
        categoryColor: draft.categoryColor,
        score: 1,
      });
      seen.add(draft.categoryId);
    }

    if (list.length < 4) {
      for (const cat of typeCategories) {
        if (list.length >= 5) break;
        pushCandidate({
          categoryId: cat.id,
          categoryName: cat.name,
          categoryIcon: cat.icon,
          categoryColor: cat.color,
          score: 0.5,
        });
      }
    }

    return list;
  }, [
    draft.categoryCandidates,
    draft.categoryId,
    draft.categoryName,
    draft.categoryIcon,
    draft.categoryColor,
    typeCategories,
  ]);

  const dateShortcuts = useMemo(
    () => [
      { label: '今天', value: offsetLocalDate(0) },
      { label: '昨天', value: offsetLocalDate(-1) },
      { label: '前天', value: offsetLocalDate(-2) },
    ],
    []
  );

  const isMissingAmount = draft.amount === null || !Number.isFinite(draft.amount) || draft.amount <= 0;
  const isDateInvalid = dateText.trim().length > 0 && !isLedgerDate(dateText.trim());

  const confidenceBadge = useMemo(() => {
    if (isMissingAmount) {
      return {
        label: '需补金额',
        bg: '#FFF4F2',
        border: '#FECDC9',
        color: '#B42318',
      };
    }
    if (draft.isFuzzy || draft.confidenceLevel !== 'high') {
      return {
        label: '待确认',
        bg: '#FFFBE6',
        border: '#FDE68A',
        color: '#7B6200',
      };
    }
    return {
      label: '高置信',
      bg: '#ECFDF3',
      border: '#ABEFC6',
      color: '#067647',
    };
  }, [isMissingAmount, draft.isFuzzy, draft.confidenceLevel]);

  const handleTypeSwitch = (nextType: TransactionType) => {
    if (nextType === draft.type) return;
    const queryText = [draft.sourceText, draft.remark].filter(Boolean).join(' ');
    const ranked = rankVoiceCategories(queryText, nextType, { categories });
    const fallbackCat = categories
      .filter((c) => c.type === nextType)
      .sort((a, b) => a.sortOrder - b.sortOrder)[0];
    const best = ranked[0];

    setShowAllCategories(false);
    onChange(draft.draftId, (prev) => ({
      ...prev,
      type: nextType,
      categoryId: best?.categoryId || fallbackCat?.id || prev.categoryId,
      categoryName: best?.categoryName || fallbackCat?.name || prev.categoryName,
      categoryIcon: best?.categoryIcon || fallbackCat?.icon || prev.categoryIcon,
      categoryColor: best?.categoryColor || fallbackCat?.color || prev.categoryColor,
      categoryCandidates:
        ranked.length > 0
          ? ranked
          : fallbackCat
            ? [
                {
                  categoryId: fallbackCat.id,
                  categoryName: fallbackCat.name,
                  categoryIcon: fallbackCat.icon,
                  categoryColor: fallbackCat.color,
                  score: 0.6,
                },
              ]
            : [],
      ...clearFuzzyFlags(prev, ['inferred_type', 'ambiguous_category'], /收支|支出|收入|分类|品类/i),
    }));
  };

  const handleAmountChangeText = (raw: string) => {
    const cleaned = sanitizeAmountInput(raw);
    setAmountEditingText(cleaned);
    const parsed = parsePositiveAmount(cleaned);
    onChange(draft.draftId, (prev) => {
      if (parsed !== null) {
        return {
          ...prev,
          amount: parsed,
          ...clearFuzzyFlags(prev, ['missing_amount', 'fuzzy_amount'], /金额|估算|模糊|区间|未识别/i),
        };
      }
      const nextFlags: VoiceFuzzyFlag[] = prev.fuzzyFlags.includes('missing_amount')
        ? prev.fuzzyFlags
        : [...prev.fuzzyFlags, 'missing_amount'];
      return {
        ...prev,
        amount: null,
        fuzzyFlags: nextFlags,
        isFuzzy: true,
        confidenceLevel: 'low',
      };
    });
  };

  const handleAmountFocus = () => {
    setAmountFocused(true);
    setAmountEditingText(formatAmountInput(draft.amount));
  };

  const handleAmountBlur = () => {
    setAmountFocused(false);
    setAmountEditingText(null);
  };

  const handlePickAmountSuggestion = (value: number) => {
    const rounded = Math.round(value * 100) / 100;
    setAmountEditingText(null);
    onChange(draft.draftId, (prev) => ({
      ...prev,
      amount: rounded,
      ...clearFuzzyFlags(prev, ['missing_amount', 'fuzzy_amount'], /金额|估算|模糊|区间|未识别/i),
    }));
  };

  const handleSelectCategory = (cat: {
    id: string;
    name: string;
    icon: string;
    color: string;
  }) => {
    setShowAllCategories(false);
    onChange(draft.draftId, (prev) => ({
      ...prev,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryIcon: cat.icon,
      categoryColor: cat.color,
      ...clearFuzzyFlags(prev, ['ambiguous_category'], /分类|品类|匹配/i),
    }));
  };

  const handlePickDateShortcut = (nextDate: string) => {
    setDateEditingText(null);
    onChange(draft.draftId, (prev) => ({
      ...prev,
      date: nextDate,
      ...clearFuzzyFlags(prev, ['fuzzy_date'], /日期|时间/i),
    }));
  };

  const handleDateChangeText = (raw: string) => {
    const cleaned = raw.replace(/[^0-9-]/g, '').slice(0, 10);
    setDateEditingText(cleaned);
    if (isLedgerDate(cleaned)) {
      onChange(draft.draftId, (prev) => ({
        ...prev,
        date: cleaned,
        ...clearFuzzyFlags(prev, ['fuzzy_date'], /日期|时间/i),
      }));
    }
  };

  const handleDateFocus = () => {
    setDateFocused(true);
    setDateEditingText(draft.date);
  };

  const handleDateBlur = () => {
    setDateFocused(false);
    const trimmed = dateText.trim();
    if (isLedgerDate(trimmed) && trimmed !== draft.date) {
      onChange(draft.draftId, (prev) => ({
        ...prev,
        date: trimmed,
        ...clearFuzzyFlags(prev, ['fuzzy_date'], /日期|时间/i),
      }));
    }
    setDateEditingText(null);
  };

  const handleRemarkChange = (text: string) => {
    onChange(draft.draftId, (prev) => ({
      ...prev,
      remark: text,
    }));
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onChange(draft.draftId, (prev) => ({
      ...prev,
      tags: prev.tags.filter((tag) => tag !== tagToRemove),
    }));
  };

  const trimmedSource = draft.sourceText.trim();
  const trimmedRemark = draft.remark.trim();
  const showSourceCaption = trimmedSource.length > 0 && trimmedSource !== trimmedRemark;

  return (
    <View style={styles.card} testID={`voice-draft-card-${index}`}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.categoryBadge,
              { backgroundColor: softHexTint(draft.categoryColor, '1A') },
            ]}
          >
            <Ionicons
              name={(draft.categoryIcon || 'pricetag-outline') as keyof typeof Ionicons.glyphMap}
              size={IconSizes.control}
              color={draft.categoryColor || Colors.textRegular}
            />
          </View>
          <View style={styles.titleStack}>
            <View style={styles.titleRow}>
              <Text style={styles.categoryTitle} numberOfLines={1}>
                {draft.categoryName || '其他'}
              </Text>
              {totalCount > 1 ? (
                <Text style={styles.indexCaption}>#{index + 1}</Text>
              ) : null}
            </View>
            <View
              style={[
                styles.confidencePill,
                {
                  backgroundColor: confidenceBadge.bg,
                  borderColor: confidenceBadge.border,
                },
              ]}
            >
              <Text style={[styles.confidenceText, { color: confidenceBadge.color }]}>
                {confidenceBadge.label}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.typeSegment} accessibilityRole="tablist">
            {(['expense', 'income'] as const).map((typeOption) => {
              const active = draft.type === typeOption;
              return (
                <TouchableOpacity
                  key={typeOption}
                  style={[
                    styles.typeSegmentBtn,
                    active && { backgroundColor: accent },
                  ]}
                  onPress={() => handleTypeSwitch(typeOption)}
                  activeOpacity={0.75}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`第 ${index + 1} 笔切换为${typeOption === 'expense' ? '支出' : '收入'}`}
                  testID={`voice-draft-type-${typeOption}-${index}`}
                >
                  <Text
                    style={[
                      styles.typeSegmentText,
                      active && styles.typeSegmentTextActive,
                    ]}
                  >
                    {typeOption === 'expense' ? '支出' : '收入'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={styles.removeBtn}
            onPress={() => onRemove(draft.draftId)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`删除第 ${index + 1} 笔草稿`}
            testID={`voice-draft-remove-${index}`}
          >
            <Ionicons name="trash-outline" size={IconSizes.control} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Amount Input Row */}
      <View
        style={[
          styles.amountBox,
          amountFocused && { borderColor: accent },
          isMissingAmount && styles.amountBoxError,
        ]}
      >
        <Text
          style={[
            styles.currencySymbol,
            draft.type === 'income' && { color: Colors.incomeGreen },
          ]}
          accessible={false}
        >
          ¥
        </Text>
        <TextInput
          style={[
            styles.amountInput,
            draft.type === 'income' && { color: Colors.incomeGreen },
          ]}
          value={amountText}
          onChangeText={handleAmountChangeText}
          onFocus={handleAmountFocus}
          onBlur={handleAmountBlur}
          keyboardType="decimal-pad"
          placeholder="请输入金额"
          placeholderTextColor={Colors.textPlaceholder}
          selectionColor={accent}
          underlineColorAndroid="transparent"
          accessibilityLabel={`第 ${index + 1} 笔金额`}
          testID={`voice-draft-amount-${index}`}
        />
        {amountText.length > 0 ? (
          <TouchableOpacity
            style={styles.inlineClearBtn}
            onPress={() => handleAmountChangeText('')}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={`清空第 ${index + 1} 笔金额`}
          >
            <Ionicons name="close-outline" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Missing / Fuzzy Amount Banner */}
      {isMissingAmount ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={16} color="#B42318" style={styles.bannerIcon} />
          <Text style={styles.errorBannerText}>未识别到有效金额，请补充后保存</Text>
        </View>
      ) : draft.isFuzzy && draft.fuzzyHints.length > 0 ? (
        <View style={styles.amberBanner}>
          <Ionicons
            name="information-circle-outline"
            size={16}
            color="#7B6200"
            style={styles.bannerIcon}
          />
          <Text style={styles.amberBannerText}>{draft.fuzzyHints.join(' · ')}</Text>
        </View>
      ) : null}

      {/* Quick-Pick Amount Suggestions */}
      {draft.amountSuggestions.length > 0 ? (
        <View style={styles.suggestionsRow}>
          <Text style={styles.sectionMiniLabel}>参考金额</Text>
          <View style={styles.suggestionsWrap}>
            {draft.amountSuggestions.map((val) => {
              const selected = draft.amount !== null && Math.abs(draft.amount - val) < 0.005;
              const formatted = formatAmountInput(val);
              return (
                <TouchableOpacity
                  key={val}
                  style={[
                    styles.suggestionChip,
                    selected && {
                      borderColor: accent,
                      backgroundColor: softHexTint(accent, '38'),
                    },
                  ]}
                  onPress={() => handlePickAmountSuggestion(val)}
                  activeOpacity={0.75}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`选择金额 ${formatted} 元`}
                  testID={`voice-draft-suggestion-${index}-${formatted}`}
                >
                  <Text
                    style={[
                      styles.suggestionChipText,
                      selected && styles.suggestionChipTextActive,
                    ]}
                  >
                    ¥{formatted}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Category Quick Switcher */}
      <View style={styles.categorySection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryChipsRow}
          keyboardShouldPersistTaps="handled"
        >
          {quickCategoryChips.map((candidate) => {
            const selected = candidate.categoryId === draft.categoryId;
            return (
              <TouchableOpacity
                key={candidate.categoryId}
                style={[
                  styles.categoryChip,
                  selected && {
                    borderColor: accent,
                    backgroundColor: softHexTint(accent, '38'),
                  },
                ]}
                onPress={() =>
                  handleSelectCategory({
                    id: candidate.categoryId,
                    name: candidate.categoryName,
                    icon: candidate.categoryIcon,
                    color: candidate.categoryColor,
                  })
                }
                activeOpacity={0.75}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`切换分类为 ${candidate.categoryName}`}
              >
                <Ionicons
                  name={(candidate.categoryIcon || 'pricetag-outline') as keyof typeof Ionicons.glyphMap}
                  size={15}
                  color={selected ? Colors.textDark : candidate.categoryColor || Colors.textRegular}
                />
                <Text
                  style={[
                    styles.categoryChipText,
                    selected && styles.categoryChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {candidate.categoryName}
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            style={styles.moreCategoriesBtn}
            onPress={() => setShowAllCategories((prev) => !prev)}
            activeOpacity={0.75}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            accessibilityRole="button"
            accessibilityState={{ expanded: showAllCategories }}
            accessibilityLabel={showAllCategories ? '收起更多分类' : '展开更多分类'}
            testID={`voice-draft-more-categories-${index}`}
          >
            <Text style={styles.moreCategoriesText}>更多分类</Text>
            <Ionicons
              name={showAllCategories ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={Colors.textSecondary}
            />
          </TouchableOpacity>
        </ScrollView>

        {showAllCategories ? (
          <View style={styles.allCategoriesGrid}>
            {typeCategories.map((cat) => {
              const selected = cat.id === draft.categoryId;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[
                    styles.gridCatItem,
                    selected && {
                      borderColor: accent,
                      backgroundColor: softHexTint(accent, '38'),
                    },
                  ]}
                  onPress={() =>
                    handleSelectCategory({
                      id: cat.id,
                      name: cat.name,
                      icon: cat.icon,
                      color: cat.color,
                    })
                  }
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`选择分类 ${cat.name}`}
                >
                  <Ionicons
                    name={(cat.icon || 'pricetag-outline') as keyof typeof Ionicons.glyphMap}
                    size={16}
                    color={selected ? Colors.textDark : cat.color || Colors.textRegular}
                  />
                  <Text
                    style={[
                      styles.gridCatText,
                      selected && styles.gridCatTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </View>

      {/* Date Row */}
      <View style={styles.dateRow}>
        <View style={styles.dateChipsGroup}>
          <Ionicons name="calendar-outline" size={16} color={Colors.textSecondary} />
          {dateShortcuts.map((shortcut) => {
            const active = draft.date === shortcut.value;
            return (
              <TouchableOpacity
                key={shortcut.label}
                style={[
                  styles.dateChip,
                  active && {
                    borderColor: accent,
                    backgroundColor: softHexTint(accent, '38'),
                  },
                ]}
                onPress={() => handlePickDateShortcut(shortcut.value)}
                activeOpacity={0.75}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`设为${shortcut.label} ${shortcut.value}`}
              >
                <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                  {shortcut.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TextInput
          style={[
            styles.dateInput,
            dateFocused && { borderColor: accent },
            isDateInvalid && styles.dateInputError,
          ]}
          value={dateText}
          onChangeText={handleDateChangeText}
          onFocus={handleDateFocus}
          onBlur={handleDateBlur}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={Colors.textPlaceholder}
          maxLength={10}
          keyboardType="numbers-and-punctuation"
          selectionColor={accent}
          underlineColorAndroid="transparent"
          accessibilityLabel={`第 ${index + 1} 笔日期`}
          testID={`voice-draft-date-${index}`}
        />
      </View>

      {/* Remark Input & Source Caption */}
      <View style={styles.remarkSection}>
        <TextInput
          style={styles.remarkInput}
          value={draft.remark}
          onChangeText={handleRemarkChange}
          placeholder="备注（可选）"
          placeholderTextColor={Colors.textPlaceholder}
          maxLength={120}
          selectionColor={accent}
          underlineColorAndroid="transparent"
          accessibilityLabel={`第 ${index + 1} 笔备注`}
          testID={`voice-draft-remark-${index}`}
        />
        {showSourceCaption ? (
          <Text style={styles.sourceCaption} numberOfLines={2}>
            原话：{trimmedSource}
          </Text>
        ) : null}
      </View>

      {/* Tags Row */}
      {draft.tags.length > 0 ? (
        <View style={styles.tagsRow}>
          <Ionicons name="pricetag-outline" size={14} color={Colors.textMuted} style={styles.tagLeadIcon} />
          {draft.tags.map((tag) => (
            <TouchableOpacity
              key={tag}
              style={styles.tagChip}
              onPress={() => handleRemoveTag(tag)}
              activeOpacity={0.7}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              accessibilityRole="button"
              accessibilityLabel={`移除标签 ${tag}`}
            >
              <Text style={styles.tagChipText}>#{tag}</Text>
              <Ionicons name="close-outline" size={14} color={Colors.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const webOutlineNone: TextStyle =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : {};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleStack: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  categoryTitle: {
    ...Typography.bodyStrong,
    color: Colors.textDark,
    flexShrink: 1,
  },
  indexCaption: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  confidencePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  confidenceText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  typeSegment: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Layout.controlRadius,
    padding: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderLight,
  },
  typeSegmentBtn: {
    minWidth: 42,
    minHeight: 36,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeSegmentText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '400',
  },
  typeSegmentTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  removeBtn: {
    width: Layout.touch,
    height: Layout.touch,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    gap: 6,
  },
  amountBoxError: {
    borderColor: '#F04438',
    backgroundColor: '#FFF8F7',
  },
  currencySymbol: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: Colors.expenseDark,
  },
  amountInput: {
    flex: 1,
    minWidth: 0,
    minHeight: Layout.touch,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: Colors.expenseDark,
    fontVariant: ['tabular-nums'],
    paddingVertical: 8,
    paddingHorizontal: 0,
    ...webOutlineNone,
  },
  inlineClearBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFF4F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECDC9',
  },
  errorBannerText: {
    flex: 1,
    ...Typography.caption,
    color: '#B42318',
  },
  amberBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Layout.controlRadius,
    backgroundColor: '#FFFBE6',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FDE68A',
  },
  amberBannerText: {
    flex: 1,
    ...Typography.caption,
    color: '#7B6200',
  },
  bannerIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  suggestionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionMiniLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  suggestionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  suggestionChip: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionChipText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textRegular,
    fontVariant: ['tabular-nums'],
    fontWeight: '500',
  },
  suggestionChipTextActive: {
    color: Colors.textDark,
  },
  categorySection: {
    gap: 8,
  },
  categoryChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 1,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.cardBackground,
  },
  categoryChipText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textRegular,
  },
  categoryChipTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  moreCategoriesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.background,
  },
  moreCategoriesText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  allCategoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 8,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderLight,
  },
  gridCatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: Layout.controlRadius,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.cardBackground,
  },
  gridCatText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textRegular,
  },
  gridCatTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  dateChipsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  dateChip: {
    minHeight: 34,
    paddingHorizontal: 9,
    borderRadius: Layout.controlRadius,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateChipText: {
    ...Typography.caption,
    fontSize: 13,
    color: Colors.textRegular,
  },
  dateChipTextActive: {
    color: Colors.textDark,
    fontWeight: '500',
  },
  dateInput: {
    minWidth: 122,
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Layout.controlRadius,
    borderWidth: 1,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.background,
    fontSize: 16,
    lineHeight: 22,
    color: Colors.textDark,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    ...webOutlineNone,
  },
  dateInputError: {
    borderColor: '#F04438',
    backgroundColor: '#FFF8F7',
  },
  remarkSection: {
    gap: 4,
  },
  remarkInput: {
    minHeight: Layout.touch,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Layout.controlRadius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
    backgroundColor: Colors.background,
    fontSize: 16,
    lineHeight: 22,
    color: Colors.textDark,
    ...webOutlineNone,
  },
  sourceCaption: {
    ...Typography.caption,
    color: Colors.textMuted,
    paddingHorizontal: 2,
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagLeadIcon: {
    marginRight: 2,
  },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 30,
    paddingLeft: 8,
    paddingRight: 6,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderRegular,
  },
  tagChipText: {
    ...Typography.caption,
    color: Colors.textRegular,
  },
});
