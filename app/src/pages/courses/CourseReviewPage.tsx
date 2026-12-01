import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import {
  SCHEMA_VERSION,
  draftReadyToConfirm,
  emptyManualDraft,
  validateCourseDraft,
  type CourseDraft,
  type ModuleDraft,
  type TaskDraft,
} from '../../domain/courseSchema';
import { checkAiAvailability, extractCourseDraft, ExtractionError } from '../../services/courseExtractionService';
import { saveCourse, loadCourse } from '../../services/courseRepository';

type ProvenancedField = { value: string | number | null; provenance: string };
type ProvenancedKey = {
  [K in keyof CourseDraft]: CourseDraft[K] extends ProvenancedField ? K : never;
}[keyof CourseDraft];

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const PROVENANCE_LABELS: Record<string, string> = {
  user_entered: 'You entered',
  source_stated: 'From source',
  derived: 'Calculated',
  ai_proposed: 'AI proposed',
  unknown: 'Unspecified',
};

let localIdCounter = 0;
function nextLocalId(prefix: string) {
  localIdCounter += 1;
  return `new-${prefix}-${localIdCounter}`;
}

/** Read intake handoff data stashed by the intake page. */
function readIntakeHandoff(): {
  text: string | null;
  docName: string | null;
  pages: number[];
  url: string | null;
} {
  return {
    text: sessionStorage.getItem('learnflow-intake-text'),
    docName: sessionStorage.getItem('learnflow-intake-doc-name'),
    pages: JSON.parse(sessionStorage.getItem('learnflow-intake-pages') ?? '[]') as number[],
    url: sessionStorage.getItem('learnflow-intake-url'),
  };
}

export default function CourseReviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { courseId } = useParams<{ courseId?: string }>();
  const [params] = useSearchParams();
  const source = params.get('source') ?? 'manual';

  const [draft, setDraft] = useState<CourseDraft>(() => emptyManualDraft());
  const [aiText, setAiText] = useState('');
  const [aiState, setAiState] = useState<'hidden' | 'offer' | 'running' | 'error' | 'done'>('hidden');
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiConsent, setAiConsent] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);

  // Load existing course when editing (courseId present), or set up from
  // the intake handoff when creating.
  useEffect(() => {
    let cancelled = false;
    if (courseId && user) {
      setEditing(true);
      loadCourse(user.uid, courseId)
        .then((data) => {
          if (cancelled || !data) return;
          const rebuilt = courseFromStored(data);
          setDraft(rebuilt);
        })
        .catch(() => setSaveError('This course could not be loaded.'));
    } else if (source === 'url_reference') {
      const handoff = readIntakeHandoff();
      setDraft((d) => ({
        ...d,
        sourceType: 'url_reference',
        sourceUrl: handoff.url,
      }));
    } else if (source === 'pdf') {
      const handoff = readIntakeHandoff();
      setDraft((d) => ({
        ...d,
        sourceType: 'pdf',
        sourceDocumentName: handoff.docName,
      }));
      if (handoff.text) {
        setAiText(handoff.text);
        setAiState('offer');
      }
    } else if (source === 'pasted_text') {
      const handoff = readIntakeHandoff();
      setDraft((d) => ({ ...d, sourceType: 'pasted_text' }));
      if (handoff.text) {
        setAiText(handoff.text);
        setAiState('offer');
      }
    }
    return () => {
      cancelled = true;
    };
  }, [courseId, user, source]);

  const readiness = useMemo(() => draftReadyToConfirm(draft), [draft]);

  const updateDraft = (patch: Partial<CourseDraft>) => {
    setDraft((d) => validateCourseDraft({ ...d, ...patch, schemaVersion: SCHEMA_VERSION }));
    setSaveState('idle');
  };

  const setProvenanced = (
    key: ProvenancedKey,
    value: string | number | null,
  ) => {
    setDraft((d) =>
      validateCourseDraft({
        ...d,
        [key]: { value, provenance: 'user_entered' },
        schemaVersion: SCHEMA_VERSION,
      }),
    );
    setSaveState('idle');
  };

  const runAi = async () => {
    if (!aiConsent) return;
    setAiState('running');
    setAiError(null);
    try {
      const proposed = await extractCourseDraft({ text: aiText, userConsent: true });
      setDraft(proposed);
      setAiState('done');
    } catch (error) {
      setAiState('error');
      setAiError(error instanceof ExtractionError ? error.message : 'AI structuring failed.');
    }
  };

  const handleSave = async (confirm: boolean) => {
    if (!user) return;
    const { ready, reasons } = readiness;
    if (!ready) {
      setBlockers(reasons);
      return;
    }
    setBlockers([]);
    setSaveState('saving');
    setSaveError(null);
    try {
      const id = await saveCourse(user.uid, draft, { courseId, confirm });
      setSaveState('saved');
      // Only navigate on confirmed Firestore success.
      navigate(`/courses/${id}`, { replace: true });
    } catch (error) {
      setSaveState('error');
      setSaveError(
        error instanceof Error ? error.message : 'The course could not be saved. Please try again.',
      );
    }
  };

  const aiAvailable = useMemo(() => checkAiAvailability().available, []);

  return (
    <section className="page">
      <header className="page-header">
        <h1>{editing ? 'Edit course' : 'Review the course'}</h1>
        <p>
          {editing
            ? 'Changes are saved to the same course — no duplicates are created.'
            : 'Check the details, fill in what you know, and correct anything that looks wrong. Unknown fields can stay blank.'}
        </p>
      </header>

      {saveState === 'saving' && (
        <div className="state" role="status" aria-live="polite">Saving the course…</div>
      )}

      {saveError && <ErrorMessage message={saveError} />}

      {blockers.length > 0 && (
        <ErrorMessage title="Before you can save" message={blockers.join(' ')} />
      )}

      <CourseFields draft={draft} onSetProvenanced={setProvenanced} />

      <ModulesEditor
        modules={draft.modules}
        onChange={(modules) => updateDraft({ modules })}
      />

      {aiState !== 'hidden' && aiState !== 'done' && (
        <AiPanel
          state={aiState}
          text={aiText}
          consent={aiConsent}
          error={aiError}
          available={aiAvailable}
          onConsent={setAiConsent}
          onRun={runAi}
          onText={setAiText}
          onSkip={() => {
            setAiState('hidden');
          }}
        />
      )}

      {aiState === 'done' && (
        <div className="state state-notice">
          <p>AI proposed a structure from your source text. Every field above is labelled and editable — review it before saving.</p>
          <button type="button" className="link" onClick={() => setAiState('offer')}>
            Re-run structuring
          </button>
        </div>
      )}

      <footer className="review-footer glass-toolbar">
        <span className="muted">
          {readiness.ready
            ? 'Ready to save.'
            : readiness.reasons[0]}
        </span>
        <div className="intake-actions">
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/courses/new')}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saveState === 'saving'}
            onClick={() => handleSave(true)}
          >
            {editing ? 'Save changes' : 'Confirm & save course'}
          </button>
        </div>
      </footer>
    </section>
  );
}

function CourseFields({
  draft,
  onSetProvenanced,
}: {
  draft: CourseDraft;
  onSetProvenanced: (key: ProvenancedKey, value: string | number | null) => void;
}) {
  return (
    <div className="card solid-surface">
      <h2>Course details</h2>

      <div className="field">
        <label htmlFor="course-title">
          Course title <span className="required">*</span>
        </label>
        <input
          id="course-title"
          type="text"
          required
          value={draft.title.value ?? ''}
          onChange={(e) => onSetProvenanced('title', e.target.value || null)}
        />
        {draft.title.value && <ProvenanceChip provenance={draft.title.provenance} />}
      </div>

      <div className="field">
        <label htmlFor="course-provider">Provider or institution</label>
        <input
          id="course-provider"
          type="text"
          value={draft.provider.value ?? ''}
          onChange={(e) => onSetProvenanced('provider', e.target.value || null)}
        />
      </div>

      <div className="field">
        <label htmlFor="course-description">Description</label>
        <textarea
          id="course-description"
          rows={4}
          value={draft.description.value ?? ''}
          onChange={(e) => onSetProvenanced('description', e.target.value || null)}
        />
      </div>

      <div className="field-grid">
        <div className="field">
          <label htmlFor="course-format">Learning format</label>
          <select
            id="course-format"
            value={draft.format.value ?? ''}
            onChange={(e) => onSetProvenanced('format', e.target.value || null)}
          >
            <option value="">Unspecified</option>
            <option value="self-paced">Self-paced online</option>
            <option value="cohort">Cohort / scheduled</option>
            <option value="hybrid">Hybrid</option>
            <option value="in-person">In person</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="course-hours">Estimated total hours</label>
          <input
            id="course-hours"
            type="number"
            min={0}
            step={1}
            value={draft.estimatedTotalMinutes.value !== null ? draft.estimatedTotalMinutes.value / 60 : ''}
            onChange={(e) => {
              const hours = e.target.value === '' ? null : Number(e.target.value);
              onSetProvenanced('estimatedTotalMinutes', hours === null ? null : Math.round(hours * 60));
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="course-weekly">Weekly workload hours</label>
          <input
            id="course-weekly"
            type="number"
            min={0}
            step={1}
            value={draft.weeklyWorkloadMinutes.value !== null ? draft.weeklyWorkloadMinutes.value / 60 : ''}
            onChange={(e) => {
              const hours = e.target.value === '' ? null : Number(e.target.value);
              onSetProvenanced('weeklyWorkloadMinutes', hours === null ? null : Math.round(hours * 60));
            }}
          />
        </div>
      </div>

      <div className="field-grid">
        <div className="field">
          <label htmlFor="course-start">Start date</label>
          <input
            id="course-start"
            type="date"
            value={draft.startDate.value ?? ''}
            onChange={(e) => onSetProvenanced('startDate', e.target.value || null)}
          />
        </div>
        <div className="field">
          <label htmlFor="course-end">End date</label>
          <input
            id="course-end"
            type="date"
            value={draft.endDate.value ?? ''}
            onChange={(e) => onSetProvenanced('endDate', e.target.value || null)}
          />
        </div>
        <div className="field">
          <label htmlFor="course-target">Target completion</label>
          <input
            id="course-target"
            type="date"
            value={draft.targetCompletionDate.value ?? ''}
            onChange={(e) => onSetProvenanced('targetCompletionDate', e.target.value || null)}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="course-assessment">Assessment deadline</label>
        <input
          id="course-assessment"
          type="date"
          value={draft.assessmentDeadline.value ?? ''}
          onChange={(e) => onSetProvenanced('assessmentDeadline', e.target.value || null)}
        />
      </div>

      <div className="field">
        <label htmlFor="course-prereq">Prerequisites</label>
        <textarea
          id="course-prereq"
          rows={2}
          value={draft.prerequisites.value ?? ''}
          onChange={(e) => onSetProvenanced('prerequisites', e.target.value || null)}
        />
      </div>

      {draft.sourceUrl && (
        <p className="muted source-ref">
          Source reference: <a href={draft.sourceUrl} target="_blank" rel="noreferrer noopener">{draft.sourceUrl}</a>
          <br />
          <span className="muted">Saved as a reference only — LearnFlow did not retrieve this page.</span>
        </p>
      )}
      {draft.sourceDocumentName && (
        <p className="muted source-ref">Source document: {draft.sourceDocumentName} (processed locally in your browser)</p>
      )}
    </div>
  );
}

function ModulesEditor({
  modules,
  onChange,
}: {
  modules: ModuleDraft[];
  onChange: (modules: ModuleDraft[]) => void;
}) {
  const addModule = () => {
    onChange([
      ...modules,
      {
        localId: nextLocalId('mod'),
        title: '',
        description: { value: null, provenance: 'unknown' },
        sortOrder: modules.length,
        estimatedMinutes: { value: null, provenance: 'unknown' },
        tasks: [],
      },
    ]);
  };

  const updateModule = (index: number, patch: Partial<ModuleDraft>) => {
    onChange(modules.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  };

  const removeModule = (index: number) => {
    onChange(modules.filter((_, i) => i !== index).map((m, i) => ({ ...m, sortOrder: i })));
  };

  return (
    <div className="modules-editor">
      <div className="modules-header">
        <h2>Modules & tasks</h2>
        <button type="button" className="btn btn-secondary" onClick={addModule}>
          Add module
        </button>
      </div>

      {modules.length === 0 && (
        <p className="muted">No modules yet. Add at least one module or task to save the course.</p>
      )}

      {modules.map((mod, index) => (
        <fieldset key={mod.localId} className="module-editor solid-surface">
          <legend>Module {index + 1}</legend>
          <div className="module-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => removeModule(index)}
              aria-label={`Remove module ${index + 1}`}
            >
              Remove module
            </button>
          </div>
          <div className="field">
            <label htmlFor={`mod-title-${mod.localId}`}>Module title</label>
            <input
              id={`mod-title-${mod.localId}`}
              type="text"
              value={mod.title}
              onChange={(e) => updateModule(index, { title: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor={`mod-minutes-${mod.localId}`}>Estimated minutes</label>
            <input
              id={`mod-minutes-${mod.localId}`}
              type="number"
              min={0}
              step={5}
              value={mod.estimatedMinutes.value ?? ''}
              onChange={(e) =>
                updateModule(index, {
                  estimatedMinutes: {
                    value: e.target.value === '' ? null : Number(e.target.value),
                    provenance: 'user_entered',
                  },
                })
              }
            />
          </div>

          <TaskListEditor
            moduleId={mod.localId}
            tasks={mod.tasks}
            onChange={(tasks) => updateModule(index, { tasks })}
          />
        </fieldset>
      ))}
    </div>
  );
}

function TaskListEditor({
  moduleId,
  tasks,
  onChange,
}: {
  moduleId: string;
  tasks: TaskDraft[];
  onChange: (tasks: TaskDraft[]) => void;
}) {
  const addTask = () => {
    onChange([
      ...tasks,
      {
        localId: nextLocalId('task'),
        title: '',
        sortOrder: tasks.length,
        estimatedMinutes: { value: null, provenance: 'unknown' },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        completedMinutes: 0,
      },
    ]);
  };

  const updateTask = (index: number, patch: Partial<TaskDraft>) => {
    onChange(tasks.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const removeTask = (index: number) => {
    onChange(tasks.filter((_, i) => i !== index).map((t, i) => ({ ...t, sortOrder: i })));
  };

  return (
    <div className="task-list">
      <div className="task-list-header">
        <h3>Tasks / lessons</h3>
        <button type="button" className="btn btn-secondary" onClick={addTask}>
          Add task
        </button>
      </div>
      {tasks.length === 0 && <p className="muted">No tasks in this module yet.</p>}
      {tasks.map((task, index) => (
        <div key={task.localId} className="task-editor">
          <div className="task-editor-row">
            <div className="field">
              <label htmlFor={`task-title-${task.localId}`}>Task title</label>
              <input
                id={`task-title-${task.localId}`}
                type="text"
                value={task.title}
                onChange={(e) => updateTask(index, { title: e.target.value })}
              />
            </div>
            <div className="field task-minutes">
              <label htmlFor={`task-min-${task.localId}`}>Minutes</label>
              <input
                id={`task-min-${task.localId}`}
                type="number"
                min={0}
                step={5}
                value={task.estimatedMinutes.value ?? ''}
                onChange={(e) =>
                  updateTask(index, {
                    estimatedMinutes: {
                      value: e.target.value === '' ? null : Number(e.target.value),
                      provenance: 'user_entered',
                    },
                  })
                }
              />
            </div>
            <div className="field task-due">
              <label htmlFor={`task-due-${task.localId}`}>Due date</label>
              <input
                id={`task-due-${task.localId}`}
                type="date"
                value={task.dueDate.value ?? ''}
                onChange={(e) =>
                  updateTask(index, {
                    dueDate: { value: e.target.value || null, provenance: 'user_entered' },
                  })
                }
              />
            </div>
            <button
              type="button"
              className="btn btn-ghost task-remove"
              onClick={() => removeTask(index)}
              aria-label={`Remove task ${index + 1}`}
            >
              ✕
            </button>
          </div>
        </div>
      ))}
      <p className="muted module-id-hint">{moduleId.startsWith('new-') ? '' : ''}</p>
    </div>
  );
}

function AiPanel({
  state,
  text,
  consent,
  error,
  available,
  onConsent,
  onRun,
  onText,
  onSkip,
}: {
  state: 'offer' | 'running' | 'error';
  text: string;
  consent: boolean;
  error: string | null;
  available: boolean;
  onConsent: (v: boolean) => void;
  onRun: () => void;
  onText: (v: string) => void;
  onSkip: () => void;
}) {
  return (
    <div className="card glass-surface ai-panel">
      <h2>Structure with AI</h2>
      <p className="muted">
        Optional. You can also fill in the course details yourself — everything works
        without AI.
      </p>
      {!available && (
        <p className="form-notice">
          AI structuring is not available right now. Continue with manual entry below.
        </p>
      )}
      {available && (
        <>
          <div className="field">
            <label htmlFor="ai-source-text">Source text</label>
            <textarea
              id="ai-source-text"
              rows={6}
              value={text}
              onChange={(e) => onText(e.target.value)}
            />
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => onConsent(e.target.checked)}
              disabled={state === 'running'}
            />
            <span>
              I have the right to process this text and consent to sending it to the
              configured AI provider (Google Gemini) for structuring.
            </span>
          </label>
          {state === 'error' && error && <ErrorMessage message={error} />}
          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={onSkip}>
              Skip — I'll enter it myself
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!consent || state === 'running' || text.trim().length === 0}
              onClick={onRun}
            >
              {state === 'running' ? 'Structuring…' : 'Structure with AI'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ProvenanceChip({ provenance }: { provenance: string }) {
  return <span className="chip chip-provenance">{PROVENANCE_LABELS[provenance] ?? 'Unspecified'}</span>;
}

/** Rebuild an editable draft from stored course data (for reopening a course). */
function courseFromStored(data: {
  course: { title: string; provider: string | null; description: string | null; format: string | null; prerequisites: string | null; startDate: string | null; endDate: string | null; targetCompletionDate: string | null; assessmentDeadline: string | null; estimatedTotalMinutes: number | null; weeklyWorkloadMinutes: number | null; sourceType: string; sourceUrl: string | null; sourceDocumentName: string | null };
  modules: { id: string; title: string; description: string | null; estimatedMinutes: number | null }[];
  tasks: { id: string; moduleId: string | null; title: string; estimatedMinutes: number | null; dueDate: string | null; sourcePage: number | null; completedMinutes: number; status: string }[];
}): CourseDraft {
  const base = emptyManualDraft();
  const user = 'user_entered' as const;
  return {
    ...base,
    sourceType: (data.course.sourceType as CourseDraft['sourceType']) ?? 'manual',
    sourceUrl: data.course.sourceUrl,
    sourceDocumentName: data.course.sourceDocumentName,
    title: { value: data.course.title, provenance: user },
    provider: { value: data.course.provider, provenance: user },
    description: { value: data.course.description, provenance: user },
    format: { value: data.course.format, provenance: user },
    prerequisites: { value: data.course.prerequisites, provenance: user },
    startDate: { value: data.course.startDate, provenance: user },
    endDate: { value: data.course.endDate, provenance: user },
    targetCompletionDate: { value: data.course.targetCompletionDate, provenance: user },
    assessmentDeadline: { value: data.course.assessmentDeadline, provenance: user },
    estimatedTotalMinutes: { value: data.course.estimatedTotalMinutes, provenance: user },
    weeklyWorkloadMinutes: { value: data.course.weeklyWorkloadMinutes, provenance: user },
    modules: data.modules.map((m, i) => ({
      localId: m.id,
      title: m.title,
      description: { value: m.description, provenance: user },
      sortOrder: i,
      estimatedMinutes: { value: m.estimatedMinutes, provenance: user },
      tasks: data.tasks
        .filter((t) => t.moduleId === m.id)
        .map((t, j) => ({
          localId: t.id,
          title: t.title,
          sortOrder: j,
          estimatedMinutes: { value: t.estimatedMinutes, provenance: user },
          dueDate: { value: t.dueDate, provenance: user },
          sourcePage: t.sourcePage,
          completedMinutes: t.completedMinutes,
        })),
    })),
  };
}
