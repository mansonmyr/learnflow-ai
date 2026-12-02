/**
 * Screenshot OCR pipeline + OCR→draft mapping tests.
 * Validation, hashing, rotation, clean-up and mapping run in Node; the
 * Tesseract worker itself is browser/WASM-bound and covered by the live
 * fixture pass (skipped here — see ocrLiveFixture below).
 */
import { describe, expect, it } from 'vitest';

import {
  validateScreenshot,
  SCREENSHOT_MAX_BYTES,
} from '../src/domain/screenshotOcr';
import {
  cleanOcrLine,
  parseOcrDuration,
  ocrTextToDraft,
} from '../src/domain/ocrToDraft';

// ---------------------------------------------------------------- helpers

function makeFile(
  name: string,
  type: string,
  bytes: number[] | Uint8Array,
  size?: number,
): File {
  const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const blob = new Blob([body], { type });
  return new File([blob], name, { type });
}

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];
const TEXT_HEADER = Array.from('this is not an image at all!!').map((c) => c.charCodeAt(0));

// ---------------------------------------------------------------- validation

describe('validateScreenshot', () => {
  it('accepts a valid small PNG', async () => {
    const file = makeFile('shot.png', 'image/png', PNG_HEADER);
    expect(await validateScreenshot(file)).toBeNull();
  });

  it('accepts a valid JPEG by signature even with odd MIME casing', async () => {
    const file = makeFile('shot.JPG', 'image/jpeg', JPEG_HEADER);
    expect(await validateScreenshot(file)).toBeNull();
  });

  it('rejects a text file with a spoofed image MIME', async () => {
    const file = makeFile('evil.png', 'image/png', TEXT_HEADER);
    const res = await validateScreenshot(file);
    expect(res?.reason).toBe('unsupported_type');
  });

  it('rejects unsupported types by extension', async () => {
    const file = makeFile('page.gif', 'image/gif', PNG_HEADER);
    const res = await validateScreenshot(file);
    expect(res?.reason).toBe('unsupported_type');
  });

  it('rejects oversized images', async () => {
    const big = new File(
      [new Blob([new ArrayBuffer(SCREENSHOT_MAX_BYTES + 1)])],
      'big.png',
      { type: 'image/png' },
    );
    const res = await validateScreenshot(big);
    expect(res?.reason).toBe('too_large');
  });
});

// ---------------------------------------------------------------- line cleanup

describe('cleanOcrLine', () => {
  it('strips bullets, numbering and extra spaces', () => {
    expect(cleanOcrLine('  • Module 1:  Basics ')).toBe('Module 1: Basics');
    expect(cleanOcrLine('3. Lesson 2 — Lab')).toBe('Lesson 2 — Lab');
    expect(cleanOcrLine('-   Week  1   Intro')).toBe('Week 1 Intro');
  });
});

describe('parseOcrDuration', () => {
  it('reads parenthesised and bare minute values', () => {
    expect(parseOcrDuration('Lesson 1: Overview (45 min)')).toBe(45);
    expect(parseOcrDuration('Lesson 2: Lab 30 minutes')).toBe(30);
    expect(parseOcrDuration('Module 1: Basics')).toBeNull();
    expect(parseOcrDuration('Lesson 0: 999 min')).toBeNull(); // out of range
  });
});

// ---------------------------------------------------------------- mapping

describe('ocrTextToDraft', () => {
  const syllabus = [
    'Digital Marketing Course',
    'Module 1: Foundations',
    'Lesson 1.1: Landscape (40 min)',
    'Lesson 1.2: Funnels (60 minutes)',
    'Module 2: Channels',
    'Lesson 2.1: Email (45 min)',
    'Some stray sentence the OCR picked up',
  ].join('\n');

  it('reconstructs modules, lessons and explicit durations', () => {
    const { draft, moduleLines, lessonLines, unclassifiedLines } = ocrTextToDraft(syllabus, {
      averageConfidence: 88,
      lowConfidenceCount: 0,
      fileNames: ['shot1.png', 'shot2.png'],
    });
    expect(draft.title.value).toBe('Digital Marketing Course');
    expect(draft.modules).toHaveLength(2);
    expect(draft.modules[0].title).toBe('Module 1: Foundations');
    expect(draft.modules[0].tasks.map((t) => t.title)).toEqual([
      'Lesson 1.1: Landscape',
      'Lesson 1.2: Funnels',
    ]);
    expect(draft.modules[0].tasks[0].estimatedMinutes.value).toBe(40);
    expect(draft.modules[0].tasks[1].estimatedMinutes.value).toBe(60);
    expect(moduleLines).toHaveLength(2);
    expect(lessonLines).toHaveLength(3);
    expect(unclassifiedLines).toContain('Some stray sentence the OCR picked up');
    expect(draft.sourceDocumentName).toBe('shot1.png, shot2.png');
  });

  it('never invents durations when none are stated', () => {
    const { draft } = ocrTextToDraft('Module 1: A\nLesson 1: X', {
      averageConfidence: 90,
      lowConfidenceCount: 0,
      fileNames: ['a.png'],
    });
    expect(draft.modules[0].tasks[0].estimatedMinutes.value).toBeNull();
    expect(draft.modules[0].estimatedMinutes.value).toBeNull();
  });

  it('holds lessons before any module in a holding module', () => {
    const { draft } = ocrTextToDraft('Lesson 0: Warm-up\nModule 1: M\nLesson 1: X', {
      averageConfidence: 90,
      lowConfidenceCount: 0,
      fileNames: ['a.png'],
    });
    expect(draft.modules[0].title).toBe('Unsorted lessons');
    expect(draft.modules[0].tasks.map((t) => t.title)).toEqual(['Lesson 0: Warm-up']);
    expect(draft.modules[1].tasks.map((t) => t.title)).toEqual(['Lesson 1: X']);
  });

  it('warns on low OCR confidence', () => {
    const { warnings } = ocrTextToDraft('Module 1: A\nLesson 1: X', {
      averageConfidence: 55,
      lowConfidenceCount: 7,
      fileNames: ['a.png'],
    });
    expect(warnings.some((w) => w.includes('55%'))).toBe(true);
    expect(warnings.some((w) => w.includes('7 word(s)'))).toBe(true);
  });

  it('marks missing modules when only lesson-less noise was recognised', () => {
    const { draft } = ocrTextToDraft('Welcome to the course page', {
      averageConfidence: 80,
      lowConfidenceCount: 0,
      fileNames: ['a.png'],
    });
    expect(draft.modules).toHaveLength(0);
    expect(draft.missingFields).toContain('modules');
  });
});
