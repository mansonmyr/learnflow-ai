/**
 * Phase 5E.1 §8 — MIT OCW gold-standard reconciliation (live, opt-in via
 * LIVE_HTML=1).
 *
 * Phase 5E reported "15 weeks, 84 lectures". Audit finding: that figure
 * counted EVERY calendar-table line as a lecture — including
 * administrative fragments ("Lecture 1 Finger Ex. handed out"), readings,
 * problem sets and microquizzes. The true structure:
 *
 *   15 calendar weeks
 *   26 unique lectures (Lecture 1..26)
 *   ~23 reading assignments, ~16 problem sets, ~10 microquizzes,
 *   logistics notes ("Finger Ex. handed out/due") → schedule metadata
 *
 * Gold standard verified by hand against the live Calendar page.
 */
import { describe, expect, it } from 'vitest';

const LIVE_HTML = process.env.LIVE_HTML === '1';
const MIT_CALENDAR =
  'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/pages/calendar/';

// Hand-verified gold standard (2026-12-03, against the live page):
const GOLD = {
  weeks: 15,
  uniqueLectures: 26,
  /** Entries that are genuinely scheduled activities (lectures + exams). */
  minLectureTitledEntries: 26,
  maxLectureTitledEntries: 30, // Lecture 26 + exam rows labelled "Lecture" are acceptable variance
};

describe.skipIf(!LIVE_HTML)('MIT gold-standard reconciliation (§8)', { timeout: 60_000 }, () => {
  it('produces exactly 15 week groups and 26 unique lectures', async () => {
    const { extractStructureFromMarkdown, LECTURE_LOGISTICS_PATTERN } = await import(
      '../../netlify/functions-src/syllabusDiscovery'
    );
    const res = await fetch(MIT_CALENDAR, { headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' } });
    expect(res.status).toBe(200);
    const html = await res.text();
    const result = extractStructureFromMarkdown('', html);

    // 1. Weeks: the table's Week column groups → exactly 15.
    expect(result.modules.length).toBe(GOLD.weeks);

    // 2. Lectures: entries titled "Lecture N" — every unique N present,
    //    no duplicated lecture entries inflating the count.
    const all = [
      ...result.modules.flatMap((m) => m.lessons.map((l) => l.title)),
      ...result.orphanLessons.map((l) => l.title),
    ];
    const lectureTitled = all.filter((t) => /^Lecture \d+/i.test(t));
    expect(lectureTitled.length).toBeGreaterThanOrEqual(GOLD.minLectureTitledEntries);
    expect(lectureTitled.length).toBeLessThanOrEqual(GOLD.maxLectureTitledEntries);
    const uniqueNumbers = new Set(
      lectureTitled.map((t) => Number(/Lecture (\d+)/i.exec(t)![1])),
    );
    expect(uniqueNumbers.size).toBe(GOLD.uniqueLectures);
    for (let n = 1; n <= GOLD.uniqueLectures; n++) {
      expect(uniqueNumbers.has(n)).toBe(true);
    }

    // 3. Logistics fragments ("Lecture 1 Finger Ex. handed out") never
    //    appear as lecture entries — the classifier captures them as
    //    schedule metadata.
    const logisticsAsLessons = all.filter((t) => LECTURE_LOGISTICS_PATTERN.test(t));
    expect(logisticsAsLessons).toHaveLength(0);

    // 4. Non-lecture activity types are present in the structure (they
    //    were NOT discarded — just not mislabelled as lectures).
    const readings = all.filter((t) => /^Readings?:/i.test(t));
    const problemSets = all.filter((t) => /^PS \d+/i.test(t));
    expect(readings.length).toBeGreaterThanOrEqual(15);
    expect(problemSets.length).toBeGreaterThanOrEqual(10);

    // 5. No invented module names.
    expect(result.modules.some((m) => /^syllabus$/i.test(m.title))).toBe(false);
  });
});
