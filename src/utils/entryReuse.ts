import { Transaction, TransactionTemplate, TransactionType } from '../types';

export type EntryContent = Pick<Transaction, 'amount' | 'type' | 'categoryId' | 'categoryName' | 'categoryIcon' | 'categoryColor' | 'remark' | 'tags' | 'bookId'>;

export function entrySignature(entry: EntryContent): string {
  return JSON.stringify([entry.type, entry.categoryId, Math.round(entry.amount * 100), entry.remark.trim(), [...(entry.tags || [])].sort()]);
}

/** Most recently entered distinct contents, including backdated bills. */
export function recentEntryContents(transactions: Transaction[], type: TransactionType): Transaction[] {
  const seen = new Set<string>();
  return [...transactions].filter(tx => tx.type === type)
    .sort((a, b) => b.createdAt - a.createdAt || b.date.localeCompare(a.date))
    .filter(tx => {
      const key = entrySignature(tx);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 20);
}

/** Notes belong to a category and a transaction type; never mix categories. */
export function entryRemarkCandidates(transactions: Transaction[], templates: TransactionTemplate[], type: TransactionType, categoryId: string): string[] {
  if (!categoryId) return [];
  const notes = new Map<string, { note: string; uses: number; latestAt: number }>();
  const collect = (tx: Transaction | TransactionTemplate, uses: number) => {
    if (tx.type !== type || tx.categoryId !== categoryId) return;
    const note = tx.remark.trim();
    if (!note) return;
    const key = note.toLocaleLowerCase();
    const previous = notes.get(key);
    const latestAt = tx.createdAt;
    notes.set(key, {
      note: previous && previous.latestAt > latestAt ? previous.note : note,
      uses: (previous?.uses ?? 0) + uses,
      latestAt: Math.max(latestAt, previous?.latestAt ?? latestAt),
    });
  };
  for (const tx of transactions) collect(tx, 1);
  for (const template of templates) collect(template, 0);
  return [...notes.values()].sort((a, b) => b.uses - a.uses || b.latestAt - a.latestAt)
    .slice(0, 10).map(item => item.note);
}

export function matchRemarks(candidates: string[], query: string): string[] {
  const term = query.trim().toLocaleLowerCase();
  return candidates.filter(note => note.toLocaleLowerCase() !== term && (!term || note.toLocaleLowerCase().includes(term))).slice(0, 10);
}
