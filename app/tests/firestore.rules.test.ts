/**
 * Firestore Security Rules tests — run against the local Firestore Emulator.
 * Verifies default-deny and per-user isolation for the user-scoped layout.
 *
 * Prerequisite: emulator must be running (npm run emulators).
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

let testEnv: RulesTestEnvironment;

const PROJECT_ID = 'learnflow-994e7';

// rules-unit-testing auto-discovers the emulator only when this env var is
// set — required when the suite runs under plain `vitest run` (npm test).
process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const ALICE = 'alice-uid';
const BOB = 'bob-uid';

describe('default deny', () => {
  it('rejects unauthenticated access to any path', async () => {
    const unauthed = testEnv.unauthenticatedContext();
    await assertFails(
      unauthed.firestore().doc(`users/${ALICE}/courses/course-1`).get(),
    );
    await assertFails(
      unauthed.firestore().doc(`users/${ALICE}`).set({ x: 1 }),
    );
  });

  it('rejects access to unknown top-level collections', async () => {
    const alice = testEnv.authenticatedContext(ALICE);
    await assertFails(alice.firestore().doc('someOtherCollection/doc').get());
    await assertFails(alice.firestore().doc('someOtherCollection/doc').set({ x: 1 }));
  });
});

describe('user-scoped isolation', () => {
  it('allows the owner to read and write their own data', async () => {
    const alice = testEnv.authenticatedContext(ALICE);
    await assertSucceeds(
      alice.firestore().doc(`users/${ALICE}`).set({ displayName: 'Alice' }),
    );
    await assertSucceeds(alice.firestore().doc(`users/${ALICE}`).get());
    await assertSucceeds(
      alice
        .firestore()
        .doc(`users/${ALICE}/courses/course-1`)
        .set({ title: 'Course' }),
    );
    await assertSucceeds(
      alice.firestore().doc(`users/${ALICE}/courses/course-1`).get(),
    );
  });

  it('denies another user from reading or writing private data', async () => {
    const alice = testEnv.authenticatedContext(ALICE);
    await alice.firestore().doc(`users/${ALICE}/courses/course-1`).set({
      title: 'Alice course',
    });

    const bob = testEnv.authenticatedContext(BOB);
    await assertFails(bob.firestore().doc(`users/${ALICE}`).get());
    await assertFails(bob.firestore().doc(`users/${ALICE}/courses/course-1`).get());
    await assertFails(
      bob.firestore().doc(`users/${ALICE}/courses/course-1`).set({ title: 'Hacked' }),
    );
    await assertFails(
      bob.firestore().collection('users').get(),
    );
  });

  it('denies cross-user access on nested modules and tasks', async () => {
    const alice = testEnv.authenticatedContext(ALICE);
    const bob = testEnv.authenticatedContext(BOB);

    await assertFails(
      bob.firestore().doc(`users/${ALICE}/courses/course-1/modules/mod-1`).get(),
    );
    await assertFails(
      bob.firestore().doc(`users/${ALICE}/courses/course-1/tasks/task-1`).set({ t: 1 }),
    );
  });

  it('denies cross-user access on availability, blocks, sessions and memos', async () => {
    const bob = testEnv.authenticatedContext(BOB);

    await assertFails(bob.firestore().doc(`users/${ALICE}/availability/avail-1`).get());
    await assertFails(bob.firestore().doc(`users/${ALICE}/studyBlocks/block-1`).get());
    await assertFails(bob.firestore().doc(`users/${ALICE}/focusSessions/session-1`).get());
    await assertFails(bob.firestore().doc(`users/${ALICE}/memos/memo-1`).get());
    await assertFails(bob.firestore().doc(`users/${ALICE}/preferences/main`).get());
  });

  it('allows the owner to write and read their own focusSessions (Check E)', async () => {
    const alice = testEnv.authenticatedContext(ALICE);
    await assertSucceeds(
      alice.firestore().doc(`users/${ALICE}/focusSessions/session-1`).set({
        courseId: 'c1',
        startedAt: '2026-12-02T09:00:00.000Z',
        endedAt: '2026-12-02T09:25:00.000Z',
        plannedMinutes: 25,
        actualMinutes: 25,
        status: 'completed',
      }),
    );
    await assertSucceeds(alice.firestore().doc(`users/${ALICE}/focusSessions/session-1`).get());
  });

  it("denies User A writing into User B's focusSessions (Check E)", async () => {
    const bob = testEnv.authenticatedContext(BOB);
    await assertFails(
      bob.firestore().doc(`users/${ALICE}/focusSessions/session-2`).set({ status: 'hijacked' }),
    );
  });
});
