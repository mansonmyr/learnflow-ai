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
import { userCoursePath, userCoursesPath, userModulesPath, userTasksPath } from '../lib/firestorePaths';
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
export async function deleteCourse(uid: string, courseId: string): Promise<void> {
  const { db } = getFirebaseServices();
  const batch = writeBatch(db);
  const tasksSnap = await getDocs(collection(db, userTasksPath(uid, courseId)));
  for (const t of tasksSnap.docs) batch.delete(t.ref);
  const modulesSnap = await getDocs(collection(db, userModulesPath(uid, courseId)));
  for (const m of modulesSnap.docs) batch.delete(m.ref);
  batch.delete(doc(db, userCoursePath(uid, courseId)));
  await batch.commit();
}
