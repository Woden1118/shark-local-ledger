import { TransactionType } from '../types';
import { calculateAmount } from './amountEntry';
import { cleanTags } from './advanced';

export interface EntryDraft {
  expression: string;
  type: TransactionType;
  categoryId: string;
  date: string;
  tagsText: string;
  remarks: Record<string, string>;
  saveAsTemplate: boolean;
}

// Compare the content that would be lost, including notes in other categories.
// Empty note slots and equivalent amounts are not unsaved changes.
export function entryDraftSignature(draft: EntryDraft): string {
  const amount = calculateAmount(draft.expression);
  return JSON.stringify({
    amount: amount.cents === null ? draft.expression : amount.cents,
    type: draft.type,
    categoryId: draft.categoryId,
    date: draft.date,
    tags: cleanTags(draft.tagsText),
    remarks: Object.entries(draft.remarks).filter(([, note]) => note.trim())
      .map(([key, note]) => [key, note.trim()]).sort(([a], [b]) => a.localeCompare(b)),
    saveAsTemplate: draft.saveAsTemplate,
  });
}
