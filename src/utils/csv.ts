import Papa from 'papaparse';
import { Category, Transaction } from '../types';
import { cleanTags } from './advanced';
import { localDateString } from './calendar';

export interface CsvPreview {
  source: 'generic' | 'wechat' | 'alipay';
  transactions: Transaction[];
  categories: Category[];
  duplicates: number;
  invalid: number;
  errors: string[];
  excluded: number;
  exclusionReasons: string[];
}

// Stable across repeated imports; occurrence suffix preserves two identical rows.
function fingerprint(text: string): string {
  let hash = 14695981039346656037n;
  for (let i = 0; i < text.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 1099511628211n);
  return hash.toString(16);
}

export function parseLedgerCSV(text: string, categories: Category[], existing: Transaction[]): CsvPreview {
  if (text.length > 2_000_000) throw new Error('文件过大，请拆分为小于 2 MB 的 CSV。');
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy', delimiter: ',' });
  if (parsed.errors.length) throw new Error('CSV 格式不完整，请检查引号、换行和分隔符。');
  const normalizeHeader = (value: string) => value.trim().toLowerCase().replaceAll('（', '(').replaceAll('）', ')');
  // Payment exports may begin with account details and a monthly summary. Only
  // recognize their specific table headers; never guess a source from a title.
  const identifySource = (row: string[]): CsvPreview['source'] | null => {
    const names = row.map(normalizeHeader);
    if (names.includes('交易时间') && names.includes('收/支') && names.includes('当前状态') && names.includes('交易单号') && names.includes('金额(元)')) return 'wechat';
    if ((names.includes('交易时间') || names.includes('交易创建时间')) && names.includes('收/支') && names.includes('交易状态') && (names.includes('交易订单号') || names.includes('交易号')) && (names.includes('金额') || names.includes('金额(元)'))) return 'alipay';
    return null;
  };
  const paymentHeader = parsed.data.findIndex(row => identifySource(row) !== null);
  const headerIndex = paymentHeader < 0 ? 0 : paymentHeader;
  const [headers, ...rows] = parsed.data.slice(headerIndex);
  if (!headers) throw new Error('文件没有内容。');
  if (rows.length > 10000) throw new Error('一次最多导入 10000 笔，请拆分文件。');
  const source = identifySource(headers) || 'generic';
  const payment = source !== 'generic';
  const names = headers.map(normalizeHeader);
  const index = (aliases: string[]) => names.findIndex(name => aliases.includes(name));
  const columns = { type: index(payment ? ['收/支'] : ['类型', '收支', 'type']), category: index(payment ? ['交易分类', '交易类型'] : ['分类', 'category']),
    amount: index(payment ? ['金额', '金额(元)'] : ['金额', 'amount']), date: index(payment ? ['交易时间', '交易创建时间'] : ['日期', 'date']), remark: index(['备注', 'remark', 'note']),
    tags: index(['标签', 'tags']), bookId: index(['账本id', 'bookid']), id: index(payment ? ['交易单号', '交易订单号', '交易号'] : ['id']), createdAt: index(['创建时间', 'createdat']),
    status: index(['当前状态', '交易状态']), party: index(['交易对方']), product: index(['商品', '商品说明', '商品名称']), refund: index(['成功退款(元)']) };
  if (['type', 'amount', 'date'].some(key => columns[key as keyof typeof columns] < 0)) {
    throw new Error('缺少“类型、金额、日期”列。请下载示例，或使用本软件导出的 CSV。');
  }
  const namedHeaders = names.filter(Boolean);
  if (new Set(namedHeaders).size !== namedHeaders.length || (!payment && namedHeaders.length !== names.length)) throw new Error('表头存在重复列或空列，请检查后再导入。');
  const preview: CsvPreview = { source, transactions: [], categories: [], duplicates: 0, invalid: 0, errors: [], excluded: 0, exclusionReasons: [] };
  const exclusions = new Map<string, number>();
  const exclude = (reason: string) => { preview.excluded++; exclusions.set(reason, (exclusions.get(reason) || 0) + 1); };
  const seen = new Set(existing.map(row => row.id));
  const occurrences = new Map<string, number>();
  const knownCategories = [...categories];
  rows.forEach((row, i) => {
    const get = (key: keyof typeof columns) => (row[columns[key]] || '').trim();
    try {
      // A summary/footer is outside the transaction table, not an invalid bill.
      if (payment && !/^\d{4}[-/]/.test(get('date')) && row.filter(cell => cell.trim()).length <= 1) return;
      const width = (cells: string[]) => { let length = cells.length; while (length && !cells[length - 1].trim()) length--; return length; };
      if (payment ? width(row) > headers.length || row.length < width(headers) : row.length !== headers.length) throw new Error('列数与表头不一致');
      const rawType = get('type').toLowerCase();
      const type = ['支出', 'expense'].includes(rawType) ? 'expense' : ['收入', 'income'].includes(rawType) ? 'income' : null;
      if (payment && ['/', '-', '不计收支', '不计入收支', '其他', '其它'].includes(rawType)) { exclude('不计收支'); return; }
      if (payment) {
        const status = get('status');
        const refund = get('refund').replace(/^[¥￥]\s*/, '');
        if (refund && !/^\d+(?:\.\d{1,2})?$/.test(refund)) { exclude('退款金额无法识别，需手动核对'); return; }
        if (/退款|退回|撤销/.test(status) || /退款/.test(get('category')) || Number(refund) > 0) { exclude('退款或撤销，需手动核对'); return; }
        const completed = ['支付成功', '交易成功', '已完成', '已收款', '已付款', '已收钱', '已转账', '对方已收钱', '已存入零钱', '已到账'];
        if (!completed.includes(status)) { exclude('未完成或无法识别的交易状态'); return; }
      }
      if (!type) throw new Error('类型应为收入或支出');
      const value = get('amount').replace(/^[¥￥]\s*/, '');
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) throw new Error('金额需为最多两位小数的正数');
      const amount = Number(value.replaceAll(',', ''));
      if (!(amount > 0) || amount > 999999999.99) throw new Error('金额超出有效范围');
      const rawDateTime = get('date');
      if (payment && !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(rawDateTime)) throw new Error('交易时间格式无效');
      const rawDate = payment ? rawDateTime.split(/[ T]/)[0] : rawDateTime;
      if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(rawDate)) throw new Error('日期格式应为 YYYY-MM-DD');
      const [y, m, d] = rawDate.split(/[-/]/).map(Number);
      const actual = new Date(2000, 0, 1, 12); actual.setFullYear(y, m - 1, d);
      if (y < 1 || y > 9999 || actual.getFullYear() !== y || actual.getMonth() !== m - 1 || actual.getDate() !== d) throw new Error('日期无效');
      const date = localDateString(actual);
      const name = get('category') || (source === 'wechat' ? '微信支付' : source === 'alipay' ? '支付宝' : '其它');
      const remark = payment ? [...new Set([get('party'), get('product'), get('remark')].filter(value => value && value !== '/' && value !== '-'))].join(' · ') : get('remark');
      if (name.length > 40 || remark.length > 500 || get('id').length > 200) throw new Error('分类、备注或 ID 过长');
      const tags = cleanTags(get('tags')); const bookId = payment ? undefined : get('bookId') || undefined;
      const key = JSON.stringify(tags.length || bookId ? [type, amount, date, name, remark, tags, bookId] : [type, amount, date, name, remark]);
      const occurrence = (occurrences.get(key) || 0) + 1;
      occurrences.set(key, occurrence);
      const externalId = get('id').replace(/^['\t]+/, '');
      if (payment && (!externalId || externalId === '/' || externalId === '-')) throw new Error('缺少交易订单号，无法可靠识别重复账单');
      const id = payment ? `csv_${source}_${fingerprint(externalId)}` : get('id') || `csv_${fingerprint(key)}_${occurrence}`;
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
      if (preview.errors.length < 5) preview.errors.push(`第 ${headerIndex + i + 2} 行：${(error as Error).message}`);
    }
  });
  preview.exclusionReasons = [...exclusions].map(([reason, count]) => `${reason}：${count} 笔`);
  return preview;
}

export function transactionsCSV(rows: Transaction[]): string {
  return '\uFEFF' + Papa.unparse({ fields: ['ID', '类型', '分类', '金额', '日期', '备注', '创建时间', '标签', '账本ID'],
    data: rows.map(tx => [tx.id, tx.type === 'expense' ? '支出' : '收入', tx.categoryName, tx.amount.toFixed(2), tx.date, tx.remark, tx.createdAt, (tx.tags || []).join(' '), tx.bookId || 'default']) },
  { escapeFormulae: true, newline: '\r\n', quotes: true });
}

export const CSV_EXAMPLE = '类型,分类,金额,日期,备注\n支出,餐饮,25.50,2026-10-01,午餐\n收入,工资,10000.00,2026-10-01,十月工资\n';
