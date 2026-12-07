import type { CsvSnapshot } from './csvSnapshot';

let opening: Promise<IDBDatabase> | undefined;

function openArchive(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('shark-bookkeeping-csv-backups', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('snapshots', { keyPath: 'month' });
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listCsvMonths(): Promise<string[]> {
  const db = await openArchive();
  const keys = await result(db.transaction('snapshots').objectStore('snapshots').getAllKeys());
  return keys.map(String).reverse();
}

export async function readCsvSnapshot(month: string): Promise<CsvSnapshot | undefined> {
  const db = await openArchive();
  return result(db.transaction('snapshots').objectStore('snapshots').get(month));
}

export async function saveCsvSnapshots(snapshots: CsvSnapshot[]): Promise<void> {
  const db = await openArchive();
  const transaction = db.transaction('snapshots', 'readwrite');
  const store = transaction.objectStore('snapshots');
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    for (const snapshot of snapshots) {
      const request = store.add(snapshot);
      request.onerror = event => {
        // Another tab may have generated the same snapshot before this transaction.
        if (request.error?.name === 'ConstraintError') event.preventDefault();
      };
    }
  });
}
