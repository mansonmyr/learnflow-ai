/** Single-screen preview for a generated timetable, before it is saved. */

import type { PlannerOutput, StudyPreferences } from '../../domain/studyPlanner';

export interface DraftPlanReviewProps {
  output: PlannerOutput;
  preferences: StudyPreferences;
  onApprove: () => void;
  onReject: () => void;
  busy?: boolean;
}

function fmtTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function DraftPlanReview({
  output,
  preferences,
  onApprove,
  onReject,
  busy,
}: DraftPlanReviewProps) {
  const sessions = [...output.proposedBlocks].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const courseCount = new Set(sessions.map((session) => session.courseId)).size;
  const hours = Math.floor(output.summary.totalPlannedMinutes / 60);
  const minutes = output.summary.totalPlannedMinutes % 60;

  return (
    <section className="draft-review card" aria-label="Generated timetable preview">
      <header className="draft-preview-header">
        <h2>Draft timetable preview</h2>
        <p className="muted">Review the proposed sessions before adding them to your Study Plan.</p>
      </header>

      <ul className="draft-preview-summary" aria-label="Draft summary">
        <li><strong>{sessions.length}</strong> proposed sessions</li>
        <li><strong>{courseCount}</strong> courses</li>
        <li><strong>{hours} h {minutes} min</strong> planned</li>
      </ul>

      {output.unscheduled.length > 0 && (
        <p className="state state-notice" role="status">
          {output.unscheduled.length} task(s) could not fit in this draft. They will remain outside the timetable.
        </p>
      )}

      {sessions.length > 0 ? (
        <div className="draft-preview-sessions" aria-label="Proposed study sessions">
          <ol className="task-view-list">
            {sessions.map((session) => (
              <li key={session.id}>
                <span>
                  <strong>{session.localDate}</strong>{' '}
                  {fmtTime(session.startAt, preferences.timezone)}–{fmtTime(session.endAt, preferences.timezone)}
                  {' · '}{session.courseTitle ?? ''} · {session.title}
                </span>
                <span className="muted">{session.plannedMinutes} min</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="muted">No sessions could be scheduled. Adjust availability or task estimates, then generate another draft.</p>
      )}

      <p className="muted draft-preview-note">
        Approval replaces existing planner-generated planned sessions. Manual, completed, missed, cancelled, and locked sessions are preserved.
      </p>

      <footer className="planner-wizard-footer">
        <button type="button" className="btn btn-ghost" onClick={onReject} disabled={busy}>
          Reject draft
        </button>
        <button type="button" className="btn btn-primary" onClick={onApprove} disabled={busy || sessions.length === 0}>
          {busy ? 'Saving…' : 'Approve timetable'}
        </button>
      </footer>
    </section>
  );
}
