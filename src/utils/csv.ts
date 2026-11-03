import Papa from 'papaparse';
import { Category, Transaction } from '../types';
import { cleanTags } from './advanced';
import { localDateString } from './calendar';

export interface CsvPreview {
  transactions: Transaction[];
  categories: Category[];
  duplicates: number;
  invalid: number;
  errors: string[];
}

// Stable across repeated imports; occurrence suffix preserves two identical rows.
function fingerprint(text: string): string {
  let hash = 14695981039346656037n;
  for (let i = 0; i < text.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 1099511628211n);
  return hash.toString(16);
}

export function parseLedgerCSV(text: string, categories: Category[], existing: Transaction[]): CsvPreview {
  if (text.length > 2_000_000) throw new Error('文件过大，请拆分为小于 2 MB 的 CSV。');
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  if (parsed.errors.length) throw new Error('CSV 格式不完整，请检查引号、换行和分隔符。');
  const [headers, ...rows] = parsed.data;
  if (!headers) throw new Error('文件没有内容。');
  if (rows.length > 10000) throw new Error('一次最多导入 10000 笔，请拆分文件。');
  const names = headers.map(h => h.trim().toLowerCase());
  const index = (aliases: string[]) => names.findIndex(name => aliases.includes(name));
  const columns = { type: index(['类型', '收支', 'type']), category: index(['分类', 'category']),
    amount: index(['金额', 'amount']), date: index(['日期', 'date']), remark: index(['备注', 'remark', 'note']),
    tags: index(['标签', 'tags']), bookId: index(['账本id', 'bookid']), id: index(['id']), createdAt: index(['创建时间', 'createdat']) };
  if (['type', 'amount', 'date'].some(key => columns[key as keyof typeof columns] < 0)) {
    throw new Error('缺少“类型、金额、日期”列。请下载示例，或使用本软件导出的 CSV。');
  }
  if (new Set(names).size !== names.length) throw new Error('表头存在重复列，请检查后再导入。');
  const preview: CsvPreview = { transactions: [], categories: [], duplicates: 0, invalid: 0, errors: [] };
  const seen = new Set(existing.map(row => row.id));
  const occurrences = new Map<string, number>();
  const knownCategories = [...categories];
  rows.forEach((row, i) => {
    const get = (key: keyof typeof columns) => (row[columns[key]] || '').trim();
    try {
      if (row.length !== headers.length) throw new Error('列数与表头不一致');
      const rawType = get('type').toLowerCase();
      const type = ['支出', 'expense'].includes(rawType) ? 'expense' : ['收入', 'income'].includes(rawType) ? 'income' : null;
      if (!type) throw new Error('类型应为收入或支出');
      const value = get('amount').replace(/^[¥￥]\s*/, '');
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) throw new Error('金额需为最多两位小数的正数');
      const amount = Number(value.replaceAll(',', ''));
      if (!(amount > 0) || amount > 999999999.99) throw new Error('金额超出有效范围');
      const rawDate = get('date');
      if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(rawDate)) throw new Error('日期格式应为 YYYY-MM-DD');
      const [y, m, d] = rawDate.split(/[-/]/).map(Number);
      const actual = new Date(2000, 0, 1, 12); actual.setFullYear(y, m - 1, d);
      if (y < 1 || y > 9999 || actual.getFullYear() !== y || actual.getMonth() !== m - 1 || actual.getDate() !== d) throw new Error('日期无效');
      const date = localDateString(actual);
      const name = get('category') || '其它';
      const remark = get('remark');
      if (name.length > 40 || remark.length > 500 || get('id').length > 200) throw new Error('分类、备注或 ID 过长');
      const tags = cleanTags(get('tags')); const bookId = get('bookId') || undefined;
      const key = JSON.stringify(tags.length || bookId ? [type, amount, date, name, remark, tags, bookId] : [type, amount, date, name, remark]);
      const occurrence = (occurrences.get(key) || 0) + 1;
      occurrences.set(key, occurrence);
      const id = get('id') || `csv_${fingerprint(key)}_${occurrence}`;
      if (seen.has(id)) { preview.duplicates++; return; }
      let category = knownCategories.find(cat => cat.type === type && cat.name === name);
      if (!category) {
        category = { id: `csv_category_${type}_${fingerprint(name)}`, name, type, icon: type === 'expense' ? 'pricetag-outline' : 'cash-outline',
          iconFamily: 'Ionicons', color: type === 'expense' ? '#78909C' : '#43A047', sortOrder: 100, isCustom: true };
        knownCategories.push(category); preview.categories.push(category);
      }
      const created = Number(get('createdAt'));
      preview.transactions.push({ id, type, amount, date, remark, tags, bookId, categoryId: category.id, categoryName: category.name,
        categoryIcon: category.icon, categoryColor: category.color, createdAt: Number.isSafeInteger(created) && created > 0 ? created : Date.now() + i });
      seen.add(id);
    } catch (error) {
      preview.invalid++;
      if (preview.errors.length < 5) preview.errors.push(`第 ${i + 2} 行：${(error as Error).message}`);
    }
  });
  return preview;
}

export function transactionsCSV(rows: Transaction[]): string {
  return '\uFEFF' + Papa.unparse({ fields: ['ID', '类型', '分类', '金额', '日期', '备注', '创建时间', '标签', '账本ID'],
    data: rows.map(tx => [tx.id, tx.type === 'expense' ? '支出' : '收入', tx.categoryName, tx.amount.toFixed(2), tx.date, tx.remark, tx.createdAt, (tx.tags || []).join(' '), tx.bookId || 'default']) },
  { escapeFormulae: true, newline: '\r\n', quotes: true });
}

export const CSV_EXAMPLE = '类型,分类,金额,日期,备注\n支出,餐饮,25.50,2026-10-01,午餐\n收入,工资,10000.00,2026-10-01,十月工资\n';
