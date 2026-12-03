/**
 * ExportDialog — timetable export options + .ics download (directive §6).
 * Generates client-side via icsExport; no OAuth sync — a one-off import file.
 */

import { useMemo, useState } from 'react';

import {
  buildIcsCalendar,
  filterBlocksForExport,
  icsFilename,
  ICS_MIME_TYPE,
  type IcsEventInput,
  type ExportFilter,
} from '../../lib/icsExport';
import type { StudyBlock } from '../../domain/studyPlanner';

export interface ExportDialogProps {
  open: boolean;
  blocks: StudyBlock[];
  courses: { courseId: string; title: string }[];
  defaultDate: string; // 'YYYY-MM-DD' (selected day)
  weekStart: string;
  weekEnd: string;
  onClose: () => void;
}

type RangeChoice = 'upcoming' | 'day' | 'week' | 'custom';

export function ExportDialog({
  open,
  blocks,
  courses,
  defaultDate,
  weekStart,
  weekEnd,
  onClose,
}: ExportDialogProps) {
  const [range, setRange] = useState<RangeChoice>('upcoming');
  const [fromDate, setFromDate] = useState(defaultDate);
  const [toDate, setToDate] = useState(defaultDate);
  const [courseFilter, setCourseFilter] = useState<'all' | 'selected'>('all');
  const [selectedCourses, setSelectedCourses] = useState<Set<string>>(new Set());
  const [includeCompleted, setIncludeCompleted] = useState(true);

  const todayIso = new Intl.DateTimeFormat('en-CA').format(new Date());

  const filter: ExportFilter = useMemo(() => {
    const f: ExportFilter = {};
    if (range === 'upcoming') f.fromDate = todayIso;
    if (range === 'day') f.fromDate = f.toDate = defaultDate;
    if (range === 'week') {
      f.fromDate = weekStart;
      f.toDate = weekEnd;
    }
    if (range === 'custom') {
      f.fromDate = fromDate;
      f.toDate = toDate;
    }
    if (!includeCompleted) {
      // completed blocks pass through filterBlocksForExport; exclude them here
    }
    return f;
  }, [range, fromDate, toDate, defaultDate, weekStart, weekEnd, todayIso, includeCompleted]);

  const eligible = useMemo(
    () =>
      blocks.filter((b) => includeCompleted || b.status !== 'completed'),
    [blocks, includeCompleted],
  );

  const selected = useMemo(
    () => filterBlocksForExport(eligible, filter),
    [eligible, filter],
  );

  const finalBlocks = useMemo(
    () =>
      courseFilter === 'selected' && selectedCourses.size > 0
        ? selected.filter((b) => selectedCourses.has(b.courseId))
        : selected,
    [selected, courseFilter, selectedCourses],
  );

  const events: IcsEventInput[] = useMemo(
    () =>
      finalBlocks.map((b) => ({
        id: b.id,
        courseTitle: b.courseTitle ?? 'LearnFlow course',
        taskTitle: b.title,
        startAtUtc: b.startAt,
        endAtUtc: b.endAt,
        status: b.status,
        plannedMinutes: b.plannedMinutes,
        actualMinutes: b.actualMinutes ?? null,
      })),
    [finalBlocks],
  );

  const handleDownload = () => {
    const ics = buildIcsCalendar(events);
    const blob = new Blob([ics], { type: ICS_MIME_TYPE });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = icsFilename(todayIso);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  return (
    <div className="planner-wizard-overlay" role="dialog" aria-modal="true" aria-label="Export timetable">
      <div className="planner-wizard glass-surface">
        <header className="planner-wizard-header">
          <h2>Export timetable (.ics)</h2>
          <p className="muted">
            Downloads an iCalendar file for one-off import into Apple Calendar,
            Outlook or Google Calendar — this is an import, not continuous
            two-way synchronisation.
          </p>
        </header>
        <div className="planner-wizard-body">
          <fieldset className="pw-range">
            <legend>Range</legend>
            <label><input type="radio" name="range" checked={range === 'upcoming'} onChange={() => setRange('upcoming')} /> Upcoming approved blocks</label>
            <label><input type="radio" name="range" checked={range === 'day'} onChange={() => setRange('day')} /> Selected day ({defaultDate})</label>
            <label><input type="radio" name="range" checked={range === 'week'} onChange={() => setRange('week')} /> Selected week ({weekStart} – {weekEnd})</label>
            <label><input type="radio" name="range" checked={range === 'custom'} onChange={() => setRange('custom')} /> Custom range</label>
            {range === 'custom' && (
              <div className="pw-window-editor">
                <label>From <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
                <label>To <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend>Courses</legend>
            <label><input type="radio" name="courses" checked={courseFilter === 'all'} onChange={() => setCourseFilter('all')} /> All courses</label>
            <label>
              <input type="radio" name="courses" checked={courseFilter === 'selected'} onChange={() => setCourseFilter('selected')} /> Selected courses
            </label>
            {courseFilter === 'selected' && (
              <ul className="task-view-list">
                {courses.map((c) => (
                  <li key={c.courseId}>
                    <label className="pw-course-select">
                      <input
                        type="checkbox"
                        checked={selectedCourses.has(c.courseId)}
                        onChange={() =>
                          setSelectedCourses((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.courseId)) next.delete(c.courseId);
                            else next.add(c.courseId);
                            return next;
                          })
                        }
                      />
                      {c.title}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <label className="pw-course-select">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(e) => setIncludeCompleted(e.target.checked)}
            />
            Include completed blocks
          </label>
          <p className="muted">Missed and cancelled blocks are always excluded.</p>
          <p className="muted">
            {events.length} event(s) will be exported.
          </p>
        </div>
        <footer className="planner-wizard-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={events.length === 0}
            onClick={handleDownload}
          >
            Download .ics ({events.length})
          </button>
        </footer>
      </div>
    </div>
  );
}
