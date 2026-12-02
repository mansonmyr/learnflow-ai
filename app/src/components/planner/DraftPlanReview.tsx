/**
 * DraftPlanReview — 4-panel interactive review (Phase 5A §4).
 * Panel 1 Overview · Panel 2 Calendar editor (drag/resize/allocate with
 * validation + undo) · Panel 3 Unscheduled & conflicts · Panel 4 Final
 * review with 'Final Approve & Save'.
 *
 * Manual changes affect DRAFT data only; every adjustment is validated by
 * draftPlanEditor.validateAdjustment before acceptance, with undo history.
 * Left-side step navigation on desktop; single-panel on mobile.
 */

import { useMemo, useState } from 'react';

import type {
  PlannerOutput,
  StudyBlock,
  StudyPreferences,
  WeeklyAvailabilityWindow,
  AvailabilityException,
} from '../../domain/studyPlanner';
import {
  applyAdjustment,
  findDraftConflicts,
  isBlockEditable,
  snapToStep,
  validateAdjustment,
  type DraftAdjustment,
} from '../../domain/draftPlanEditor';

export interface DraftPlanReviewProps {
  output: PlannerOutput;
  preferences: StudyPreferences;
  weeklyWindows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityException[];
  onApprove: (editedBlocks: StudyBlock[]) => void;
  onReject: () => void;
  busy?: boolean;
}

const PANELS = [
  { key: 'overview', title: 'Plan Overview' },
  { key: 'calendar', title: 'Calendar Editor' },
  { key: 'conflicts', title: 'Unscheduled & Conflicts' },
  { key: 'approve', title: 'Final Review' },
] as const;

type PanelKey = (typeof PANELS)[number]['key'];

function fmtTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

export function DraftPlanReview({
  output,
  preferences,
  weeklyWindows,
  exceptions,
  onApprove,
  onReject,
  busy,
}: DraftPlanReviewProps) {
  const [panel, setPanel] = useState<PanelKey>('overview');
  const [draftBlocks, setDraftBlocks] = useState<StudyBlock[]>(output.blocks);
  const [undoStack, setUndoStack] = useState<StudyBlock[][]>([]);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [resizeMinutes, setResizeMinutes] = useState<Record<string, number>>({});

  const tz = preferences.timezone;
  const protectedBlocks = useMemo(
    () => output.blocks.filter((b) => b.status === 'completed' || b.status === 'missed' || b.isLocked),
    [output.blocks],
  );
  const conflicts = useMemo(() => findDraftConflicts(draftBlocks), [draftBlocks]);

  const dates = useMemo(() => {
    const set = [...new Set(draftBlocks.map((b) => b.localDate))].sort();
    return set;
  }, [draftBlocks]);

  const applyValidated = (adj: DraftAdjustment) => {
    const result = validateAdjustment(adj, {
      draftBlocks,
      protectedBlocks,
      weeklyWindows,
      exceptions,
      preferences,
    });
    if (!result.ok) {
      setConflictMessage(result.message ?? 'Adjustment not allowed.');
      return;
    }
    setUndoStack((prev) => [...prev, draftBlocks]);
    setDraftBlocks((prev) => applyAdjustment(prev, adj));
    setConflictMessage(null);
  };

  const undo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      setDraftBlocks(prev[prev.length - 1]);
      return prev.slice(0, -1);
    });
    setConflictMessage(null);
  };

  const totalMinutes = draftBlocks
    .filter((b) => b.status === 'planned')
    .reduce((sum, b) => sum + b.plannedMinutes, 0);

  return (
    <div className="draft-review">
      <aside className="draft-review-nav" aria-label="Review panels">
        <ol>
          {PANELS.map((p, idx) => (
            <li key={p.key}>
              <button
                type="button"
                className={`draft-review-nav-btn${panel === p.key ? ' draft-review-nav-current' : ''}`}
                onClick={() => setPanel(p.key)}
              >
                {idx + 1}. {p.title}
              </button>
            </li>
          ))}
        </ol>
        <div className="draft-review-progress" aria-hidden="true">
          {PANELS.map((p) => (
            <span key={p.key} className={`pw-dot${panel === p.key ? ' pw-current' : ''}`} />
          ))}
        </div>
      </aside>

      <div className="draft-review-workspace">
        {panel === 'overview' && (
          <section aria-label="Plan overview" className="draft-overview">
            <div className="dashboard-grid">
              <div className="card"><h3>Courses</h3><p>{new Set(draftBlocks.map((b) => b.courseId)).size} course(s)</p></div>
              <div className="card"><h3>Sessions</h3><p>{draftBlocks.filter((b) => b.status === 'planned').length} proposed</p></div>
              <div className="card"><h3>Planned time</h3><p>{Math.round(totalMinutes / 60)} h {totalMinutes % 60} min</p></div>
              <div className="card"><h3>Unscheduled</h3><p>{output.unscheduled.length} task(s)</p></div>
              <div className="card"><h3>Horizon</h3><p>{preferences.planningHorizonDays} days</p></div>
              <div className="card"><h3>Daily cap</h3><p>{preferences.maxDailyMinutes} min</p></div>
            </div>
            <p className="muted">
              Remaining workload: {output.summary.totalPlannedMinutes} min scheduled by the engine.
            </p>
          </section>
        )}

        {panel === 'calendar' && (
          <section aria-label="Calendar editor">
            {conflictMessage && (
              <div className="state state-notice" role="alert">
                <p>{conflictMessage}</p>
              </div>
            )}
            <div className="wizard-inline-actions" style={{ marginBottom: '0.5rem' }}>
              <button type="button" className="btn btn-ghost" disabled={undoStack.length === 0} onClick={undo}>
                Undo last adjustment
              </button>
              <span className="muted">Drag a block to a new time, or use its keyboard editor below.</span>
            </div>
            {dates.map((date) => {
              const dayBlocks = draftBlocks
                .filter((b) => b.localDate === date)
                .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
              return (
                <div key={date} className="draft-day">
                  <h3>{date}</h3>
                  <ul className="task-view-list">
                    {dayBlocks.map((blk) => {
                      const editable = isBlockEditable(blk);
                      const mins = resizeMinutes[blk.id] ?? blk.plannedMinutes;
                      return (
                        <li
                          key={blk.id}
                          draggable={editable}
                          onDragStart={() => setDragBlockId(blk.id)}
                          onDragOver={(e) => {
                            if (dragBlockId && dragBlockId !== blk.id) e.preventDefault();
                          }}
                          onDrop={() => {
                            if (!dragBlockId || dragBlockId === blk.id) return;
                            const source = draftBlocks.find((b) => b.id === dragBlockId);
                            const dur = resizeMinutes[dragBlockId] ?? source?.plannedMinutes ?? blk.plannedMinutes;
                            if (!source) return;
                            // Swap start times (snapped), keep each block's duration
                            const newSourceStart = snapToStep(Date.parse(blk.startAt));
                            applyValidated({
                              blockId: dragBlockId,
                              newStartUtc: newSourceStart,
                              newPlannedMinutes: dur,
                            });
                            setDragBlockId(null);
                          }}
                          className={dragBlockId === blk.id ? 'draft-dragging' : ''}
                        >
                          <span>
                            <strong>{blk.courseTitle ?? ''}</strong> · {blk.title}
                            <span className="muted">
                              {' '}
                              {fmtTime(blk.startAt, tz)}–{fmtTime(blk.endAt, tz)} · {blk.plannedMinutes} min
                            </span>
                          </span>
                          {editable && (
                            <span className="wizard-inline-actions">
                              <input
                                type="number"
                                min={preferences.minBlockMinutes}
                                max={preferences.maxBlockMinutes}
                                step={5}
                                aria-label={`Duration for ${blk.title}`}
                                value={mins}
                                onChange={(e) =>
                                  setResizeMinutes((p) => ({ ...p, [blk.id]: Number(e.target.value) }))
                                }
                              />
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() =>
                                  applyValidated({
                                    blockId: blk.id,
                                    newStartUtc: snapToStep(Date.parse(blk.startAt)),
                                    newPlannedMinutes: Math.max(preferences.minBlockMinutes, mins),
                                  })
                                }
                              >
                                Apply duration
                              </button>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            <details className="draft-agenda" aria-label="Chronological agenda">
              <summary className="link">Chronological agenda (accessibility alternative)</summary>
              <ol>
                {[...draftBlocks]
                  .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
                  .map((b) => (
                    <li key={`agenda-${b.id}`}>
                      {b.localDate} {fmtTime(b.startAt, tz)}–{fmtTime(b.endAt, tz)} — {b.courseTitle ?? ''} · {b.title}
                    </li>
                  ))}
              </ol>
            </details>
          </section>
        )}

        {panel === 'conflicts' && (
          <section aria-label="Unscheduled work and conflicts">
            <h3>Unscheduled tasks ({output.unscheduled.length})</h3>
            {output.unscheduled.length === 0 ? (
              <p className="muted">Everything with an estimate was scheduled.</p>
            ) : (
              <ul className="task-view-list">
                {output.unscheduled.map((u, idx) => (
                  <li key={`${u.taskId ?? idx}`}>
                    <span>
                      {u.title ?? 'Task'}
                      <span className="muted"> — {u.reason ?? 'no estimate'}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <h3>Schedule conflicts</h3>
            {conflicts.length === 0 ? (
              <p className="muted">No overlaps in the current draft.</p>
            ) : (
              <ul className="task-view-list">
                {conflicts.map((c, i) => (
                  <li key={i}><span>{c}</span></li>
                ))}
              </ul>
            )}
            <h3>Protected blocks</h3>
            <p className="muted">
              {protectedBlocks.length} completed/missed/locked block(s) are preserved and cannot be moved.
            </p>
          </section>
        )}

        {panel === 'approve' && (
          <section aria-label="Final review">
            <h3>Final timetable ({draftBlocks.filter((b) => b.status === 'planned').length} sessions, {Math.round(totalMinutes / 60)} h {totalMinutes % 60} min)</h3>
            <ol className="task-view-list">
              {[...draftBlocks]
                .filter((b) => b.status === 'planned')
                .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
                .map((b) => (
                  <li key={`final-${b.id}`}>
                    <span>
                      <strong>{b.localDate}</strong> {fmtTime(b.startAt, tz)}–{fmtTime(b.endAt, tz)} · {b.courseTitle ?? ''} · {b.title}
                    </span>
                    <span className="muted">{b.plannedMinutes} min</span>
                  </li>
                ))}
            </ol>
            {conflicts.length > 0 && (
              <div className="state state-notice" role="alert">
                <p>Resolve {conflicts.length} conflict(s) in the Calendar Editor before approving.</p>
              </div>
            )}
            <p className="muted">
              Approving writes these blocks as your schedule. Completed, missed and locked blocks are preserved.
            </p>
          </section>
        )}
      </div>

      <footer className="planner-wizard-footer">
        <button type="button" className="btn btn-ghost" onClick={onReject}>
          Reject draft
        </button>
        <div className="wizard-inline-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={panel === PANELS[0].key}
            onClick={() => setPanel(PANELS[Math.max(0, PANELS.findIndex((p) => p.key === panel) - 1)].key)}
          >
            ← Back
          </button>
          {panel !== 'approve' ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setPanel(PANELS[Math.min(PANELS.length - 1, PANELS.findIndex((p) => p.key === panel) + 1)].key)}
            >
              Continue →
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || conflicts.length > 0}
              onClick={() => onApprove(draftBlocks)}
            >
              {busy ? 'Saving…' : 'Final Approve & Save'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
