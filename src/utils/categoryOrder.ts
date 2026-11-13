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
