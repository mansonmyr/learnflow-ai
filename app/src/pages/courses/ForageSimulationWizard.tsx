/**
 * ForageSimulationWizard — manual external job-simulation planner
 * (Phase 5A §8).
 *
 * CRITICAL POLICY: Forage is NEVER scraped, fetched, crawled or parsed by
 * LearnFlow — no Firecrawl, no browser automation, no network retrieval of
 * any kind. The learner types their own simulation name and tasks; the
 * supplied URL is stored as a link reference only and opened in a new tab
 * on the learner's own device.
 *
 * Saves through the existing course/task model (saveCourse) so tasks are
 * immediately available to the deterministic ILMUtime planner.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import {
  SCHEMA_VERSION,
  validateCourseDraft,
  type CourseDraft,
} from '../../domain/courseSchema';
import { saveCourse } from '../../services/courseRepository';

interface ForageTask {
  localId: string;
  title: string;
  estimatedMinutes: number | null;
  targetDate: string | null;
  priority: 'low' | 'normal' | 'high';
}

const EXAMPLE_URL = 'https://www.theforage.com/simulations/datacom/automation-zn3l';

export function ForageSimulationWizard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  const [simulationName, setSimulationName] = useState('Forage Simulation');
  const [simulationUrl, setSimulationUrl] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [tasks, setTasks] = useState<ForageTask[]>([
    { localId: 'ft-1', title: '', estimatedMinutes: null, targetDate: null, priority: 'normal' },
  ]);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const totalMinutes = useMemo(
    () => tasks.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0),
    [tasks],
  );

  const updateTask = (id: string, patch: Partial<ForageTask>) =>
    setTasks((prev) => prev.map((t) => (t.localId === id ? { ...t, ...patch } : t)));

  const addTask = () =>
    setTasks((prev) => [
      ...prev,
      { localId: `ft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: '', estimatedMinutes: null, targetDate: null, priority: 'normal' },
    ]);

  const removeTask = (id: string) => setTasks((prev) => prev.filter((t) => t.localId !== id));

  const moveTask = (index: number, delta: -1 | 1) =>
    setTasks((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });

  const validateUrl = (): boolean => {
    const trimmed = simulationUrl.trim();
    if (trimmed.length === 0) {
      setUrlError('Add the simulation URL from Forage (link reference only).');
      return false;
    }
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:') {
        setUrlError('The URL must use https.');
        return false;
      }
    } catch {
      setUrlError('That does not look like a valid URL.');
      return false;
    }
    setUrlError(null);
    return true;
  };

  const validateTasks = (): boolean => {
    const empty = tasks.filter((t) => t.title.trim().length === 0);
    if (tasks.length === 0 || empty.length > 0) {
      setTaskError('Every task needs a title — add at least three tasks for a typical simulation.');
      return false;
    }
    setTaskError(null);
    return true;
  };

  const handleSave = async () => {
    if (!user || saving) return;
    if (!validateUrl() || !validateTasks()) return;
    setSaving(true);
    setSaveError(null);
    try {
      const draft: CourseDraft = validateCourseDraft({
        schemaVersion: SCHEMA_VERSION,
        title: { value: simulationName.trim() || 'Forage Simulation', provenance: 'user_entered' },
        provider: { value: 'Forage', provenance: 'user_entered' },
        description: {
          value: description.trim() || null,
          provenance: 'user_entered',
        },
        language: { value: null, provenance: 'unknown' },
        targetCompletionDate: { value: targetDate || null, provenance: 'user_entered' },
        startDate: { value: null, provenance: 'unknown' },
        endDate: { value: null, provenance: 'unknown' },
        estimatedTotalMinutes: {
          value: totalMinutes > 0 ? totalMinutes : null,
          provenance: totalMinutes > 0 ? ('derived' as const) : 'unknown',
        },
        weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
        format: { value: 'External job simulation', provenance: 'user_entered' },
        prerequisites: { value: null, provenance: 'unknown' },
        assessmentDeadline: { value: null, provenance: 'unknown' },
        sourceAuthor: { value: null, provenance: 'unknown' },
        sourceType: 'url_reference',
        sourceUrl: simulationUrl.trim(),
        importNote:
          'Manually entered Forage simulation. LearnFlow never retrieves Forage content — the URL is a reference only; the simulation itself stays on the Forage website.',
        modules: [
          {
            localId: 'forage-tasks',
            title: 'My tasks',
            description: { value: 'Tasks the learner entered for this simulation.', provenance: 'user_entered' },
            sortOrder: 0,
            estimatedMinutes: {
              value: totalMinutes > 0 ? totalMinutes : null,
              provenance: totalMinutes > 0 ? ('derived' as const) : 'unknown',
            },
            tasks: tasks.map((t, i) => ({
              localId: t.localId,
              title: t.title.trim(),
              sortOrder: i,
              estimatedMinutes:
                t.estimatedMinutes !== null
                  ? { value: t.estimatedMinutes, provenance: 'user_entered' as const }
                  : { value: null, provenance: 'unknown' as const },
              dueDate: { value: t.targetDate, provenance: 'user_entered' as const },
              sourcePage: null,
              sourceUrl: simulationUrl.trim(),
              completedMinutes: 0,
            })),
          },
        ],
        missingFields: totalMinutes === 0 ? ['estimatedTotalMinutes'] : [],
        assumptions: [
          'All simulation details were entered manually by the learner. No automated retrieval was performed.',
        ],
      });
      const id = await saveCourse(user.uid, draft, { confirm: true });
      navigate(`/courses/${id}`, { replace: true });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the simulation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card solid-surface forage-wizard" aria-label="Add a Forage Simulation">
      <h2>Add a Forage Simulation</h2>
      <p className="muted">
        LearnFlow manages your time and task progress for external job
        simulations. The simulation itself stays on Forage — LearnFlow never
        retrieves, parses or stores Forage content. You enter everything
        manually.
      </p>
      <p className="muted">
        Step {step + 1} of 4 ·{' '}
        {['Simulation details', 'My tasks', 'Review', 'Add to ILMUtime'][step]}
      </p>

      {saveError && (
        <div className="state state-notice" role="alert"><p>{saveError}</p></div>
      )}

      {step === 0 && (
        <div className="wizard-fields">
          <div className="field">
            <label htmlFor="forage-name">Simulation name</label>
            <input
              id="forage-name"
              value={simulationName}
              onChange={(e) => setSimulationName(e.target.value)}
              placeholder="Forage Simulation"
            />
          </div>
          <div className="field">
            <label htmlFor="forage-url">Simulation URL (link reference only)</label>
            <input
              id="forage-url"
              type="url"
              value={simulationUrl}
              onChange={(e) => setSimulationUrl(e.target.value)}
              placeholder={EXAMPLE_URL}
            />
            {urlError && <span className="wizard-validation" role="alert">{urlError}</span>}
          </div>
          <div className="field">
            <label htmlFor="forage-desc">Description (optional)</label>
            <textarea
              id="forage-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="forage-date">Target completion date (optional)</label>
            <input id="forage-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
          <div className="wizard-inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (validateUrl()) setStep(1);
              }}
            >
              Continue →
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="wizard-fields">
          <p className="muted">Enter the tasks as you see them on Forage. Only titles and your own estimates — never copy task content or answers.</p>
          {tasks.map((t, i) => (
            <div key={t.localId} className="forage-task-row">
              <div className="field">
                <label htmlFor={`ft-title-${t.localId}`}>Task {i + 1}</label>
                <input
                  id={`ft-title-${t.localId}`}
                  value={t.title}
                  onChange={(e) => updateTask(t.localId, { title: e.target.value })}
                  placeholder="e.g. Research automation tools"
                />
              </div>
              <div className="field-grid">
                <label className="field">
                  Estimated minutes
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={t.estimatedMinutes ?? ''}
                    onChange={(e) =>
                      updateTask(t.localId, { estimatedMinutes: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </label>
                <label className="field">
                  Target date
                  <input
                    type="date"
                    value={t.targetDate ?? ''}
                    onChange={(e) => updateTask(t.localId, { targetDate: e.target.value || null })}
                  />
                </label>
                <label className="field">
                  Priority
                  <select
                    value={t.priority}
                    onChange={(e) => updateTask(t.localId, { priority: e.target.value as 'low' | 'normal' | 'high' })}
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </label>
              </div>
              <div className="wizard-inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => moveTask(i, -1)} disabled={i === 0}>↑</button>
                <button type="button" className="btn btn-ghost" onClick={() => moveTask(i, 1)} disabled={i === tasks.length - 1}>↓</button>
                <button type="button" className="btn btn-ghost" onClick={() => removeTask(t.localId)}>Remove</button>
              </div>
            </div>
          ))}
          {taskError && <span className="wizard-validation" role="alert">{taskError}</span>}
          <button type="button" className="btn btn-secondary" onClick={addTask}>
            Add task
          </button>
          <div className="wizard-inline-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(0)}>← Back</button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (validateTasks()) setStep(2);
              }}
            >
              Continue →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="wizard-fields">
          <h3>Review</h3>
          <dl className="detail-list">
            <div><dt>Simulation</dt><dd>{simulationName}</dd></div>
            <div><dt>Tasks</dt><dd>{tasks.length}</dd></div>
            <div><dt>Estimated workload</dt><dd>{totalMinutes > 0 ? `${Math.round(totalMinutes / 60)} h ${totalMinutes % 60} min` : 'no estimates'}</dd></div>
          </dl>
          <ol className="task-view-list">
            {tasks.map((t) => (
              <li key={t.localId}>
                <span>{t.title}</span>
                <span className="muted">
                  {t.estimatedMinutes !== null ? `${t.estimatedMinutes} min` : 'no estimate'}
                  {t.targetDate ? ` · by ${t.targetDate}` : ''} · {t.priority}
                </span>
              </li>
            ))}
          </ol>
          <div className="wizard-inline-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>← Back</button>
            <button type="button" className="btn btn-primary" onClick={() => setStep(3)}>Continue →</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="wizard-fields">
          <h3>Add to ILMUtime</h3>
          <p className="muted">
            Saving creates a course with your tasks as lessons — they become
            available to the deterministic planner immediately. Completion
            tracking happens here; submitting the actual simulation happens on
            the Forage website.
          </p>
          <a href={simulationUrl} target="_blank" rel="noreferrer noopener" className="btn btn-secondary">
            Open simulation on Forage ↗
          </a>
          <div className="wizard-inline-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(2)}>← Back</button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleSave()}>
              {saving ? 'Saving…' : 'Save simulation'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
