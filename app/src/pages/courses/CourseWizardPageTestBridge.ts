/**
 * Test-only bridge exposing the wizard's internal auto-fill helpers.
 * NOT imported by application code.
 */
export { prefillField, buildOutlineModules, parseDurationToMinutes, prefillFromCourseMetadata } from './CourseWizardPage';

import * as wizard from './CourseWizardPage';

export const __testables__ = wizard as unknown as {
  prefillField: typeof wizard.prefillField;
  buildOutlineModules: typeof wizard.buildOutlineModules;
  parseDurationToMinutes: typeof wizard.parseDurationToMinutes;
  prefillFromCourseMetadata: typeof wizard.prefillFromCourseMetadata;
};
