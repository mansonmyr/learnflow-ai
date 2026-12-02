/**
 * Course repository tests against the Firestore Emulator.
 * Covers: create + retrieve, module/task association, edit without
 * duplicates, cross-user denial, delete, and failed-save honesty.
 * Requires the emulator on localhost:8080 (npm run emulators).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

import { getFirebaseServices } from '../src/lib/firebase';
import { emptyManualDraft, type CourseDraft } from '../src/domain/courseSchema';
import { saveCourse, loadCourse, deleteCourse } from '../src/services/courseRepository';

let testEnv: RulesTestEnvironment;
const PROJECT_ID = 'learnflow-994e7';
const ALICE = 'alice-repo-uid';
const BOB = 'bob-repo-uid';

// The repository uses getFirebaseServices(); point it at the emulator
// before any Firestore call.
process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

function sampleDraft(): CourseDraft {
  return {
    ...emptyManualDraft(),
    title: { value: 'Testing Fundamentals', provenance: 'user_entered' },
    provider: { value: 'Example Academy', provenance: 'user_entered' },
    sourceType: 'manual',
    modules: [
      {
        localId: 'new-mod-1',
        title: 'Module 1: Basics',
        description: { value: null, provenance: 'unknown' },
        sortOrder: 0,
        estimatedMinutes: { value: 120, provenance: 'user_entered' },
        tasks: [
          {
            localId: 'new-task-1',
            title: 'Read chapter 1',
            sortOrder: 0,
            estimatedMinutes: { value: 45, provenance: 'user_entered' },
            dueDate: { value: '2026-12-05', provenance: 'user_entered' },
            sourcePage: null,
            completedMinutes: 0,
          },
          {
            localId: 'new-task-2',
            title: 'Complete quiz',
            sortOrder: 1,
            estimatedMinutes: { value: 30, provenance: 'user_entered' },
            dueDate: { value: null, provenance: 'unknown' },
            sourcePage: null,
            completedMinutes: 0,
          },
        ],
      },
    ],
  };
}

describe('courseRepository — persistence logic (emulator)', () => {
  it('saveCourse rejects an incomplete draft with a clear error', async () => {
    const blank = emptyManualDraft();
    await expect(saveCourse('some-uid', blank)).rejects.toThrow(
      /Course title is required/,
    );
  });

  it('saves a valid draft and reloads it with modules and tasks associated', async () => {
    const { auth } = getFirebaseServices();
    const { createUserWithEmailAndPassword, signInWithEmailAndPassword } = await import('firebase/auth');
    const email = `repo-tester-${Math.random().toString(36).slice(2, 8)}@test.example`;
    const cred = await createUserWithEmailAndPassword(auth, email, 'testpass12345');
    const uid = cred.user.uid;

    const draft = sampleDraft();
    const courseId = await saveCourse(uid, draft);
    expect(courseId).toBeTruthy();

    const loaded = await loadCourse(uid, courseId);
    expect(loaded).not.toBeNull();
    expect(loaded!.course.title).toBe('Testing Fundamentals');
    expect(loaded!.course.provider).toBe('Example Academy');
    expect(loaded!.course.importStatus).toBe('confirmed');
    expect(loaded!.modules).toHaveLength(1);
    expect(loaded!.modules[0].title).toBe('Module 1: Basics');
    expect(loaded!.modules[0].courseId).toBe(courseId);
    expect(loaded!.tasks).toHaveLength(2);
    expect(loaded!.tasks.every((t) => t.courseId === courseId)).toBe(true);
    expect(loaded!.tasks.every((t) => t.moduleId === loaded!.modules[0].id)).toBe(true);
    expect(loaded!.tasks[0].dueDate).toBe('2026-12-05');

    await deleteCourse(uid, courseId);
  });

  it('editing a course reuses ids instead of duplicating records', async () => {
    const { auth } = getFirebaseServices();
    const { createUserWithEmailAndPassword, signInWithEmailAndPassword } = await import('firebase/auth');
    const email = `repo-tester-${Math.random().toString(36).slice(2, 8)}@test.example`;
    const cred = await createUserWithEmailAndPassword(auth, email, 'testpass12345');
    const uid = cred.user.uid;

    const draft = sampleDraft();
    const courseId = await saveCourse(uid, draft);
    const first = await loadCourse(uid, courseId);

    // Edit: rename the module, keep the same localIds from storage.
    const edited: CourseDraft = {
      ...draft,
      title: { value: 'Testing Fundamentals (Revised)', provenance: 'user_entered' },
      modules: draft.modules.map((m) => ({
        ...m,
        localId: first!.modules[0].id,
        title: 'Module 1: Core Concepts',
        tasks: m.tasks.map((t, i) => ({
          ...t,
          localId: first!.tasks[i].id,
          title: i === 0 ? 'Read chapter 1 & 2' : t.title,
        })),
      })),
    };
    await saveCourse(uid, edited, { courseId });

    const second = await loadCourse(uid, courseId);
    expect(second!.modules).toHaveLength(1);
    expect(second!.tasks).toHaveLength(2);
    expect(second!.modules[0].id).toBe(first!.modules[0].id);
    expect(second!.tasks[0].id).toBe(first!.tasks[0].id);
    expect(second!.course.title).toBe('Testing Fundamentals (Revised)');
    expect(second!.modules[0].title).toBe('Module 1: Core Concepts');

    await deleteCourse(uid, courseId);
  });

  it('removing a module in an edit deletes it and its tasks', async () => {
    const { auth } = getFirebaseServices();
    const { createUserWithEmailAndPassword } = await import('firebase/auth');
    const email = `repo-tester-${Math.random().toString(36).slice(2, 8)}@test.example`;
    const cred = await createUserWithEmailAndPassword(auth, email, 'testpass12345');
    const uid = cred.user.uid;

    const draft = sampleDraft();
    const courseId = await saveCourse(uid, draft);
    const first = await loadCourse(uid, courseId);

    // Remove all modules; add one fresh module with a task (save requires one).
    const pruned: CourseDraft = {
      ...draft,
      modules: [
        {
          localId: 'new-mod-replacement',
          title: 'Only Module',
          description: { value: null, provenance: 'unknown' },
          sortOrder: 0,
          estimatedMinutes: { value: 60, provenance: 'user_entered' },
          tasks: [
            {
              localId: 'new-task-replacement',
              title: 'Replacement task',
              sortOrder: 0,
              estimatedMinutes: { value: 20, provenance: 'user_entered' },
              dueDate: { value: null, provenance: 'unknown' },
              sourcePage: null,
              completedMinutes: 0,
            },
          ],
        },
      ],
    };
    await saveCourse(uid, pruned, { courseId });

    const after = await loadCourse(uid, courseId);
    expect(after!.modules).toHaveLength(1);
    expect(after!.modules[0].title).toBe('Only Module');
    expect(after!.tasks).toHaveLength(1);
    expect(after!.tasks[0].title).toBe('Replacement task');

    await deleteCourse(uid, courseId);
  });
});

describe('courseRepository — ownership via rules (emulator)', () => {
  it('another user cannot read or overwrite the course', async () => {
    // Write as ALICE through a rules-enabled context.
    const alice = testEnv.authenticatedContext(ALICE);
    await assertSucceeds(
      alice.firestore().doc(`users/${ALICE}/courses/course-x`).set({ title: 'A' }),
    );
    // Bob cannot read or write it.
    const bob = testEnv.authenticatedContext(BOB);
    await assertFails(bob.firestore().doc(`users/${ALICE}/courses/course-x`).get());
    await assertFails(
      bob.firestore().doc(`users/${ALICE}/courses/course-x`).set({ title: 'Hacked' }),
    );
    // Module subcollections are equally protected.
    await assertFails(
      bob.firestore().doc(`users/${ALICE}/courses/course-x/modules/m1`).set({ t: 1 }),
    );
  });
});
