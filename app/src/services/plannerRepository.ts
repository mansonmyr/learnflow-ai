/**
 * Firestore persistence for Phase 3 Study Planner:
 * - users/{uid}/preferences/main
 * - users/{uid}/availability/{id} (weekly windows & date-specific exceptions)
 * - users/{uid}/studyBlocks/{blockId}
 * - cross-course task loading & idempotent completion/recovery writes
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { getFirebaseServices } from '../lib/firebase';
import {
  userAvailabilityPath,
  userCoursesPath,
  userPreferencesPath,
  userFocusSessionsPath,
  userStudyBlocksPath,
  userTasksPath,
} from '../lib/firestorePaths';
import {
  defaultStudyPreferences,
  type AvailabilityException,
  type PlannerTask,
  type StudyBlock,
  type StudyPreferences,
  type WeeklyAvailabilityWindow,
} from '../domain/studyPlanner';
import type { StoredCourse, StoredTask } from './courseRepository';

// ------------------------------------------------------------------ Preferences

export async function loadStudyPreferences(uid: string): Promise<StudyPreferences> {
  const { db } = getFirebaseServices();
  const snap = await getDoc(doc(db, userPreferencesPath(uid)));
  const defaults = defaultStudyPreferences();
  if (!snap.exists()) return defaults;
  const data = snap.data() as Partial<StudyPreferences>;
  return {
    timezone: typeof data.timezone === 'string' && data.timezone ? data.timezone : defaults.timezone,
    planningHorizonDays:
      typeof data.planningHorizonDays === 'number' ? data.planningHorizonDays : defaults.planningHorizonDays,
    preferredBlockMinutes:
      typeof data.preferredBlockMinutes === 'number' ? data.preferredBlockMinutes : defaults.preferredBlockMinutes,
    minBlockMinutes:
      typeof data.minBlockMinutes === 'number' ? data.minBlockMinutes : defaults.minBlockMinutes,
    maxBlockMinutes:
      typeof data.maxBlockMinutes === 'number' ? data.maxBlockMinutes : defaults.maxBlockMinutes,
    maxDailyMinutes:
      typeof data.maxDailyMinutes === 'number' ? data.maxDailyMinutes : defaults.maxDailyMinutes,
    bufferMinutes:
      typeof data.bufferMinutes === 'number' ? data.bufferMinutes : defaults.bufferMinutes,
    focusMinutes:
      typeof data.focusMinutes === 'number' ? data.focusMinutes : defaults.focusMinutes,
    shortBreakMinutes:
      typeof data.shortBreakMinutes === 'number' ? data.shortBreakMinutes : defaults.shortBreakMinutes,
  };
}

export async function saveStudyPreferences(
  uid: string,
  prefs: StudyPreferences,
): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(
    doc(db, userPreferencesPath(uid)),
    {
      ...prefs,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

// ------------------------------------------------------------------ Availability

export async function loadAvailability(uid: string): Promise<{
  weeklyWindows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityException[];
}> {
  const { db } = getFirebaseServices();
  const snap = await getDocs(collection(db, userAvailabilityPath(uid)));
  const weeklyWindows: WeeklyAvailabilityWindow[] = [];
  const exceptions: AvailabilityException[] = [];

  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.recordType === 'exception') {
      exceptions.push({
        id: d.id,
        date: String(data.date ?? ''),
        kind: data.kind === 'custom' ? 'custom' : 'blocked',
        localStart: typeof data.localStart === 'string' ? data.localStart : undefined,
        localEnd: typeof data.localEnd === 'string' ? data.localEnd : undefined,
        note: typeof data.note === 'string' ? data.note : undefined,
      });
    } else {
      weeklyWindows.push({
        id: d.id,
        weekday: Number(data.weekday ?? 1),
        localStart: String(data.localStart ?? '19:00'),
        localEnd: String(data.localEnd ?? '21:00'),
        isActive: data.isActive !== false,
      });
    }
  }

  weeklyWindows.sort((a, b) => a.weekday - b.weekday || a.localStart.localeCompare(b.localStart));
  exceptions.sort((a, b) => a.date.localeCompare(b.date));
  return { weeklyWindows, exceptions };
}

export async function saveWeeklyWindow(
  uid: string,
  win: WeeklyAvailabilityWindow,
): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(doc(db, `${userAvailabilityPath(uid)}/${win.id}`), {
    recordType: 'weekly',
    weekday: win.weekday,
    localStart: win.localStart,
    localEnd: win.localEnd,
    isActive: win.isActive,
    updatedAt: serverTimestamp(),
  });
}

export async function saveAvailabilityException(
  uid: string,
  exc: AvailabilityException,
): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(doc(db, `${userAvailabilityPath(uid)}/${exc.id}`), {
    recordType: 'exception',
    date: exc.date,
    kind: exc.kind,
    localStart: exc.localStart ?? null,
    localEnd: exc.localEnd ?? null,
    note: exc.note ?? null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAvailabilityRecord(
  uid: string,
  id: string,
): Promise<void> {
  const { db } = getFirebaseServices();
  await deleteDoc(doc(db, `${userAvailabilityPath(uid)}/${id}`));
}

// ------------------------------------------------------------------ Tasks across courses

export async function listAllPlannerTasks(uid: string): Promise<PlannerTask[]> {
  const { db } = getFirebaseServices();
  const coursesSnap = await getDocs(collection(db, userCoursesPath(uid)));
  const courses = coursesSnap.docs.map(
    (d) => ({ id: d.id, ...d.data() }) as unknown as StoredCourse,
  );

  const taskResults = await Promise.all(
    courses.map(async (course) => {
      const tSnap = await getDocs(collection(db, userTasksPath(uid, course.id)));
      return tSnap.docs.map((td) => {
        const t = { id: td.id, ...td.data() } as unknown as StoredTask;
        return {
          id: t.id,
          courseId: course.id,
          courseTitle: course.title,
          moduleId: t.moduleId ?? null,
          title: t.title,
          estimatedMinutes: t.estimatedMinutes ?? null,
          completedMinutes: t.completedMinutes ?? 0,
          dueDate: t.dueDate ?? null,
          priority: t.priority ?? 'normal',
          status: t.status ?? 'not_started',
          sortOrder: t.sortOrder ?? 0,
          sourceUrl: t.sourceUrl ?? null,
        } satisfies PlannerTask;
      });
    }),
  );

  return taskResults.flat();
}

export async function updateTaskPlannerFields(
  uid: string,
  courseId: string,
  taskId: string,
  patch: Partial<Pick<StoredTask, 'estimatedMinutes' | 'dueDate' | 'priority' | 'completedMinutes' | 'status'>>,
): Promise<void> {
  const { db } = getFirebaseServices();
  await updateDoc(doc(db, `${userTasksPath(uid, courseId)}/${taskId}`), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

// ------------------------------------------------------------------ Study Blocks

export async function loadStudyBlocks(uid: string): Promise<StudyBlock[]> {
  const { db } = getFirebaseServices();
  const snap = await getDocs(collection(db, userStudyBlocksPath(uid)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as unknown as StudyBlock)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/**
 * Atomically apply an approved schedule:
 * - Preserves completed, locked, manual, missed, and cancelled blocks.
 * - Replaces unprotected 'planned' blocks from planner/recovery with the new proposed blocks.
 */
export async function applyApprovedPlan(
  uid: string,
  existingBlocks: StudyBlock[],
  proposedBlocks: StudyBlock[],
  updatedMissedBlocks: StudyBlock[] = [],
): Promise<void> {
  const { db } = getFirebaseServices();
  const batch = writeBatch(db);

  // Remove old unprotected planned blocks that are not in proposedBlocks
  const proposedIds = new Set(proposedBlocks.map((b) => b.id));
  const missedIds = new Set(updatedMissedBlocks.map((b) => b.id));
  for (const blk of existingBlocks) {
    const isProtected =
      blk.status === 'completed' ||
      blk.status === 'missed' ||
      blk.status === 'cancelled' ||
      blk.isLocked ||
      blk.source === 'manual';

    if (!isProtected && !proposedIds.has(blk.id)) {
      batch.delete(doc(db, `${userStudyBlocksPath(uid)}/${blk.id}`));
    }
  }

  for (const missed of updatedMissedBlocks) {
    batch.set(
      doc(db, `${userStudyBlocksPath(uid)}/${missed.id}`),
      {
        ...missed,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  // Block IDs are deterministic (`blk-<taskId>-<startMs>`), so a recovery
  // proposal for the same task at the same start collides with the missed
  // block's doc. The missed write above already recorded that document —
  // writing the planned proposal to the same ID would merge over
  // `status` and erase the missed record.
  for (const blk of proposedBlocks) {
    if (blk.status === 'planned' && missedIds.has(blk.id)) {
      continue;
    }
    batch.set(
      doc(db, `${userStudyBlocksPath(uid)}/${blk.id}`),
      {
        ...blk,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  await batch.commit();
}

export async function saveStudyBlock(uid: string, block: StudyBlock): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(
    doc(db, `${userStudyBlocksPath(uid)}/${block.id}`),
    {
      ...block,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/**
 * Mark a study block completed and increment the parent task's completedMinutes
 * idempotently (guarded by checking current block status first).
 */
export async function completeStudyBlock(
  uid: string,
  block: StudyBlock,
  actualMinutes: number,
): Promise<void> {
  const { db } = getFirebaseServices();
  const blockRef = doc(db, `${userStudyBlocksPath(uid)}/${block.id}`);
  const snap = await getDoc(blockRef);
  const prevStatus = snap.exists() ? (snap.data().status as string) : block.status;
  if (prevStatus === 'completed') return; // idempotent guard

  const recorded = Math.max(0, Math.round(actualMinutes));
  const batch = writeBatch(db);
  batch.set(
    blockRef,
    {
      ...block,
      status: 'completed',
      actualMinutes: recorded,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const taskRef = doc(db, `${userTasksPath(uid, block.courseId)}/${block.taskId}`);
  const taskSnap = await getDoc(taskRef);
  if (taskSnap.exists()) {
    const tData = taskSnap.data() as StoredTask;
    const nextCompleted = (tData.completedMinutes ?? 0) + recorded;
    const est = tData.estimatedMinutes ?? null;
    const nextStatus =
      est !== null && est > 0 && nextCompleted >= est ? 'completed' : 'in_progress';
    batch.update(taskRef, {
      completedMinutes: nextCompleted,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

// ---------------------------------------------------------------- Focus Sessions

export type StoredFocusSession = {
  id: string;
  courseId: string | null;
  courseTitle: string | null;
  taskTitle: string | null;
  startedAt: string; // ISO UTC
  endedAt: string | null; // ISO UTC
  plannedMinutes: number;
  actualMinutes: number; // honest: partial sessions record actual focused time
  status: 'running' | 'completed' | 'abandoned';
};

/** Persist one focus session document (idempotent by id — dedupe-safe). */
export async function saveFocusSession(
  uid: string,
  session: StoredFocusSession,
): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(doc(db, `${userFocusSessionsPath(uid)}/${session.id}`), {
    ...session,
    updatedAt: serverTimestamp(),
  });
}

/** Load the learner's recent focus sessions (newest first). */
export async function loadFocusSessions(uid: string, limit = 20): Promise<StoredFocusSession[]> {
  const { db } = getFirebaseServices();
  const snap = await getDocs(collection(db, userFocusSessionsPath(uid)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<StoredFocusSession, 'id'>) }) as StoredFocusSession)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, limit);
}

// ---------------------------------------------------------------- Streak settings

/** Streak settings document id (singleton under preferences). */
const STREAK_SETTINGS_ID = 'streaks';

export async function loadPersistedStateStreaks(uid: string): Promise<import('../domain/streaks').StreakSettings | null> {
  const { db } = getFirebaseServices();
  const snap = await getDoc(doc(db, `${userPreferencesPath(uid)}/${STREAK_SETTINGS_ID}`));
  if (!snap.exists()) return null;
  const d = snap.data() as Record<string, unknown>;
  if (typeof d.dailyGoalMinutes !== 'number' || typeof d.timezone !== 'string') return null;
  return {
    dailyGoalMinutes: d.dailyGoalMinutes as number,
    effectiveFrom: String(d.effectiveFrom ?? ''),
    activeDays: Array.isArray(d.activeDays) ? (d.activeDays as number[]) : [1, 2, 3, 4, 5],
    timezone: d.timezone as string,
    confirmedAt: String(d.confirmedAt ?? new Date().toISOString()),
  };
}

export async function persistStreakSettings(uid: string, settings: import('../domain/streaks').StreakSettings): Promise<void> {
  const { db } = getFirebaseServices();
  await setDoc(doc(db, `${userPreferencesPath(uid)}/${STREAK_SETTINGS_ID}`), {
    ...settings,
    updatedAt: serverTimestamp(),
  });
}

/** All focus sessions (bounded: newest 365) as streak inputs. */
export async function listFocusSessionsForStreaks(uid: string): Promise<Array<{ id: string; startedAt: string; actualMinutes: number; status: string; taskTitle: string | null; courseTitle: string | null }>> {
  const loaded = await loadFocusSessions(uid, 365);
  return loaded.map((s) => ({
    id: s.id,
    startedAt: s.startedAt,
    actualMinutes: s.actualMinutes,
    status: s.status,
    taskTitle: s.taskTitle,
    courseTitle: s.courseTitle,
  }));
}

/** Delete a single focus-session record. */
export async function deleteFocusSession(uid: string, id: string): Promise<void> {
  const { db } = getFirebaseServices();
  await deleteDoc(doc(db, `${userFocusSessionsPath(uid)}/${id}`));
}
