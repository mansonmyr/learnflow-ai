/**
 * Course persistence (SPECIFICATION.md v1.5 §10, §6.7).
 *
 * User-scoped Firestore collections under users/{uid}. A confirmed course
 * is stored as a course document plus module and task subdocuments.
 * Edits reuse existing ids so no duplicate records are created. Draft
 * state is marked importStatus 'draft' until the learner confirms.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';

import { getFirebaseServices } from '../lib/firebase';
import { userCoursePath, userCoursesPath, userFocusSessionsPath, userModulesPath, userStudyBlocksPath, userTasksPath } from '../lib/firestorePaths';
import { draftReadyToConfirm, type CourseDraft } from '../domain/courseSchema';

export type StoredCourse = {
  id: string;
  title: string;
  provider: string | null;
  description: string | null;
  language: string | null;
  format: string | null;
  prerequisites: string | null;
  startDate: string | null;
  endDate: string | null;
  targetCompletionDate: string | null;
  assessmentDeadline: string | null;
  estimatedTotalMinutes: number | null;
  weeklyWorkloadMinutes: number | null;
  sourceType: CourseDraft['sourceType'] | 'ai_proposed';
  sourceUrl: string | null;
  sourceDocumentName: string | null;
  sourceAuthor?: string | null;
  sourceLicense?: string | null;
  sourceAttribution?: string | null;
  githubMetadata?: CourseDraft['githubMetadata'];
  importStatus: 'draft' | 'confirmed';
  createdAt: unknown;
  updatedAt: unknown;
};

export type StoredModule = {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  sortOrder: number;
  estimatedMinutes: number | null;
};

export type StoredTask = {
  id: string;
  courseId: string;
  moduleId: string | null;
  title: string;
  sortOrder: number;
  estimatedMinutes: number | null;
  dueDate: string | null;
  sourcePage: number | null;
  sourceUrl?: string | null;
  completedMinutes: number;
  status: 'not_started' | 'in_progress' | 'completed';
  priority: 'low' | 'normal' | 'high';
  sourceProvenance: string;
};

export class CourseSaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CourseSaveError';
  }
}

/** Persist a confirmed course draft. Reuses courseId when editing. */
export async function saveCourse(
  uid: string,
  draft: CourseDraft,
  options: { courseId?: string; confirm?: boolean } = {},
): Promise<string> {
  const { ready, reasons } = draftReadyToConfirm(draft);
  if (!ready) {
    throw new CourseSaveError(reasons.join(' '));
  }

  const { db } = getFirebaseServices();
  const courseId = options.courseId ?? doc(collection(db, userCoursesPath(uid))).id;
  const confirm = options.confirm ?? true;

  const courseData = {
    title: draft.title.value!.trim(),
    provider: draft.provider.value,
    description: draft.description.value,
    language: draft.language.value,
    format: draft.format.value,
    prerequisites: draft.prerequisites.value,
    startDate: draft.startDate.value,
    endDate: draft.endDate.value,
    targetCompletionDate: draft.targetCompletionDate.value,
    assessmentDeadline: draft.assessmentDeadline.value,
    estimatedTotalMinutes: draft.estimatedTotalMinutes.value,
    weeklyWorkloadMinutes: draft.weeklyWorkloadMinutes.value,
    sourceType: draft.sourceType,
    sourceUrl: draft.sourceUrl,
    sourceDocumentName: draft.sourceDocumentName,
    sourceAuthor: draft.sourceAuthor?.value ?? null,
    sourceLicense: draft.sourceLicense ?? null,
    sourceAttribution: draft.sourceAttribution ?? null,
    githubMetadata: draft.githubMetadata ?? null,
    schemaVersion: draft.schemaVersion,
    importStatus: confirm ? 'confirmed' : 'draft',
    updatedAt: serverTimestamp(),
  };

  // Read existing module/task ids so edits reuse them instead of duplicating.
  const existingModuleIds = new Set<string>();
  if (options.courseId) {
    const modulesSnap = await getDocs(collection(db, userModulesPath(uid, courseId)));
    modulesSnap.forEach((m) => existingModuleIds.add(m.id));
  }

  const batch = writeBatch(db);

  const courseRef = doc(db, userCoursePath(uid, courseId));
  const existingCourse = await getDoc(courseRef);
  if (existingCourse.exists()) {
    batch.update(courseRef, courseData);
  } else {
    batch.set(courseRef, { ...courseData, createdAt: serverTimestamp() });
  }

  const usedModuleIds = new Set<string>();

  draft.modules.forEach((mod, index) => {
    const moduleId =
      mod.localId && existingModuleIds.has(mod.localId)
        ? mod.localId
        : mod.localId && !mod.localId.startsWith('new-')
          ? mod.localId
          : doc(collection(db, userModulesPath(uid, courseId))).id;
    usedModuleIds.add(moduleId);

    const moduleRef = doc(db, `${userModulesPath(uid, courseId)}/${moduleId}`);
    batch.set(
      moduleRef,
      {
        courseId,
        title: mod.title.trim(),
        description: mod.description.value,
        sortOrder: index,
        estimatedMinutes: mod.estimatedMinutes.value,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    mod.tasks.forEach((task, taskIndex) => {
      const taskId = task.localId && !task.localId.startsWith('new-')
        ? task.localId
        : doc(collection(db, userTasksPath(uid, courseId))).id;
      const taskRef = doc(db, `${userTasksPath(uid, courseId)}/${taskId}`);
      batch.set(
        taskRef,
        {
          courseId,
          moduleId,
          title: task.title.trim(),
          sortOrder: taskIndex,
          estimatedMinutes: task.estimatedMinutes.value,
          dueDate: task.dueDate.value,
          sourcePage: task.sourcePage,
          sourceUrl: task.sourceUrl ?? null,
          completedMinutes: task.completedMinutes,
          status: task.completedMinutes > 0 ? 'in_progress' : 'not_started',
          priority: 'normal',
          sourceProvenance: task.estimatedMinutes.provenance,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
  });

  // Remove modules the learner deleted during an edit.
  for (const moduleId of existingModuleIds) {
    if (!usedModuleIds.has(moduleId)) {
      const tasksSnap = await getDocs(collection(db, userTasksPath(uid, courseId)));
      for (const taskDoc of tasksSnap.docs) {
        if (taskDoc.data().moduleId === moduleId) {
          batch.delete(taskDoc.ref);
        }
      }
      batch.delete(doc(db, `${userModulesPath(uid, courseId)}/${moduleId}`));
    }
  }

  await batch.commit();
  return courseId;
}

/** Load a course with its modules and tasks. */
export async function loadCourse(
  uid: string,
  courseId: string,
): Promise<{ course: StoredCourse; modules: StoredModule[]; tasks: StoredTask[] } | null> {
  const { db } = getFirebaseServices();
  const courseSnap = await getDoc(doc(db, userCoursePath(uid, courseId)));
  if (!courseSnap.exists()) return null;

  const modulesSnap = await getDocs(collection(db, userModulesPath(uid, courseId)));
  const tasksSnap = await getDocs(collection(db, userTasksPath(uid, courseId)));

  const modules = modulesSnap.docs
    .map((m) => ({ id: m.id, ...m.data() }) as unknown as StoredModule)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const tasks = tasksSnap.docs
    .map((t) => ({ id: t.id, ...t.data() }) as unknown as StoredTask)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    course: { id: courseSnap.id, ...courseSnap.data() } as unknown as StoredCourse,
    modules,
    tasks,
  };
}

/** List the user's courses (id + summary fields only). */
export async function listCourses(uid: string): Promise<StoredCourse[]> {
  const { db } = getFirebaseServices();
  const snap = await getDocs(collection(db, userCoursesPath(uid)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as unknown as StoredCourse)
    .sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number } | null)?.seconds ?? 0;
      const tb = (b.createdAt as { seconds?: number } | null)?.seconds ?? 0;
      return tb - ta;
    });
}

/** Delete a course, its modules and its tasks. */
/** Firestore batches allow at most 500 operations. */
const FIRESTORE_BATCH_LIMIT = 500;

export type DeleteCourseResult = {
  courseId: string;
  /** Documents actually removed, by kind. */
  deleted: { tasks: number; modules: number; studyBlocks: number; focusSessions: number; course: number };
  /** True when every planned delete committed successfully. */
  complete: boolean;
  /** Set when any batch failed after retries — lists the kinds still present. */
  failedKinds: string[];
};

/**
 * Permanently delete a course and every record associated with it.
 *
 * Ownership is enforced by Firestore Security Rules (every path is
 * users/{uid}/... and rules reject any uid mismatch), and re-verified here
 * by reading the course document first.
 *
 * Related records: modules and tasks are subcollections of the course;
 * studyBlocks and focusSessions are user-level collections whose documents
 * carry a courseId — those are matched and removed too (collections are
 * populated from Phase 4 onward; the sweep is a no-op today but keeps
 * deletion correct as the data model grows).
 *
 * Large courses may exceed the 500-operation batch limit, so deletes are
 * committed in chunks. A failed chunk is retried once; if it still fails
 * the result reports which kinds are incompletely deleted rather than
 * pretending the deletion succeeded.
 */
export async function deleteCourse(
  uid: string,
  courseId: string,
): Promise<DeleteCourseResult> {
  const { db } = getFirebaseServices();

  // Re-verify ownership before deleting anything.
  const courseSnap = await getDoc(doc(db, userCoursePath(uid, courseId)));
  if (!courseSnap.exists()) {
    throw new CourseSaveError('This course could not be found. It may already have been deleted.');
  }

  const [tasksSnap, modulesSnap, blocksSnap, sessionsSnap] = await Promise.all([
    getDocs(collection(db, userTasksPath(uid, courseId))),
    getDocs(collection(db, userModulesPath(uid, courseId))),
    getDocs(collection(db, userStudyBlocksPath(uid))),
    getDocs(collection(db, userFocusSessionsPath(uid))),
  ]);

  // studyBlocks/focusSessions referencing this course (user-scoped paths
  // guarantee we never touch another user's records).
  const courseBlocks = blocksSnap.docs.filter((d) => d.data().courseId === courseId);
  const courseSessions = sessionsSnap.docs.filter((d) => d.data().courseId === courseId);

  const result: DeleteCourseResult = {
    courseId,
    deleted: { tasks: 0, modules: 0, studyBlocks: 0, focusSessions: 0, course: 0 },
    complete: true,
    failedKinds: [],
  };

  const runChunks = async (
    refs: { ref: { path: string }; kind: keyof DeleteCourseResult['deleted'] }[],
  ): Promise<boolean> => {
    let ok = true;
    for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
      const chunk = refs.slice(i, i + FIRESTORE_BATCH_LIMIT);
      try {
        const batch = writeBatch(db);
        for (const item of chunk) batch.delete(item.ref as never);
        await batch.commit();
        for (const item of chunk) result.deleted[item.kind] += 1;
      } catch {
        // One retry for transient failures.
        try {
          const batch = writeBatch(db);
          for (const item of chunk) batch.delete(item.ref as never);
          await batch.commit();
          for (const item of chunk) result.deleted[item.kind] += 1;
        } catch {
          ok = false;
        }
      }
    }
    return ok;
  };

  const taskRefs = tasksSnap.docs.map((d) => ({ ref: d.ref, kind: 'tasks' as const }));
  const moduleRefs = modulesSnap.docs.map((d) => ({ ref: d.ref, kind: 'modules' as const }));
  const blockRefs = courseBlocks.map((d) => ({ ref: d.ref, kind: 'studyBlocks' as const }));
  const sessionRefs = courseSessions.map((d) => ({ ref: d.ref, kind: 'focusSessions' as const }));
  const courseRef = { ref: doc(db, userCoursePath(uid, courseId)), kind: 'course' as const };

  // Modules and tasks first (children), then blocks/sessions, then the course.
  const childrenOk = await runChunks([...taskRefs, ...moduleRefs]);
  const relatedOk = await runChunks([...blockRefs, ...sessionRefs]);
  const courseOk = await runChunks([courseRef]);

  if (!childrenOk) result.failedKinds.push('modules/tasks');
  if (!relatedOk) result.failedKinds.push('study blocks/focus sessions');
  if (!courseOk) result.failedKinds.push('course document');
  result.complete = childrenOk && relatedOk && courseOk;

  return result;
}
