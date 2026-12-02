/**
 * Course creation wizard step model (pure domain logic, unit-tested).
 *
 * Eight stages (directive §2):
 *   source → basics → modules → lessons → workload → timeline → timetable → review
 *
 * Each stage declares its own validation so Continue never lets invalid
 * mandatory data pass silently, while temporary emptiness (e.g. a
 * newly-added module) is tolerated mid-edit and reported precisely.
 * Weekly availability (timetable stage) is a user-level planner preference
 * validated for shape only — never stored in CourseDraft.
 */
import { draftReadyToConfirm, type CourseDraft } from './courseSchema';

export const WIZARD_STEPS = [
  { key: 'source', title: 'Course source', hint: 'Choose how to bring the course information in.' },
  { key: 'basics', title: 'Course basics', hint: 'The basics — title, provider, description.' },
  { key: 'modules', title: 'Module outline', hint: 'Add and organise the course modules.' },
  { key: 'lessons', title: 'Lessons & assessments', hint: 'Add the lessons inside each module.' },
  { key: 'workload', title: 'Workload', hint: 'Optional study-time estimates.' },
  { key: 'timeline', title: 'Timeline & requirements', hint: 'Dates and prerequisites, when the course states them.' },
  { key: 'timetable', title: 'Study timetable', hint: 'Your usual study periods across all courses.' },
  { key: 'review', title: 'Review & confirm', hint: 'Check everything, then save the course.' },
] as const;

export type WizardStepKey = (typeof WIZARD_STEPS)[number]['key'];
export type WizardStepIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Stage index for navigation (Review Edit buttons, handoffs). */
export function stepIndexForKey(key: WizardStepKey): WizardStepIndex {
  return WIZARD_STEPS.findIndex((s) => s.key === key) as WizardStepIndex;
}

/** Stage key a Review section should jump to. */
export const REVIEW_EDIT_TARGETS = {
  basics: 'basics',
  modules: 'modules',
  lessons: 'lessons',
  workload: 'workload',
  timeline: 'timeline',
  timetable: 'timetable',
} as const satisfies Record<string, WizardStepKey>;

export type StepValidation = {
  canContinue: boolean;
  messages: string[];
};

export interface TimelineDraftFields {
  startDate: string | null;
  endDate: string | null;
  targetCompletionDate: string | null;
}

/** Timeline cross-field validation (stage 6). */
export function validateTimeline(fields: TimelineDraftFields): string[] {
  const messages: string[] = [];
  const { startDate: start, endDate: end, targetCompletionDate: target } = fields;
  if (start && end && start > end) {
    messages.push('The end date is before the start date.');
  }
  if (start && target && target < start) {
    messages.push('The target completion date is before the start date.');
  }
  return messages;
}

/** Availability window shape validation (stage 7, optional stage). */
export function validateAvailabilityWindow(win: {
  localStart: string;
  localEnd: string;
}): string[] {
  const messages: string[] = [];
  const timeRe = /^\d{2}:\d{2}$/;
  if (!timeRe.test(win.localStart) || !timeRe.test(win.localEnd)) {
    messages.push('Start and end times must be HH:MM.');
    return messages;
  }
  if (win.localEnd <= win.localStart) {
    messages.push('End time must be after start time.');
  }
  return messages;
}

/**
 * Stage-specific validation. The source stage is validated by the intake
 * UI itself (a source must be chosen before the wizard starts); timetable
 * is optional and validated only when the learner supplies windows.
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

    case 'basics': {
      const messages: string[] = [];
      const title = draft.title.value?.trim();
      if (!title) {
        messages.push('Course title is required.');
      } else if (title.length < 2) {
        messages.push('Course title is too short.');
      }
      return { canContinue: messages.length === 0, messages };
    }

    case 'modules': {
      const messages: string[] = [];
      draft.modules.forEach((mod, index) => {
        if (mod.title.trim().length === 0) {
          messages.push(`Module ${index + 1} needs a title.`);
        }
      });
      return { canContinue: messages.length === 0, messages };
    }

    case 'lessons': {
      const messages: string[] = [];
      draft.modules.forEach((mod, index) => {
        mod.tasks.forEach((task, taskIndex) => {
          if (task.title.trim().length === 0) {
            messages.push(
              `Lesson ${taskIndex + 1} in "${mod.title || `Module ${index + 1}`}" needs a title.`,
            );
          }
        });
      });
      if (messages.length === 0 && draft.modules.every((m) => m.tasks.length === 0)) {
        // Informational only: lesson-less modules remain valid; review-time
        // readiness still requires at least one module or task overall.
        messages.push(
          'Modules without lessons are saved fine, but the planner needs at least one lesson or task to generate study sessions.',
        );
      }
      const titleErrors = messages.filter((m) => m.includes('needs a title'));
      return { canContinue: titleErrors.length === 0, messages };
    }

    case 'workload': {
      // Estimates are entirely optional — unknowns stay unknown.
      return { canContinue: true, messages: [] };
    }

    case 'timeline': {
      const messages = validateTimeline({
        startDate: draft.startDate.value,
        endDate: draft.endDate.value,
        targetCompletionDate: draft.targetCompletionDate.value,
      });
      const deadline = draft.assessmentDeadline.value;
      const start = draft.startDate.value;
      if (start && deadline && deadline < start) {
        messages.push('The assessment deadline is before the start date.');
      }
      return { canContinue: messages.length === 0, messages };
    }

    case 'timetable': {
      // Optional: the learner may skip entirely. Existing saved windows are
      // managed here but never stored inside the course draft.
      return { canContinue: true, messages: [] };
    }

    case 'review': {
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
