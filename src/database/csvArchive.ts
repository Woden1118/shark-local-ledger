import { getDatabase } from './db';
import type { CsvSnapshot } from './csvSnapshot';

export async function listCsvMonths(): Promise<string[]> {
  return (await getDatabase().getAllAsync<{ month: string }>('SELECT month FROM csv_backups ORDER BY month DESC')).map(row => row.month);
}

export async function readCsvSnapshot(month: string): Promise<CsvSnapshot | undefined> {
  return (await getDatabase().getFirstAsync<CsvSnapshot>('SELECT month, monthly, full FROM csv_backups WHERE month = ?', month)) ?? undefined;
}

export async function saveCsvSnapshots(snapshots: CsvSnapshot[]): Promise<void> {
  const db = getDatabase();
  db.withTransactionSync(() => {
    for (const snapshot of snapshots) {
      db.runSync('INSERT OR IGNORE INTO csv_backups (month, monthly, full) VALUES (?, ?, ?)', snapshot.month, snapshot.monthly, snapshot.full);
    }
  });
}
