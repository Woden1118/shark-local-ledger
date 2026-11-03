import { Category, TransactionType } from '../types';

export function validateCategoryName(categories: Category[], name: string, type: TransactionType, id?: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('请输入分类名称');
  if (trimmed.length > 20) throw new Error('分类名称最多 20 个字');
  if (categories.some(category => category.id !== id && category.type === type && category.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase())) {
    throw new Error('这个收支类型中已有同名分类，请换个名称');
  }
  return trimmed;
}
