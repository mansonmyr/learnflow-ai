import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../components/ui/EmptyState';
import { PlannerWizard, type WizardResult } from '../components/planner/PlannerWizard';
import { DayTimeline } from '../components/planner/DayTimeline';
import { DraftPlanReview } from '../components/planner/DraftPlanReview';
import { ExportDialog } from '../components/planner/ExportDialog';
import { StreakDashboard } from '../components/planner/StreakDashboard';
import { ErrorMessage } from '../components/ui/ErrorMessage';
import {
  computeInAppReminders,
  defaultStudyPreferences,
  generateStudyPlan,
  getLocalDateInfo,
  localDateTimeToUtcMs,
  planMissedSessionRecovery,
  type AvailabilityException,
  type PlannerOutput,
  type PlannerTask,
  type RecoveryPlanResult,
  type StudyBlock,
  type StudyPreferences,
  type WeeklyAvailabilityWindow,
} from '../domain/studyPlanner';
import {
  applyApprovedPlan,
  completeStudyBlock,
  deleteAvailabilityRecord,
  listAllPlannerTasks,
  loadAvailability,
  loadStudyBlocks,
  loadStudyPreferences,
  saveStudyBlock,
  saveWeeklyWindow,
  updateTaskPlannerFields,
} from '../services/plannerRepository';

type ViewMode = 'weekly' | 'daily';

export default function PlannerPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<StudyPreferences>(() => defaultStudyPreferences());
  const [weeklyWindows, setWeeklyWindows] = useState<WeeklyAvailabilityWindow[]>([]);
  const [exceptions, setExceptions] = useState<AvailabilityException[]>([]);
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [blocks, setBlocks] = useState<StudyBlock[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>('weekly');
  const shiftSelectedDate = (delta: number) => {
    setSelectedDate((prev) => {
      const d = new Date(`${prev}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delta);
      return d.toISOString().slice(0, 10);
    });
  };
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getLocalDateInfo(Date.now(), defaultStudyPreferences().timezone).date,
  );
  const weekStart = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00Z`);
    const day = d.getUTCDay(); // 0=Sun
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
    return monday.toISOString().slice(0, 10);
  }, [selectedDate]);
  const weekEnd = useMemo(() => {
    const d = new Date(`${weekStart}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 6);
    return d.toISOString().slice(0, 10);
  }, [weekStart]);

  // Draft previews (must be explicitly approved before writing)
  const [draftPlan, setDraftPlan] = useState<PlannerOutput | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [wizardPrefs, setWizardPrefs] = useState<StudyPreferences>(prefs);
  const [recoveryPreview, setRecoveryPreview] = useState<RecoveryPlanResult | null>(null);

  // Inline duration estimate editing for tasks missing duration
  const [estimateInputs, setEstimateInputs] = useState<Record<string, string>>({});
  // Block move/resize/complete inline state
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [resizeMins, setResizeMins] = useState(50);
  const [completingBlockId, setCompletingBlockId] = useState<string | null>(null);
  const [actualMinutesInput, setActualMinutesInput] = useState<Record<string, string>>({});

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedPrefs, avail, loadedTasks, loadedBlocks] = await Promise.all([
        loadStudyPreferences(user.uid),
        loadAvailability(user.uid),
        listAllPlannerTasks(user.uid),
        loadStudyBlocks(user.uid),
      ]);
      setPrefs(loadedPrefs);
      setWeeklyWindows(avail.weeklyWindows);
      setExceptions(avail.exceptions);
      setTasks(loadedTasks);
      setBlocks(loadedBlocks);
      setSelectedDate(getLocalDateInfo(Date.now(), loadedPrefs.timezone).date);
    } catch {
      setError('Could not load planner data. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const nowIso = useMemo(() => new Date().toISOString(), [blocks, tasks]);
  const todayLocal = useMemo(
    () => getLocalDateInfo(Date.now(), prefs.timezone).date,
    [prefs.timezone],
  );

  const reminders = useMemo(
    () => computeInAppReminders({ nowIso, timezone: prefs.timezone, blocks, tasks }),
    [nowIso, prefs.timezone, blocks, tasks],
  );

  const overdueBlocks = useMemo(
    () =>
      blocks.filter(
        (b) => b.status === 'planned' && Date.parse(b.endAt) < Date.now(),
      ),
    [blocks],
  );

  const missedBlocksHistory = useMemo(
    () => blocks.filter((b) => b.status === 'missed'),
    [blocks],
  );

  const remainingStudyMinutes = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'completed' && t.estimatedMinutes !== null)
        .reduce(
          (sum, t) => sum + Math.max(0, (t.estimatedMinutes ?? 0) - t.completedMinutes),
          0,
        ),
    [tasks],
  );

  const overdueTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.status !== 'completed' && t.dueDate !== null && t.dueDate < todayLocal,
      ),
    [tasks, todayLocal],
  );

  const upcomingTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.status !== 'completed' && (t.dueDate === null || t.dueDate >= todayLocal),
      ),
    [tasks, todayLocal],
  );

  const tasksMissingEstimate = useMemo(
    () =>
      tasks.filter(
        (t) => t.status !== 'completed' && (t.estimatedMinutes === null || t.estimatedMinutes <= 0),
      ),
    [tasks],
  );

  // Group blocks by localDate for weekly agenda
  const blocksByDate = useMemo(() => {
    const map = new Map<string, StudyBlock[]>();
    for (const blk of blocks) {
      if (blk.status === 'cancelled') continue;
      const list = map.get(blk.localDate) ?? [];
      list.push(blk);
      map.set(blk.localDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [blocks]);

  const dailyBlocks = useMemo(
    () =>
      blocks.filter(
        (b) => b.localDate === selectedDate && b.status !== 'cancelled',
      ),
    [blocks, selectedDate],
  );

  // ------------------------------------------------------------------ Actions

  const handleGenerateDraft = (result: WizardResult) => {
    if (result.action === 'cancelled') {
      setWizardOpen(false);
      return;
    }
    setError(null);
    setNotice(null);
    setRecoveryPreview(null);
    // Course selection from wizard step 1 filters the scheduler input —
    // the deterministic engine remains untouched.
    const filter = result.taskFilter;
    const selectedTasks = tasks.filter((t) => filter.has(t.courseId));
    setPrefs(wizardPrefs);
    const output = generateStudyPlan({
      nowIso: new Date().toISOString(),
      preferences: wizardPrefs,
      weeklyWindows,
      exceptions,
      tasks: selectedTasks,
      existingBlocks: blocks,
    });
    if (!output.ok) {
      setError(output.error ?? 'Could not generate a draft schedule.');
      setWizardOpen(false);
      return;
    }
    setDraftPlan(output);
    setWizardOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApproveDraft = async (editedBlocks?: StudyBlock[]) => {
    if (!user || !draftPlan || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Learner-edited blocks (from the DraftPlanReview calendar editor)
      // replace the engine's proposed list; protected blocks remain
      // preserved by applyApprovedPlan itself.
      const blocksToSave =
        editedBlocks && editedBlocks.length > 0
          ? editedBlocks.filter((b) => b.status === 'planned' && !b.isLocked)
          : draftPlan.proposedBlocks;
      await applyApprovedPlan(user.uid, blocks, blocksToSave);
      setDraftPlan(null);
      setNotice(`Schedule approved: ${blocksToSave.length} study blocks saved.`);
      await refreshAll();
    } catch {
      setError('Could not save the approved schedule.');
    } finally {
      setBusy(false);
    }
  };

  const handleProposeRecovery = (targetIds?: string[]) => {
    setError(null);
    setNotice(null);
    setDraftPlan(null);
    const ids = targetIds ?? overdueBlocks.map((b) => b.id);
    if (ids.length === 0) {
      setError('No overdue sessions to replan.');
      return;
    }
    const actualMap: Record<string, number> = {};
    for (const id of ids) {
      const val = Number(actualMinutesInput[id] ?? 0);
      if (!Number.isNaN(val) && val > 0) actualMap[id] = val;
    }
    const result = planMissedSessionRecovery({
      nowIso: new Date().toISOString(),
      missedBlockIds: ids,
      actualMinutesByBlockId: actualMap,
      preferences: prefs,
      weeklyWindows,
      exceptions,
      tasks,
      existingBlocks: blocks,
    });
    if (!result.ok) {
      setError(result.error ?? 'Could not build recovery plan.');
      return;
    }
    setRecoveryPreview(result);
  };

  const handleApproveRecovery = async () => {
    if (!user || !recoveryPreview || busy) return;
    setBusy(true);
    setError(null);
    try {
      await applyApprovedPlan(
        user.uid,
        blocks,
        recoveryPreview.plan.proposedBlocks,
        recoveryPreview.missedBlocks,
      );
      setRecoveryPreview(null);
      setNotice('Recovery plan approved and saved.');
      await refreshAll();
    } catch {
      setError('Could not save recovery plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTaskEstimate = async (task: PlannerTask) => {
    if (!user) return;
    const raw = estimateInputs[task.id];
    const mins = Number(raw);
    if (Number.isNaN(mins) || mins <= 0) {
      setError('Enter a positive duration in minutes.');
      return;
    }
    try {
      await updateTaskPlannerFields(user.uid, task.courseId, task.id, {
        estimatedMinutes: Math.round(mins),
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, estimatedMinutes: Math.round(mins) } : t)),
      );
      setNotice(`Saved ${Math.round(mins)} min estimate for "${task.title}".`);
    } catch {
      setError('Could not update task duration.');
    }
  };

  const handleToggleLock = async (blk: StudyBlock) => {
    if (!user) return;
    const updated: StudyBlock = { ...blk, isLocked: !blk.isLocked };
    try {
      await saveStudyBlock(user.uid, updated);
      setBlocks((prev) => prev.map((b) => (b.id === blk.id ? updated : b)));
    } catch {
      setError('Could not update block lock.');
    }
  };

  const handleCompleteBlock = async (blk: StudyBlock) => {
    if (!user || busy) return;
    const raw = actualMinutesInput[blk.id];
    const mins = raw !== undefined ? Number(raw) : blk.plannedMinutes;
    if (Number.isNaN(mins) || mins < 0) {
      setError('Enter valid actual study minutes.');
      return;
    }
    setBusy(true);
    try {
      await completeStudyBlock(user.uid, blk, mins);
      setCompletingBlockId(null);
      setNotice(`Marked "${blk.title}" completed (${Math.round(mins)} min recorded).`);
      await refreshAll();
    } catch {
      setError('Could not complete study block.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkMissed = async (blk: StudyBlock) => {
    if (!user || busy) return;
    const updated: StudyBlock = {
      ...blk,
      status: 'missed',
      isLocked: false,
      actualMinutes: blk.actualMinutes ?? 0,
    };
    try {
      await saveStudyBlock(user.uid, updated);
      setBlocks((prev) => prev.map((b) => (b.id === blk.id ? updated : b)));
      setNotice(`"${blk.title}" recorded as missed in history.`);
    } catch {
      setError('Could not mark session missed.');
    }
  };

  const handleCancelBlock = async (blk: StudyBlock) => {
    if (!user || busy) return;
    const updated: StudyBlock = { ...blk, status: 'cancelled', isLocked: false };
    try {
      await saveStudyBlock(user.uid, updated);
      setBlocks((prev) => prev.map((b) => (b.id === blk.id ? updated : b)));
    } catch {
      setError('Could not cancel study block.');
    }
  };

  const openMoveResize = (blk: StudyBlock) => {
    const info = getLocalDateInfo(Date.parse(blk.startAt), blk.timezone);
    setEditingBlockId(blk.id);
    setMoveDate(info.date);
    setMoveTime(`${String(info.hour).padStart(2, '0')}:${String(info.minute).padStart(2, '0')}`);
    setResizeMins(blk.plannedMinutes);
  };

  const handleSaveMoveResize = async (blk: StudyBlock) => {
    if (!user || !moveDate || !moveTime) return;
    const mins = Math.max(prefs.minBlockMinutes, Math.min(prefs.maxBlockMinutes, resizeMins));
    const startMs = localDateTimeToUtcMs(moveDate, moveTime, prefs.timezone);
    const endMs = startMs + mins * 60_000;
    const updated: StudyBlock = {
      ...blk,
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      localDate: moveDate,
      timezone: prefs.timezone,
      plannedMinutes: mins,
      source: 'manual',
      isLocked: true,
    };
    try {
      await saveStudyBlock(user.uid, updated);
      setEditingBlockId(null);
      setBlocks((prev) =>
        prev.map((b) => (b.id === blk.id ? updated : b)).sort((a, b) => a.startAt.localeCompare(b.startAt)),
      );
      setNotice('Study block updated and protected from automatic overwrite.');
    } catch {
      setError('Could not update study block.');
    }
  };

  const formatLocalTime = (iso: string, tz: string) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <section className="page">
      <header className="page-header page-header-actions">
        <div>
          <h1>Study Plan</h1>
          <p className="studyplan-tagline">Make room for learning.</p>
          <p className="muted">
            {remainingStudyMinutes > 0 ? (
              <>
                Set up your availability schedule in Settings to plan your week —
                currently {remainingStudyMinutes} min available ({prefs.timezone}).
              </>
            ) : (
              <>
                No availability yet. Set up your weekly availability schedule in Settings
                so the planner has time windows to place your study sessions.
              </>
            )}
          </p>
        </div>
        <div className="wizard-inline-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>
            Export Calendar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setWizardPrefs(prefs);
              setWizardOpen(true);
            }}
            disabled={loading || busy}
          >
            Generate Draft Plan
          </button>
          {overdueBlocks.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleProposeRecovery()}
              disabled={loading || busy}
            >
              Replan Missed Work ({overdueBlocks.length})
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div className="state state-notice" role="status">
          <p>{notice}</p>
        </div>
      )}
      {error && <ErrorMessage message={error} onRetry={() => setError(null)} />}

      {reminders.length > 0 && (
        <div className="card" aria-label="In-app reminders">
          <h2>Reminders</h2>
          <ul className="task-view-list">
            {reminders.slice(0, 5).map((r) => (
              <li key={r.id}>
                <span>
                  <strong>{r.title}</strong> — <span className="muted">{r.detail}</span>
                </span>
                <Link to={r.linkTo} className="link">Open</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Draft Plan Review — interactive 4-panel editor */}
      {draftPlan && (
        <DraftPlanReview
          output={draftPlan}
          preferences={prefs}
          weeklyWindows={weeklyWindows}
          exceptions={exceptions}
          busy={busy}
          onReject={() => setDraftPlan(null)}
          onApprove={(editedBlocks) => { void handleApproveDraft(editedBlocks); }}
        />
      )}

      {recoveryPreview && (
        <div className="card" role="region" aria-label="Recovery plan preview">
          <h2>Proposed Recovery Plan</h2>
          <p>{recoveryPreview.explanation}</p>
          {recoveryPreview.plan.proposedBlocks.length > 0 && (
            <ul className="task-view-list">
              {recoveryPreview.plan.proposedBlocks.map((b) => (
                <li key={b.id}>
                  <span>
                    <strong>{b.localDate}</strong> {formatLocalTime(b.startAt, b.timezone)}–{formatLocalTime(b.endAt, b.timezone)} · {b.title}
                  </span>
                  <span className="muted">{b.plannedMinutes} min</span>
                </li>
              ))}
            </ul>
          )}
          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setRecoveryPreview(null)} disabled={busy}>
              Reject recovery plan
            </button>
            <button type="button" className="btn btn-primary" onClick={handleApproveRecovery} disabled={busy}>
              {busy ? 'Applying…' : 'Approve Recovery Plan'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="state" role="status">Loading your study plan…</div>
      ) : (
        <>
          {/* Schedule View */}
          <div className="card">
            <div className="review-section-header">
              <h2>Scheduled Study Blocks</h2>
              <div className="wizard-inline-actions">
                <button
                  type="button"
                  className={`btn ${viewMode === 'weekly' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setViewMode('weekly')}
                >
                  Weekly Agenda
                </button>
                <button
                  type="button"
                  className={`btn ${viewMode === 'daily' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setViewMode('daily')}
                >
                  Daily View
                </button>
                {viewMode === 'daily' && (
                  <input
                    type="date"
                    aria-label="Select date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                )}
              </div>
            </div>

            {blocks.filter((b) => b.status !== 'cancelled').length === 0 ? (
              <EmptyState
                title="No scheduled study blocks yet"
                message="Configure your availability in Settings, ensure your course lessons have duration estimates, and click Generate Draft Plan."
                action={<Link to="/settings" className="btn btn-secondary">Configure availability</Link>}
              />
            ) : viewMode === 'weekly' ? (
              blocksByDate.map(([date, dayList]) => (
                <div key={date} style={{ marginTop: '1rem' }}>
                  <h3>{date}</h3>
                  <ul className="task-view-list">
                    {dayList.map((blk) => (
                      <StudyBlockRow
                        key={blk.id}
                        blk={blk}
                        formatLocalTime={formatLocalTime}
                        isEditing={editingBlockId === blk.id}
                        isCompleting={completingBlockId === blk.id}
                        moveDate={moveDate}
                        moveTime={moveTime}
                        resizeMins={resizeMins}
                        actualInput={actualMinutesInput[blk.id] ?? String(blk.plannedMinutes)}
                        onMoveDate={setMoveDate}
                        onMoveTime={setMoveTime}
                        onResizeMins={setResizeMins}
                        onActualInput={(v) => setActualMinutesInput((p) => ({ ...p, [blk.id]: v }))}
                        onStartMove={() => openMoveResize(blk)}
                        onSaveMove={() => handleSaveMoveResize(blk)}
                        onCancelMove={() => setEditingBlockId(null)}
                        onStartComplete={() => setCompletingBlockId(blk.id)}
                        onConfirmComplete={() => handleCompleteBlock(blk)}
                        onCancelComplete={() => setCompletingBlockId(null)}
                        onToggleLock={() => handleToggleLock(blk)}
                        onMarkMissed={() => handleMarkMissed(blk)}
                        onCancel={() => handleCancelBlock(blk)}
                      />
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <>
                <DayTimeline
                  selectedDate={selectedDate}
                  onDateChange={setSelectedDate}
                  blocks={blocks}
                  timezone={prefs.timezone}
                  formatLocalTime={formatLocalTime}
                  onPrevDay={() => shiftSelectedDate(-1)}
                  onNextDay={() => shiftSelectedDate(1)}
                  onToday={() => setSelectedDate(todayLocal)}
                  onOpenBlock={(blk) => openMoveResize(blk)}
                />
                {editingBlockId && (() => {
                  const blk = dailyBlocks.find((b) => b.id === editingBlockId) ?? blocks.find((b) => b.id === editingBlockId);
                  if (!blk) return null;
                  return (
                    <div className="card" style={{ marginTop: '0.75rem' }} role="region" aria-label="Edit study block">
                      <h3>Edit block — {blk.title}</h3>
                      <StudyBlockRow
                        blk={blk}
                        formatLocalTime={formatLocalTime}
                        isEditing
                        isCompleting={completingBlockId === blk.id}
                        moveDate={moveDate}
                        moveTime={moveTime}
                        resizeMins={resizeMins}
                        actualInput={actualMinutesInput[blk.id] ?? String(blk.plannedMinutes)}
                        onMoveDate={setMoveDate}
                        onMoveTime={setMoveTime}
                        onResizeMins={setResizeMins}
                        onActualInput={(v) => setActualMinutesInput((p) => ({ ...p, [blk.id]: v }))}
                        onStartMove={() => openMoveResize(blk)}
                        onSaveMove={() => handleSaveMoveResize(blk)}
                        onCancelMove={() => setEditingBlockId(null)}
                        onStartComplete={() => setCompletingBlockId(blk.id)}
                        onConfirmComplete={() => handleCompleteBlock(blk)}
                        onCancelComplete={() => setCompletingBlockId(null)}
                        onToggleLock={() => handleToggleLock(blk)}
                        onMarkMissed={() => handleMarkMissed(blk)}
                        onCancel={() => handleCancelBlock(blk)}
                      />
                    </div>
                  );
                })()}
              </>
            )}
          </div>

          {/* Tasks Overview: Overdue, Missing Estimates, Upcoming */}
          <div className="dashboard-grid">
            <div className="card">
              <h2>Overdue Tasks ({overdueTasks.length})</h2>
              {overdueTasks.length === 0 ? (
                <p className="muted">No overdue tasks.</p>
              ) : (
                <ul className="task-view-list">
                  {overdueTasks.map((t) => (
                    <li key={t.id}>
                      <span>
                        <Link to={`/courses/${t.courseId}`}>{t.title}</Link>
                        <span className="muted"> · due {t.dueDate}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <h2>Needs Duration Estimate ({tasksMissingEstimate.length})</h2>
              {tasksMissingEstimate.length === 0 ? (
                <p className="muted">All active tasks have duration estimates.</p>
              ) : (
                <ul className="task-view-list">
                  {tasksMissingEstimate.slice(0, 8).map((t) => (
                    <li key={t.id}>
                      <span>
                        <Link to={`/courses/${t.courseId}`}>{t.title}</Link>
                        <span className="muted"> ({t.courseTitle})</span>
                      </span>
                      <span className="wizard-inline-actions">
                        <input
                          type="number"
                          min={5}
                          max={600}
                          placeholder="min"
                          style={{ width: '5rem' }}
                          value={estimateInputs[t.id] ?? ''}
                          onChange={(e) =>
                            setEstimateInputs((p) => ({ ...p, [t.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleSaveTaskEstimate(t)}
                        >
                          Set
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <h2>Upcoming Tasks ({upcomingTasks.length})</h2>
              {upcomingTasks.length === 0 ? (
                <p className="muted">No upcoming tasks.</p>
              ) : (
                <ul className="task-view-list">
                  {upcomingTasks.slice(0, 8).map((t) => (
                    <li key={t.id}>
                      <span>
                        <Link to={`/courses/${t.courseId}`}>{t.title}</Link>
                        <span className="muted">
                          {' '}· {t.estimatedMinutes ? `${t.estimatedMinutes} min` : 'no estimate'}
                          {t.dueDate ? ` · due ${t.dueDate}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <PlannerWizard
        open={wizardOpen}
        tasks={tasks}
        blocks={blocks}
        preferences={prefs}
        weeklyWindows={weeklyWindows}
        exceptions={exceptions}
        onClose={() => setWizardOpen(false)}
        onGenerate={handleGenerateDraft}
        onSaveWindow={async (win) => {
          if (!user) return;
          await saveWeeklyWindow(user.uid, win);
        }}
        onDeleteWindow={async (id) => {
          if (!user) return;
          await deleteAvailabilityRecord(user.uid, id);
        }}
        busy={busy}
      />

      <ExportDialog
        open={exportOpen}
        blocks={blocks}
        courses={[...new Map(blocks.map((b) => [b.courseId, { courseId: b.courseId, title: b.courseTitle ?? 'Course' }])).values()]}
        defaultDate={selectedDate}
        weekStart={weekStart}
        weekEnd={weekEnd}
        onClose={() => setExportOpen(false)}
      />

      <StreakDashboard timezone={prefs.timezone} />

      {missedBlocksHistory.length > 0 && (
            <div className="card card-muted">
              <h2>Missed Sessions History ({missedBlocksHistory.length})</h2>
              <ul className="task-view-list">
                {missedBlocksHistory.map((m) => (
                  <li key={m.id}>
                    <span>
                      <strong>{m.localDate}</strong> · {m.title}
                    </span>
                    <span className="wizard-inline-actions">
                      <span className="chip">
                        Missed ({m.actualMinutes ?? 0} / {m.plannedMinutes} min studied)
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleProposeRecovery([m.id])}
                        disabled={loading || busy}
                      >
                        Replan
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StudyBlockRow({
  blk,
  formatLocalTime,
  isEditing,
  isCompleting,
  moveDate,
  moveTime,
  resizeMins,
  actualInput,
  onMoveDate,
  onMoveTime,
  onResizeMins,
  onActualInput,
  onStartMove,
  onSaveMove,
  onCancelMove,
  onStartComplete,
  onConfirmComplete,
  onCancelComplete,
  onToggleLock,
  onMarkMissed,
  onCancel,
}: {
  blk: StudyBlock;
  formatLocalTime: (iso: string, tz: string) => string;
  isEditing: boolean;
  isCompleting: boolean;
  moveDate: string;
  moveTime: string;
  resizeMins: number;
  actualInput: string;
  onMoveDate: (v: string) => void;
  onMoveTime: (v: string) => void;
  onResizeMins: (v: number) => void;
  onActualInput: (v: string) => void;
  onStartMove: () => void;
  onSaveMove: () => void;
  onCancelMove: () => void;
  onStartComplete: () => void;
  onConfirmComplete: () => void;
  onCancelComplete: () => void;
  onToggleLock: () => void;
  onMarkMissed: () => void;
  onCancel: () => void;
}) {
  return (
    <li>
      <div>
        <div>
          <strong>
            {formatLocalTime(blk.startAt, blk.timezone)} – {formatLocalTime(blk.endAt, blk.timezone)}
          </strong>{' '}
          · <Link to={`/courses/${blk.courseId}`}>{blk.title}</Link>{' '}
          <span className="muted block-duration">{blk.plannedMinutes} min</span>
          {blk.isLocked && <span className="chip">Locked</span>}
        </div>
        {isEditing && (
          <div className="wizard-inline-actions" style={{ marginTop: '0.5rem', flexWrap: 'wrap' }}>
            <input type="date" value={moveDate} onChange={(e) => onMoveDate(e.target.value)} />
            <input type="time" value={moveTime} onChange={(e) => onMoveTime(e.target.value)} />
            <input
              type="number"
              min={15}
              max={180}
              value={resizeMins}
              onChange={(e) => onResizeMins(Number(e.target.value) || 50)}
              style={{ width: '5rem' }}
            />
            <button type="button" className="btn btn-primary" onClick={onSaveMove}>Save</button>
            <button type="button" className="btn btn-ghost" onClick={onCancelMove}>Cancel</button>
          </div>
        )}
        {isCompleting && (
          <div className="wizard-inline-actions" style={{ marginTop: '0.5rem' }}>
            <label>
              Actual min:{' '}
              <input
                type="number"
                min={0}
                max={300}
                value={actualInput}
                onChange={(e) => onActualInput(e.target.value)}
                style={{ width: '5rem' }}
              />
            </label>
            <button type="button" className="btn btn-primary" onClick={onConfirmComplete}>
              Confirm complete
            </button>
            <button type="button" className="btn btn-ghost" onClick={onCancelComplete}>Cancel</button>
          </div>
        )}
      </div>
      <div className="wizard-inline-actions" style={{ flexWrap: 'wrap' }}>
        <span className="chip">{blk.status}</span>
        {blk.status === 'planned' && (
          <>
            <PlannerActionIcon label="Complete" message="Mark this study session complete" onClick={onStartComplete}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
            </PlannerActionIcon>
            <PlannerActionIcon label="Missed" message="Record that you missed this study session" onClick={onMarkMissed}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            </PlannerActionIcon>
            <PlannerActionIcon label="Move or resize" message="Change this session’s date, time, or duration" onClick={onStartMove}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 4v16m0-16-3 3m3-3 3 3m-3 14-3-3m3 3 3-3M4 12l3-3m-3 3 3 3m14-3-3-3m3 3-3 3" /></svg>
            </PlannerActionIcon>
            <PlannerActionIcon label={blk.isLocked ? 'Unlock' : 'Lock'} message={blk.isLocked ? 'Unlock this study session for editing' : 'Keep this study session fixed when plans are regenerated'} onClick={onToggleLock}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
            </PlannerActionIcon>
            <PlannerActionIcon label="Cancel" message="Cancel this scheduled study session" onClick={onCancel}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </PlannerActionIcon>
          </>
        )}
      </div>
    </li>
  );
}

function PlannerActionIcon({
  label,
  message,
  onClick,
  children,
}: {
  label: string;
  message: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <span className="planner-action-tooltip">
      <button type="button" className="planner-action-icon" aria-label={label} onClick={onClick}>
        {children}
      </button>
      <span className="planner-action-tooltip-message" role="tooltip">{message}</span>
    </span>
  );
}
