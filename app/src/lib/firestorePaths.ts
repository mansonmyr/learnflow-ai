/**
 * Firestore path helpers enforcing the user-scoped data layout.
 * All private data lives under users/{uid}/ so Security Rules can
 * restrict every read/write to the authenticated owner.
 */

export function userDocPath(uid: string): string {
  return `users/${uid}`;
}

export function userPreferencesPath(uid: string): string {
  return `users/${uid}/preferences/main`;
}

export function userCoursesPath(uid: string): string {
  return `users/${uid}/courses`;
}

export function userCoursePath(uid: string, courseId: string): string {
  return `users/${uid}/courses/${courseId}`;
}

export function userModulesPath(uid: string, courseId: string): string {
  return `users/${uid}/courses/${courseId}/modules`;
}

export function userTasksPath(uid: string, courseId: string): string {
  return `users/${uid}/courses/${courseId}/tasks`;
}

export function userAvailabilityPath(uid: string): string {
  return `users/${uid}/availability`;
}

export function userStudyBlocksPath(uid: string): string {
  return `users/${uid}/studyBlocks`;
}

export function userFocusSessionsPath(uid: string): string {
  return `users/${uid}/focusSessions`;
}
