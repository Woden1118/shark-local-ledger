import { AppState } from 'react-native';
import { listCsvMonths, saveCsvSnapshots } from '../database/csvArchive';
import { getAllTransactions } from '../database/db';
import { localDateString } from './calendar';
import { transactionsCSV } from './csv';
import type { Transaction } from '../types';

function monthFrom(date: Date, offset: number): string {
  return localDateString(new Date(date.getFullYear(), date.getMonth() + offset, 1)).slice(0, 7);
}

export async function createDueCsvBackups(now = new Date()): Promise<void> {
  const due = monthFrom(now, -1);
  const saved = await listCsvMonths();
  if (saved.includes(due)) return;
  const latest = saved.find(month => month < due);
  const [year, month] = (latest ?? due).split('-').map(Number);
  const first = new Date(year, month - (latest ? 0 : 1), 1);
  const monthlyRows = new Map<string, Transaction[]>();
  for (let offset = 0; monthFrom(first, offset) <= due; offset++) {
    monthlyRows.set(monthFrom(first, offset), []);
  }
  const transactions = getAllTransactions(true);
  for (const transaction of transactions) monthlyRows.get(transaction.date.slice(0, 7))?.push(transaction);
  const full = transactionsCSV(transactions);
  await saveCsvSnapshots([...monthlyRows].map(([month, rows]) => ({ month, monthly: transactionsCSV(rows), full })));
}

export function startMonthlyCsvBackups(onError: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  let running = false;
  let stopped = false;
  let failed = false;
  const check = async () => {
    if (running || stopped) return;
    clearTimeout(timer);
    running = true;
    const now = new Date();
    try {
      await createDueCsvBackups(now);
      failed = false;
    } catch {
      if (!stopped && !failed) onError();
      failed = true;
    } finally {
      running = false;
      if (!stopped) {
        const midnight = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
        const delay = failed ? 60_000 : Math.min(3_600_000, Math.max(0, midnight - Date.now()));
        timer = setTimeout(check, delay);
      }
    }
  };
  const listener = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
  void check();
  return () => { stopped = true; clearTimeout(timer); listener.remove(); };
}
