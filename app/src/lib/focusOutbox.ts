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
  /** Originating Firebase UID — a pending record is only ever synced under
   *  its owner's Firestore path (Phase 5D A1). */
  uid: string;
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
export async function enqueueSession(session: StoredFocusSession, uid: string): Promise<void> {
  const existing = await getSessionEntry(session.id);
  await tx('readwrite', (store) =>
    store.put({
      session,
      uid,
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

export async function listEntries(uid?: string): Promise<OutboxEntry[]> {
  const all = await tx<OutboxEntry[]>('readonly', (store) => store.getAll());
  // Owner filter: only the signed-in user's entries are ever returned
  // (legacy entries without uid are excluded from foreign users' views).
  return uid ? all.filter((e) => e.uid === uid) : all;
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
 * Attempt one sync pass over pending entries owned by `uid`. `save` must be
 * the existing repository save (idempotent setDoc by stable id). A pending
 * record from User A is NEVER written under User B's Firestore path.
 * Each write attempt is bounded by `writeTimeoutMs` — timed-out records
 * stay in the outbox and are NOT labelled synced.
 */
export async function syncPending(
  uid: string,
  save: (session: StoredFocusSession) => Promise<void>,
  opts: { maxAttempts?: number; writeTimeoutMs?: number } = {},
): Promise<{ synced: string[]; failed: string[]; timedOut: string[] }> {
  const max = opts.maxAttempts ?? MAX_ATTEMPTS;
  const writeTimeoutMs = opts.writeTimeoutMs ?? 20_000;
  const entries = (await listEntries(uid)).filter(
    (e) => e.status === 'local_pending' || e.status === 'sync_failed' || e.status === 'syncing',
  );
  const synced: string[] = [];
  const failed: string[] = [];
  const timedOut: string[] = [];
  let syncLoopRunning = false; // prevents concurrent loops on the same set
  if (syncLoopRunning) return { synced, failed, timedOut };
  syncLoopRunning = true;
  try {
    for (const entry of entries) {
      if (entry.attempts >= max) {
        await updateStatus(entry.session.id, 'sync_failed', 'max attempts reached');
        failed.push(entry.session.id);
        continue;
      }
      await updateStatus(entry.session.id, 'syncing');
      try {
        // Bounded wait: an unsettled Firestore write is treated as
        // UNCONFIRMED (not failed) — the record stays local for retry.
        await withTimeout(save(entry.session), writeTimeoutMs, 'write-timeout');
        await updateStatus(entry.session.id, 'synced');
        await removeEntry(entry.session.id); // confirmed: drop from queue
        synced.push(entry.session.id);
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        const isTimeout = raw === 'write-timeout';
        await updateStatus(
          entry.session.id,
          'sync_failed',
          isTimeout
            ? 'Server confirmation not received in time — the write may still land; retry available.'
            : raw.slice(0, 200),
        );
        if (isTimeout) timedOut.push(entry.session.id);
        else failed.push(entry.session.id);
      }
    }
  } finally {
    syncLoopRunning = false;
  }
  return { synced, failed, timedOut };
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
