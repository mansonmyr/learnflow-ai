/**
 * Durable focus-session outbox (Phase 5A §1.2).
 *
 * IndexedDB-backed queue: a session record is retained locally until
 * Firestore confirms the write. Stable session IDs are generated before the
 * first save attempt, and retries are idempotent (same document id), so a
 * retry never duplicates the Firestore record.
 *
 * States: local_pending → syncing → synced | sync_failed.
 * Retry triggers: online, app focus, sign-in, app load.
 */

import type { StoredFocusSession } from '../services/plannerRepository';

export type OutboxStatus = 'local_pending' | 'syncing' | 'synced' | 'sync_failed';

export interface OutboxEntry {
  session: StoredFocusSession;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  updatedAt: number;
}

const DB_NAME = 'learnflow-focus-outbox';
const STORE = 'sessions';
const MAX_ATTEMPTS = 8;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'session.id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = fn(transaction.objectStore(STORE));
    let result: T;
    request.onsuccess = () => {
      result = request.result as T;
    };
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    // Resolve only when the transaction has committed (deletes/puts are durable).
    transaction.oncomplete = () => {
      db.close();
      resolve(result);
    };
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
  });
}

/** Enqueue (or update) a session as local_pending. Idempotent by session id. */
export async function enqueueSession(session: StoredFocusSession): Promise<void> {
  const existing = await getSessionEntry(session.id);
  await tx('readwrite', (store) =>
    store.put({
      session,
      status: 'local_pending',
      attempts: existing?.attempts ?? 0,
      lastError: null,
      updatedAt: Date.now(),
    } satisfies OutboxEntry),
  );
}

export async function getSessionEntry(id: string): Promise<OutboxEntry | undefined> {
  return tx<OutboxEntry | undefined>('readonly', (store) => store.get(id));
}

export async function listEntries(): Promise<OutboxEntry[]> {
  return tx<OutboxEntry[]>('readonly', (store) => store.getAll());
}

export async function updateStatus(id: string, status: OutboxStatus, lastError: string | null = null): Promise<void> {
  const entry = await getSessionEntry(id);
  if (!entry) return;
  await tx('readwrite', (store) =>
    store.put({
      ...entry,
      status,
      lastError,
      attempts: status === 'sync_failed' ? entry.attempts + 1 : entry.attempts,
      updatedAt: Date.now(),
    } satisfies OutboxEntry),
  );
}

export async function removeEntry(id: string): Promise<void> {
  await tx('readwrite', (store) => store.delete(id));
}

/**
 * Attempt one sync pass over pending entries. `save` must be the existing
 * repository save (idempotent setDoc by stable id). Returns the ids that
 * reached server confirmation this pass.
 */
export async function syncPending(
  save: (session: StoredFocusSession) => Promise<void>,
  opts: { maxAttempts?: number } = {},
): Promise<{ synced: string[]; failed: string[] }> {
  const max = opts.maxAttempts ?? MAX_ATTEMPTS;
  const entries = (await listEntries()).filter(
    (e) => e.status === 'local_pending' || e.status === 'sync_failed' || e.status === 'syncing',
  );
  const synced: string[] = [];
  const failed: string[] = [];
  for (const entry of entries) {
    if (entry.attempts >= max) {
      await updateStatus(entry.session.id, 'sync_failed', 'max attempts reached');
      failed.push(entry.session.id);
      continue;
    }
    await updateStatus(entry.session.id, 'syncing');
    try {
      await save(entry.session);
      await updateStatus(entry.session.id, 'synced');
      await removeEntry(entry.session.id); // confirmed: drop from queue
      synced.push(entry.session.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await updateStatus(entry.session.id, 'sync_failed', message.slice(0, 200));
      failed.push(entry.session.id);
    }
  }
  return { synced, failed };
}
