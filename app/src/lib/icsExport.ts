/**
 * iCalendar (.ics) export — RFC 5545-compatible generation (directive §6).
 *
 * Pure string builder: no DOM, unit-testable. Each study block becomes one
 * VEVENT. Times: stored schedules carry absolute UTC timestamps, so DTSTART/
 * DTEND are emitted as UTC; the timezone resolution path exists for blocks
 * that only provide local date/time.
 *
 * Guarantees: escaped text values, CRLF endings, folded lines (≤75 octets),
 * stable UIDs (deterministic from block id), UTF-8 output.
 */

export interface IcsEventInput {
  /** Stable block id — seeds the UID. */
  id: string;
  courseTitle: string;
  taskTitle: string;
  startAtUtc: string; // ISO UTC
  endAtUtc: string; // ISO UTC
  status: string;
  plannedMinutes: number;
  actualMinutes?: number | null;
  courseUrl?: string | null;
  /** Deterministic UID namespace — per-install constant is fine. */
  uidNamespace?: string;
}

export interface IcsExportOptions {
  /** Fallback: compute UTC from local date+time in this IANA timezone. */
  timezone?: string;
}

// ---------------------------------------------------------------- text rules

/** Escape per RFC 5545 §3.3.11 (TEXT): backslash, semicolon, comma, newlines. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Fold content lines at 75 octets with CRLF + single space continuation. */
export function foldIcsLine(line: string): string {
  // Work on UTF-8 code points conservatively: split by characters while
  // tracking byte length (BMP chars count as their byte length here since
  // the file is UTF-8; surrogate pairs are counted via Buffer-free math).
  const bytes = Array.from(line).map((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code >= 0x10000 ? 4 : code >= 0x800 ? 3 : code >= 0x80 ? 2 : 1;
  });
  const chars = Array.from(line);
  const lines: string[] = [];
  let current = '';
  let currentBytes = 0;
  const limit = 73; // leave room for the leading space of continuation lines
  for (let i = 0; i < chars.length; i++) {
    const b = bytes[i];
    if (currentBytes + b > limit) {
      lines.push(current);
      current = '';
      currentBytes = 0;
    }
    current += chars[i];
    currentBytes += b;
  }
  lines.push(current);
  return lines.join('\r\n ');
}

// ---------------------------------------------------------------- timestamps

/** Format an ISO UTC instant as ICS UTC datetime: YYYYMMDDTHHMMSSZ. */
export function icsUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp: ${iso}`);
  return (
    d.getUTCFullYear().toString().padStart(4, '0') +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    String(d.getUTCDate()).padStart(2, '0') +
    'T' +
    String(d.getUTCHours()).padStart(2, '0') +
    String(d.getUTCMinutes()).padStart(2, '0') +
    String(d.getUTCSeconds()).padStart(2, '0') +
    'Z'
  );
}

/**
 * Resolve a local wall-clock date+time in an IANA timezone to UTC,
 * without ambiguous local parsing (directive: never shift MY-local times).
 * Uses offset iteration against Intl.
 */
export function localToUtcIso(date: string, time: string, timezone: string): string {
  // First approximation: treat as UTC, then correct by the zone offset at
  // that instant (two passes handle DST boundaries).
  const naive = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(naive)) throw new Error(`Invalid local datetime: ${date} ${time}`);
  const offsetAt = (ms: number): number => {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const parts = dtf.formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
    const asUtc = Date.UTC(
      get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'),
    );
    return asUtc - ms;
  };
  const firstPass = naive - offsetAt(naive);
  const secondPass = naive - offsetAt(firstPass);
  return new Date(secondPass).toISOString();
}

// ---------------------------------------------------------------- event + calendar

export function buildEvent(ev: IcsEventInput): string[] {
  const uidNamespace = ev.uidNamespace ?? 'learnflow';
  const uid = `${uidNamespace}-${ev.id}@learnflow.local`;
  const summary = `LearnFlow | ${ev.courseTitle} | ${ev.taskTitle}`;
  const descriptionParts = [
    `Course: ${ev.courseTitle}`,
    `Lesson: ${ev.taskTitle}`,
    `Planned: ${ev.plannedMinutes} minutes`,
  ];
  if (ev.actualMinutes !== null && ev.actualMinutes !== undefined) {
    descriptionParts.push(`Actual focus: ${ev.actualMinutes} minutes`);
  }
  if (ev.status && ev.status !== 'planned') {
    descriptionParts.push(`Status: ${ev.status}`);
  }
  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsUtc(new Date().toISOString())}`,
    `DTSTART:${icsUtc(ev.startAtUtc)}`,
    `DTEND:${icsUtc(ev.endAtUtc)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
  ];
  if (ev.courseUrl) {
    lines.push(`URL:${ev.courseUrl}`);
  }
  lines.push('END:VEVENT');
  return lines;
}

/** Filter criteria shared with the export dialog. */
export interface ExportFilter {
  /** Inclusive lower local date (YYYY-MM-DD), optional. */
  fromDate?: string;
  /** Inclusive upper local date (YYYY-MM-DD), optional. */
  toDate?: string;
  /** Keep only these course ids; empty/undefined = all. */
  courseIds?: string[];
}

export function filterBlocksForExport<T extends {
  localDate: string;
  status: string;
  courseId: string;
  startAtUtc?: string;
}>(blocks: T[], filter: ExportFilter): T[] {
  return blocks.filter((b) => {
    // Missed and cancelled excluded by default (directive §6.1).
    if (b.status === 'cancelled' || b.status === 'missed') return false;
    if (filter.courseIds && filter.courseIds.length > 0 && !filter.courseIds.includes(b.courseId)) {
      return false;
    }
    if (filter.fromDate && b.localDate < filter.fromDate) return false;
    if (filter.toDate && b.localDate > filter.toDate) return false;
    return true;
  });
}

export function buildIcsCalendar(
  events: IcsEventInput[],
  options: IcsExportOptions = {},
): string {
  void options;
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LearnFlow AI//Study Timetable Export 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.flatMap(buildEvent),
    'END:VCALENDAR',
  ];
  // Every physical line CRLF-terminated; fold long logical lines first.
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function icsFilename(date: string): string {
  return `LearnFlow-Timetable-${date}.ics`;
}

/** The MIME type for .ics downloads. */
export const ICS_MIME_TYPE = 'text/calendar;charset=utf-8';
