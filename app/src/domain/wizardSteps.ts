/**
 * Course creation wizard step model (pure domain logic, unit-tested).
 *
 * Five stages: source → details → structure → workload → review.
 * Each stage declares its own validation so Continue never lets
 * invalid mandatory data pass silently, while temporary emptiness
 * (e.g. a newly-added module) is tolerated mid-edit and reported
 * precisely.
 */
import { draftReadyToConfirm, type CourseDraft } from './courseSchema';

export const WIZARD_STEPS = [
  { key: 'source', title: 'Course source', hint: 'Choose how to bring the course information in.' },
  { key: 'details', title: 'Course details', hint: 'The basics — title, provider, description.' },
  { key: 'structure', title: 'Course structure', hint: 'Modules, lessons and assessments.' },
  { key: 'workload', title: 'Workload & timeline', hint: 'Estimates and dates. Leave unknowns blank.' },
  { key: 'review', title: 'Review & confirm', hint: 'Check everything, then save the course.' },
] as const;

export type WizardStepKey = (typeof WIZARD_STEPS)[number]['key'];
export type WizardStepIndex = 0 | 1 | 2 | 3 | 4;

export type StepValidation = {
  canContinue: boolean;
  messages: string[];
};

/** Which fields each step is responsible for. */
export function stepIndexForKey(key: WizardStepKey): WizardStepIndex {
  return WIZARD_STEPS.findIndex((s) => s.key === key) as WizardStepIndex;
}

/**
 * Stage-specific validation. The source stage is validated by the intake
 * UI itself (a source must be chosen before the wizard starts), so this
 * function covers details/structure/workload/review.
 */
export function validateStep(
  step: WizardStepKey,
  draft: CourseDraft,
  sourceChosen: boolean,
): StepValidation {
  switch (step) {
    case 'source':
      return {
        canContinue: sourceChosen,
        messages: sourceChosen ? [] : ['Choose a source for the course information.'],
      };

    case 'details': {
      const messages: string[] = [];
      const title = draft.title.value?.trim();
      if (!title) {
        messages.push('Course title is required.');
      } else if (title.length < 2) {
        messages.push('Course title is too short.');
      }
      return { canContinue: messages.length === 0, messages };
    }

    case 'structure': {
      const messages: string[] = [];
      const taskCount = draft.modules.reduce((sum, m) => sum + m.tasks.length, 0);
      if (draft.modules.length === 0 && taskCount === 0) {
        messages.push('Add at least one module or task.');
      }
      draft.modules.forEach((mod, index) => {
        if (mod.title.trim().length === 0) {
          messages.push(`Module ${index + 1} needs a title.`);
        }
        mod.tasks.forEach((task, taskIndex) => {
          if (task.title.trim().length === 0) {
            messages.push(
              `Task ${taskIndex + 1} in "${mod.title || `Module ${index + 1}`}" needs a title.`,
            );
          }
        });
      });
      return { canContinue: messages.length === 0, messages };
    }

    case 'workload': {
      // Estimates and dates are entirely optional — unknowns stay unknown.
      // Only cross-field sanity is checked.
      const messages: string[] = [];
      const start = draft.startDate.value;
      const end = draft.endDate.value;
      if (start && end && start > end) {
        messages.push('The end date is before the start date.');
      }
      const target = draft.targetCompletionDate.value;
      if (start && target && target < start) {
        messages.push('The target completion date is before the start date.');
      }
      return { canContinue: messages.length === 0, messages };
    }

    case 'review': {
      // Full save-time readiness applies here.
      const { ready, reasons } = draftReadyToConfirm(draft);
      return { canContinue: ready, messages: reasons };
    }
  }
}

/**
 * Can the learner move from step `from` to `from + 1`? Used by the wizard
 * to gate Continue; does not itself mutate anything.
 */
export function canAdvance(
  from: WizardStepKey,
  draft: CourseDraft,
  sourceChosen: boolean,
): boolean {
  return validateStep(from, draft, sourceChosen).canContinue;
}
