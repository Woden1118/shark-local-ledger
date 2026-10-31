import { Transaction, TransactionTemplate, TransactionType } from '../types';

export type EntryContent = Pick<Transaction, 'amount' | 'type' | 'categoryId' | 'categoryName' | 'categoryIcon' | 'categoryColor' | 'remark'>;

export function entrySignature(entry: EntryContent): string {
  return JSON.stringify([entry.type, entry.categoryId, Math.round(entry.amount * 100), entry.remark.trim()]);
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

/** Prefer the chosen category, then recent notes; never infer/change money. */
export function entryRemarkCandidates(transactions: Transaction[], templates: TransactionTemplate[], type: TransactionType, categoryId: string): string[] {
  const seen = new Set<string>();
  const entries = [...templates, ...transactions].filter(tx => tx.type === type)
    .sort((a, b) => Number(b.categoryId === categoryId) - Number(a.categoryId === categoryId) || b.createdAt - a.createdAt);
  return entries.flatMap(tx => {
    const note = tx.remark.trim();
    const key = note.toLocaleLowerCase();
    if (!note || seen.has(key)) return [];
    seen.add(key);
    return [note];
  }).slice(0, 40);
}

export function matchRemarks(candidates: string[], query: string): string[] {
  const term = query.trim().toLocaleLowerCase();
  return candidates.filter(note => note.toLocaleLowerCase() !== term && (!term || note.toLocaleLowerCase().includes(term))).slice(0, 6);
}
