/**
 * DayTimeline — calendar-style Daily View (directive §5, Apple-Calendar
 * inspired interaction model, no Apple assets).
 *
 * - Absolute-positioned blocks on a time grid; heights proportional to
 *   duration (30 min = half of 60 min, 90 min = 1.5×).
 * - Overlapping blocks flow into side-by-side columns, never hidden.
 * - Current-time indicator on today; auto-scroll near the current time.
 * - Date navigation: previous/next/Today + date input.
 * - Block actions reuse the existing planner handlers (complete, missed,
 *   lock, move/resize, cancel) — no duplicate repository.
 */

import { useEffect, useMemo, useRef } from 'react';
import type { StudyBlock } from '../../domain/studyPlanner';

export interface DayTimelineProps {
  selectedDate: string; // 'YYYY-MM-DD'
  onDateChange: (date: string) => void;
  blocks: StudyBlock[]; // all blocks; component filters to selectedDate
  timezone: string;
  /** Format a start/end ISO timestamp in the learner's timezone. */
  formatLocalTime: (iso: string, tz: string) => string;
  onOpenBlock: (blk: StudyBlock) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onToday: () => void;
}

const HOUR_HEIGHT = 64; // px per hour
const START_HOUR = 6;
const END_HOUR = 23;

interface PositionedBlock {
  blk: StudyBlock;
  topPct: number;
  heightPct: number;
  column: number;
  columns: number;
}

/** Layout blocks into overlap columns (directive: never hide one behind another). */
export function layoutDayBlocks(
  blocks: { blk: StudyBlock; startMin: number; endMin: number }[],
): PositionedBlock[] {
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const result: PositionedBlock[] = [];
  let cluster: typeof sorted = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length === 0) return;
    // Assign columns greedily within the cluster.
    const columnEnds: number[] = [];
    const assigned: { item: (typeof sorted)[number]; column: number }[] = [];
    for (const item of cluster) {
      let col = columnEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = columnEnds.length;
        columnEnds.push(item.endMin);
      } else {
        columnEnds[col] = item.endMin;
      }
      assigned.push({ item, column: col });
    }
    const columns = columnEnds.length;
    for (const a of assigned) {
      const { blk, startMin, endMin } = a.item;
      result.push({
        blk,
        topPct: ((startMin - START_HOUR * 60) / ((END_HOUR - START_HOUR) * 60)) * 100,
        heightPct: ((endMin - startMin) / ((END_HOUR - START_HOUR) * 60)) * 100,
        column: a.column,
        columns,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flush();
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flush();
  return result;
}

/** Minutes since START_HOUR for an ISO timestamp in a given IANA timezone. */
export function minutesInTz(iso: string, timezone: string): number | null {
  try {
    const dtf = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(new Date(iso));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  } catch {
    return null;
  }
}

export function DayTimeline({
  selectedDate,
  onDateChange,
  blocks,
  timezone,
  formatLocalTime,
  onOpenBlock,
  onPrevDay,
  onNextDay,
  onToday,
}: DayTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isToday = selectedDate === new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());

  const dayBlocks = useMemo(
    () => blocks.filter((b) => b.localDate === selectedDate && b.status !== 'cancelled'),
    [blocks, selectedDate],
  );

  const positioned = useMemo(() => {
    const items = dayBlocks
      .map((blk) => {
        const startMin = minutesInTz(blk.startAt, timezone);
        let endMin = minutesInTz(blk.endAt, timezone);
        if (startMin === null || endMin === null) return null;
        if (endMin <= startMin) endMin = startMin + blk.plannedMinutes || startMin + 30;
        return { blk, startMin, endMin };
      })
      .filter((x): x is { blk: StudyBlock; startMin: number; endMin: number } => x !== null);
    return layoutDayBlocks(items);
  }, [dayBlocks, timezone]);

  // Open near the current time on today; near the first block otherwise.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let targetMin = START_HOUR * 60;
    if (isToday) {
      const now = minutesInTz(new Date().toISOString(), timezone);
      if (now !== null) targetMin = now - 60;
    } else if (positioned.length > 0) {
      targetMin = Math.min(...positioned.map((p) => p.topPct / 100 * (END_HOUR - START_HOUR) * 60 + START_HOUR * 60)) - 30;
    }
    el.scrollTop = Math.max(0, ((targetMin - START_HOUR * 60) / ((END_HOUR - START_HOUR) * 60)) * el.scrollHeight);
  }, [isToday, positioned, timezone]);

  const nowMin = isToday ? minutesInTz(new Date().toISOString(), timezone) : null;
  const nowPct =
    nowMin !== null
      ? ((nowMin - START_HOUR * 60) / ((END_HOUR - START_HOUR) * 60)) * 100
      : null;

  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

  const courseHue = (courseId: string): number => {
    let hash = 0;
    for (let i = 0; i < courseId.length; i++) hash = (hash * 31 + courseId.charCodeAt(i)) % 360;
    return hash;
  };

  return (
    <div className="day-timeline" aria-label={`Calendar for ${selectedDate}`}>
      <div className="day-timeline-header">
        <button type="button" className="btn btn-ghost" onClick={onPrevDay} aria-label="Previous day">←</button>
        <button type="button" className="btn btn-ghost" onClick={onToday}>Today</button>
        <button type="button" className="btn btn-ghost" onClick={onNextDay} aria-label="Next day">→</button>
        <strong className="day-timeline-date">{selectedDate}{isToday ? ' · Today' : ''}</strong>
        <input
          type="date"
          aria-label="Select date"
          value={selectedDate}
          onChange={(e) => onDateChange(e.target.value)}
        />
      </div>

      {dayBlocks.length === 0 ? (
        <p className="muted" style={{ padding: '1rem' }}>
          No study blocks scheduled for {selectedDate}.
        </p>
      ) : (
        <div className="day-timeline-scroll" ref={scrollRef}>
          <div className="day-timeline-grid" style={{ height: (END_HOUR - START_HOUR) * HOUR_HEIGHT }}>
            <div className="day-timeline-hours" aria-hidden="true">
              {hours.map((h) => (
                <div key={h} className="day-timeline-hour" style={{ top: ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100 + '%' }}>
                  <span>{String(h).padStart(2, '0')}:00</span>
                </div>
              ))}
            </div>
            <div className="day-timeline-canvas">
              {hours.slice(0, -1).map((h) => (
                <div
                  key={`line-${h}`}
                  className="day-timeline-line"
                  style={{ top: ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100 + '%' }}
                />
              ))}
              {nowPct !== null && nowPct >= 0 && nowPct <= 100 && (
                <div className="day-timeline-now" style={{ top: nowPct + '%' }} aria-label="Current time indicator">
                  <span className="day-timeline-now-dot" />
                </div>
              )}
              {positioned.map(({ blk, topPct, heightPct, column, columns }) => (
                <button
                  key={blk.id}
                  type="button"
                  className={`day-block day-block-${blk.status}${blk.isLocked ? ' day-block-locked' : ''}`}
                  style={{
                    top: `${topPct}%`,
                    height: `${heightPct}%`,
                    left: `calc(${(column / columns) * 100}% + ${column * 2}px)`,
                    width: `calc(${100 / columns}% - 4px)`,
                    ['--course-hue' as string]: String(courseHue(blk.courseId)),
                  }}
                  onClick={() => onOpenBlock(blk)}
                  aria-label={`${blk.courseTitle ?? ''} ${blk.title} ${formatLocalTime(blk.startAt, timezone)} to ${formatLocalTime(blk.endAt, timezone)}, ${blk.status}${blk.isLocked ? ', locked' : ''}`}
                >
                  <span className="day-block-course">{blk.courseTitle ?? 'Course'}</span>
                  <span className="day-block-title">{blk.title}</span>
                  <span className="day-block-time">
                    {formatLocalTime(blk.startAt, timezone)}–{formatLocalTime(blk.endAt, timezone)} · {blk.plannedMinutes} min
                  </span>
                  <span className="day-block-status">{blk.status}{blk.isLocked ? ' · locked' : ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
