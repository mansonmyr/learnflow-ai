/**
 * Focus outbox tests (Phase 5A §1.2): durable queue semantics —
 * idempotent enqueue, sync states, retry caps, no duplicate docs.
 * Backed by fake-indexeddb (in-memory IndexedDB).
 */
import { describe, expect, it } from 'vitest';

import {
  enqueueSession,
  getSessionEntry,
  listEntries,
  removeEntry,
  syncPending,
  updateStatus,
} from '../src/lib/focusOutbox';
import type { StoredFocusSession } from '../src/services/plannerRepository';

import 'fake-indexeddb/auto';

function session(id: string, actualMinutes = 25): StoredFocusSession {
  return {
    id,
    courseId: 'c1',
    courseTitle: 'Course',
    taskTitle: 'Lesson',
    startedAt: '2026-12-02T09:00:00.000Z',
    endedAt: '2026-12-02T09:25:00.000Z',
    plannedMinutes: 25,
    actualMinutes,
    status: 'completed',
  };
}

describe('focus outbox', () => {
  it('enqueues a session as local_pending', async () => {
    await enqueueSession(session('s1'), 'user-a');
    const entry = await getSessionEntry('s1');
    expect(entry?.status).toBe('local_pending');
  });

  it('re-enqueue keeps the same id (idempotent, no duplicate)', async () => {
    await enqueueSession(session('s1'), 'user-a');
    await enqueueSession(session('s1', 20));
    const all = await listEntries();
    expect(all).toHaveLength(1);
    expect(all[0].session.actualMinutes).toBe(20);
  });

  it('successful sync removes the entry and reports the id once', async () => {
    await enqueueSession(session('s1'), 'user-a');
    const saves: string[] = [];
    const { synced } = await syncPending('user-a', async (s) => {
      saves.push(s.id);
    });
    expect(synced).toEqual(['s1']);
    expect(saves).toEqual(['s1']); // one write, never duplicated
    expect(await getSessionEntry('s1')).toBeUndefined();
  });

  it('failed sync marks sync_failed and retries later', async () => {
    await enqueueSession(session('s2'), 'user-a');
    let attempts = 0;
    await syncPending('user-a', async () => {
      attempts += 1;
      throw new Error('network down');
    });
    const entry = await getSessionEntry('s2');
    expect(entry?.status).toBe('sync_failed');
    expect(entry?.lastError).toContain('network down');
    // retry succeeds
    const { synced } = await syncPending('user-a', async () => {
      attempts += 1;
    });
    expect(synced).toEqual(['s2']);
    expect(attempts).toBe(2);
    expect(await getSessionEntry('s2')).toBeUndefined();
  });

  it('stops retrying after max attempts and reports failure', async () => {
    await enqueueSession(session('s3'), 'user-a');
    // exhaust attempts
    for (let i = 0; i < 10; i++) {
      await updateStatus('s3', 'sync_failed', 'still down');
    }
    const { synced, failed } = await syncPending('user-a', async () => {});
    expect(synced).toHaveLength(0);
    expect(failed).toContain('s3');
    const entry = await getSessionEntry('s3');
    expect(entry?.status).toBe('sync_failed');
    // Record is retained locally — never silently dropped
    expect(entry?.session.id).toBe('s3');
  });

  it('A1: user B never sees or syncs user A\'s pending records', async () => {
    await enqueueSession(session('sa'), 'user-a');
    // User B's listing excludes A's entry
    const bList = await listEntries('user-b');
    expect(bList).toHaveLength(0);
    // User B's sync pass processes nothing of A's
    const bResult = await syncPending('user-b', async () => { throw new Error('must not be called'); });
    expect(bResult.synced).toHaveLength(0);
    expect(bResult.failed).toHaveLength(0);
    // User A still sees and can sync their own record
    const aResult = await syncPending('user-a', async () => {});
    expect(aResult.synced).toEqual(['sa']);
  });

  it('A3: a write that never settles is timed out and retained locally (not labelled synced)', async () => {
    await enqueueSession(session('slow'), 'user-a');
    const result = await syncPending('user-a', () => new Promise<void>(() => { /* never settles */ }), {
      writeTimeoutMs: 50,
    });
    expect(result.synced).toHaveLength(0);
    expect(result.timedOut).toEqual(['slow']);
    const entry = await getSessionEntry('slow');
    expect(entry?.status).toBe('sync_failed');
    expect(entry?.lastError).toContain('not received in time');
    // Record retained for retry — and the retry stays idempotent
    const retry = await syncPending('user-a', async () => {});
    expect(retry.synced).toEqual(['slow']);
    expect(await getSessionEntry('slow')).toBeUndefined();
  });

  it('removeEntry clears a record', async () => {
    await enqueueSession(session('s4'), 'user-a');
    await removeEntry('s4');
    // s4 specifically is gone (other retained entries may exist by design)
    expect(await getSessionEntry('s4')).toBeUndefined();
    expect((await listEntries('user-a')).some((e) => e.session.id === 's4')).toBe(false);
  });
});
