/**
 * iCalendar export tests (Stage C): RFC 5545 structure, escaping, folding,
 * stable UIDs, UTC conversion, filter behaviour, MIME type.
 */
import { describe, expect, it } from 'vitest';

import {
  buildIcsCalendar,
  buildEvent,
  escapeIcsText,
  filterBlocksForExport,
  foldIcsLine,
  icsFilename,
  icsUtc,
  ICS_MIME_TYPE,
  localToUtcIso,
  type IcsEventInput,
} from '../src/lib/icsExport';

const ev = (overrides: Partial<IcsEventInput> = {}): IcsEventInput => ({
  id: 'blk-1',
  courseTitle: 'Intro to Python',
  taskTitle: 'Lesson 1: Hello world',
  startAtUtc: '2026-12-03T11:00:00.000Z',
  endAtUtc: '2026-12-03T12:00:00.000Z',
  status: 'planned',
  plannedMinutes: 60,
  ...overrides,
});

describe('escapeIcsText', () => {
  it('escapes backslashes, semicolons, commas and newlines', () => {
    expect(escapeIcsText('a\\b;c,d')).toBe('a\\\\b\\;c\\,d');
    expect(escapeIcsText('line1\nline2')).toBe('line1\\nline2');
    expect(escapeIcsText('line1\r\nline2')).toBe('line1\\nline2');
  });
});

describe('foldIcsLine', () => {
  it('keeps short lines intact', () => {
    expect(foldIcsLine('UID:abc')).toBe('UID:abc');
  });
  it('folds long lines with CRLF + space', () => {
    const long = 'DESCRIPTION:' + 'x'.repeat(200);
    const folded = foldIcsLine(long);
    const physical = folded.split('\r\n');
    expect(physical.length).toBeGreaterThan(1);
    for (const p of physical.slice(1)) {
      expect(p.startsWith(' ')).toBe(true);
    }
    // Unfolding reconstructs the original
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });
  it('folds multi-byte UTF-8 without splitting characters', () => {
    const long = 'SUMMARY:é'.repeat(30);
    const folded = foldIcsLine(long);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });
});

describe('icsUtc', () => {
  it('formats UTC datetimes as YYYYMMDDTHHMMSSZ', () => {
    expect(icsUtc('2026-12-03T11:00:00.000Z')).toBe('20261203T110000Z');
    expect(icsUtc('2026-01-05T07:09:05.000Z')).toBe('20260105T070905Z');
  });
  it('throws on invalid input', () => {
    expect(() => icsUtc('nope')).toThrow();
  });
});

describe('localToUtcIso', () => {
  it('resolves Malaysia wall-clock times without shifting', () => {
    // 19:00 KL == 11:00Z
    expect(localToUtcIso('2026-12-03', '19:00', 'Asia/Kuala_Lumpur')).toBe('2026-12-03T11:00:00.000Z');
  });
  it('handles non-hour offsets', () => {
    // 19:00 in India (UTC+5:30) == 13:30Z
    expect(localToUtcIso('2026-12-03', '19:00', 'Asia/Kolkata')).toBe('2026-12-03T13:30:00.000Z');
  });
});

describe('buildEvent / buildIcsCalendar', () => {
  it('emits the required RFC 5545 structure', () => {
    const cal = buildIcsCalendar([ev()]);
    expect(cal).toContain('BEGIN:VCALENDAR\r\n');
    expect(cal).toContain('VERSION:2.0\r\n');
    expect(cal).toContain('PRODID:');
    expect(cal).toContain('CALSCALE:GREGORIAN\r\n');
    expect(cal).toContain('BEGIN:VEVENT\r\n');
    expect(cal).toMatch(/UID:learnflow-blk-1@learnflow\.local/);
    expect(cal).toContain('DTSTAMP:');
    expect(cal).toContain('DTSTART:20261203T110000Z\r\n');
    expect(cal).toContain('DTEND:20261203T120000Z\r\n');
    expect(cal).toContain('SUMMARY:LearnFlow | Intro to Python | Lesson 1: Hello world');
    expect(cal).toContain('DESCRIPTION:Course: Intro to Python\\nLesson: Lesson 1: Hello world');
    expect(cal).toContain('END:VEVENT\r\n');
    expect(cal).toContain('END:VCALENDAR\r\n');
    // All physical lines end with CRLF
    for (const line of cal.split('\r\n')) {
      expect(line.endsWith('\n')).toBe(false);
    }
  });

  it('generates stable UIDs across repeated exports', () => {
    const a = buildIcsCalendar([ev()]);
    const b = buildIcsCalendar([ev()]);
    const uidOf = (c: string) => c.match(/UID:([^\r\n]+)/)![1];
    expect(uidOf(a)).toBe(uidOf(b));
    // Different block ids → different UIDs
    expect(uidOf(buildIcsCalendar([ev({ id: 'blk-2' })]))).not.toBe(uidOf(a));
  });

  it('summarises as LearnFlow | Course | Lesson and includes actual minutes when present', () => {
    const lines = buildEvent(ev({ actualMinutes: 42, status: 'completed' }));
    const desc = lines.find((l) => l.startsWith('DESCRIPTION:'))!;
    expect(desc).toContain('Actual focus: 42 minutes');
    expect(desc).toContain('Status: completed');
  });

  it('includes URL when provided', () => {
    const lines = buildEvent(ev({ courseUrl: 'https://example.org/course' }));
    expect(lines).toContain('URL:https://example.org/course');
  });

  it('emits one VEVENT per block; multiple events per day supported', () => {
    const cal = buildIcsCalendar([
      ev({ id: 'a', startAtUtc: '2026-12-03T11:00:00.000Z', endAtUtc: '2026-12-03T11:30:00.000Z' }),
      ev({ id: 'b', startAtUtc: '2026-12-03T11:45:00.000Z', endAtUtc: '2026-12-03T12:30:00.000Z' }),
      ev({ id: 'c', startAtUtc: '2026-12-04T11:00:00.000Z', endAtUtc: '2026-12-04T12:00:00.000Z' }),
    ]);
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    // Non-hour start time preserved exactly
    expect(cal).toContain('DTSTART:20261203T114500Z');
  });
});

describe('filterBlocksForExport', () => {
  const blocks = [
    { localDate: '2026-12-02', status: 'completed', courseId: 'c1', startAtUtc: '2026-12-02T11:00:00.000Z' },
    { localDate: '2026-12-03', status: 'planned', courseId: 'c1', startAtUtc: '2026-12-03T11:00:00.000Z' },
    { localDate: '2026-12-04', status: 'missed', courseId: 'c2', startAtUtc: '2026-12-04T11:00:00.000Z' },
    { localDate: '2026-12-05', status: 'cancelled', courseId: 'c2', startAtUtc: '2026-12-05T11:00:00.000Z' },
    { localDate: '2026-12-06', status: 'planned', courseId: 'c2', startAtUtc: '2026-12-06T11:00:00.000Z' },
  ];

  it('excludes missed and cancelled by default', () => {
    expect(filterBlocksForExport(blocks, {})).toHaveLength(3);
  });
  it('supports date ranges (inclusive)', () => {
    expect(filterBlocksForExport(blocks, { fromDate: '2026-12-03', toDate: '2026-12-03' })).toHaveLength(1);
    expect(filterBlocksForExport(blocks, { fromDate: '2026-12-02' })).toHaveLength(3);
  });
  it('supports course filtering', () => {
    expect(filterBlocksForExport(blocks, { courseIds: ['c2'] })).toHaveLength(1);
  });
});

describe('file helpers', () => {
  it('produces the required filename pattern and MIME type', () => {
    expect(icsFilename('2026-12-02')).toBe('LearnFlow-Timetable-2026-12-02.ics');
    expect(ICS_MIME_TYPE).toBe('text/calendar;charset=utf-8');
  });
});
