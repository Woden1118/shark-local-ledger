import { Category, TransactionType } from '../types';

/** Only a complete permutation of one category type may change its order. */
export function applyCategoryOrder(
  categories: Category[],
  type: TransactionType,
  orderedIds: string[]
): Category[] {
  const current = categories.filter((category) => category.type === type);
  const positions = new Map(orderedIds.map((id, index) => [id, index + 1]));
  if (
    current.length !== orderedIds.length ||
    positions.size !== orderedIds.length ||
    current.some((category) => !positions.has(category.id))
  ) {
    throw new Error('分类已发生变化，请重新调整顺序。');
  }
  return categories.map((category) =>
    category.type === type
      ? { ...category, sortOrder: positions.get(category.id)! }
      : category
  );
}

const PRIMARY_CATEGORY_COUNT = 12;

/**
 * One-time migration for existing ledgers: if Beauty is still in the top 12
 * expense slots while Medical is hidden below, swap their sortOrder so Medical
 * replaces Beauty on the default expense entry page.
 */
export function promoteMedicalOverBeauty(categories: Category[]): {
  categories: Category[];
  changed: boolean;
} {
  const expenses = categories
    .filter((category) => category.type === 'expense')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const beautyIndex = expenses.findIndex((category) => category.id === 'exp_beauty');
  const medicalIndex = expenses.findIndex((category) => category.id === 'exp_medical');
  if (
    beautyIndex < 0 ||
    beautyIndex >= PRIMARY_CATEGORY_COUNT ||
    medicalIndex < PRIMARY_CATEGORY_COUNT
  ) {
    return { categories, changed: false };
  }
  const beautyOrder = expenses[beautyIndex].sortOrder;
  const medicalOrder = expenses[medicalIndex].sortOrder;
  if (beautyOrder === medicalOrder) {
    return { categories, changed: false };
  }
  return {
    changed: true,
    categories: categories.map((category) => {
      if (category.id === 'exp_beauty') return { ...category, sortOrder: medicalOrder };
      if (category.id === 'exp_medical') return { ...category, sortOrder: beautyOrder };
      return category;
    }),
  };
}
