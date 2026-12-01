// @vitest-environment jsdom
/**
 * PDF extraction tests using real generated fixture PDFs.
 * Uses the pdfjs-dist legacy build inside jsdom.
 */
import { readFileSync as _rf } from 'node:fs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  PDF_MAX_BYTES,
  PDF_MAX_PAGES,
  extractPdfText,
  validateFile,
} from '../src/domain/pdfExtraction';

const FIXTURES = resolve(__dirname, 'fixtures');

function makeFile(name: string, type = 'application/pdf'): File {
  const buffer = readFileSync(resolve(FIXTURES, name));
  return new File([new Uint8Array(buffer)], name, { type });
}

describe('validateFile', () => {
  it('rejects non-PDF files', () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const result = validateFile(file);
    expect(result?.reason).toBe('wrong_type');
    expect(result?.ok).toBe(false);
  });

  it('rejects oversized PDFs', () => {
    const payload = new Uint8Array(16);
    const huge = new File([payload], 'huge.pdf', { type: 'application/pdf' });
    const result = validateFile(huge, 10); // 10-byte limit for the test
    expect(result?.reason).toBe('too_large');
  });

  it('accepts a reasonable PDF by extension even without a MIME type', () => {
    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'a.pdf', { type: '' });
    expect(validateFile(file)).toBeNull();
  });
});

describe('extractPdfText', () => {
  it('extracts selectable text from a text PDF page by page', async () => {
    const progressCalls: unknown[] = [];
    const result = await extractPdfText(makeFile('test-text.pdf'), (p) =>
      progressCalls.push(p),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.totalPages).toBe(1);
      expect(result.pageTexts).toHaveLength(1);
      const text = result.pageTexts[0].text;
      expect(text).toContain('LearnFlow Test Course Syllabus');
      expect(text).toContain('Module 1: Introduction to Programming');
      expect(text).toContain('Final project due 2026-12-15');
      expect(result.pageTexts[0].page).toBe(1);
    }
    // Progress was reported during extraction
    expect(progressCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('detects an image-only PDF and reports the no_text fallback', async () => {
    const result = await extractPdfText(makeFile('test-image-only.pdf'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('no_text');
      expect(result.message).toContain('scanned');
      expect(result.message).toContain('Paste');
    }
  });

  it('rejects a corrupt PDF with a readable error', async () => {
    const corrupt = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x39, 0x39, 0x39])],
      'corrupt.pdf',
      { type: 'application/pdf' },
    );
    const result = await extractPdfText(corrupt);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(['unreadable', 'no_text']).toContain(result.reason);
    }
  });

  it('rejects a non-PDF through the extraction path', async () => {
    const textFile = new File(['plain text'], 'syllabus.txt', { type: 'text/plain' });
    const result = await extractPdfText(textFile);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('wrong_type');
    }
  });
});

describe('sample course syllabus PDF (synthetic 6-page fixture)', () => {
  it('extracts the synthetic course specification end to end', async () => {
    const file = new File(
      [new Uint8Array(readFileSync(resolve(FIXTURES, 'sample-syllabus-6page.pdf')))],
      'sample-syllabus-6page.pdf',
      { type: 'application/pdf' },
    );
    const result = await extractPdfText(file);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.totalPages).toBe(6);
      const allText = result.pageTexts.map((p) => p.text).join('\n');
      expect(allText).toContain('XYZ101 Example digital learning fundamentals');
      expect(allText).toContain('120 hours');
      expect(allText).toContain('Planning with availability');
      expect(allText).toContain('50% is required to pass');
      // Topic list is on page 2
      const topicPage = result.pageTexts.find((p) => p.text.includes('Topics covered'));
      expect(topicPage?.page).toBe(2);
    }
  });
});

describe('page limit and cancellation', () => {
  it('accepts PDFs up to 200 pages (limit raised per product decision)', async () => {
    expect(PDF_MAX_PAGES).toBe(200);
  });

  it('extracts the real 194-page course material within limits', { timeout: 240_000 }, async () => {
    // Uses the user-provided ENEB course PDF (194 pages, selectable text).
    const path = '/Users/kaihong/Documents/Study/ENEB Higher Education in AI/ARTIFICIAL INTELLIGENCE eneb.pdf';
    const buffer = readFileSync(path);
    const file = new File([new Uint8Array(buffer)], 'ARTIFICIAL INTELLIGENCE eneb.pdf', {
      type: 'application/pdf',
    });
    const started = Date.now();
    let progressCalls = 0;
    const result = await extractPdfText(file, () => { progressCalls++; });
    const elapsed = Date.now() - started;
    console.log(`194-page extraction: ${elapsed}ms, ${progressCalls} progress updates`);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.totalPages).toBe(194);
      expect(result.pageTexts).toHaveLength(194);
      // Most pages have selectable text (169 of 194 measured earlier).
      const textful = result.pageTexts.filter((p) => p.text.length >= 20).length;
      expect(textful).toBeGreaterThan(150);
      const allText = result.pageTexts.map((p) => p.text).join('\n');
      expect(allText).toContain('ARTIFICIAL');
      expect(allText).toContain('Big Data');
    }
  }, 240_000);

  it('supports cancellation between pages', async () => {
    const cancelled = await extractPdfText(
      makeFile('test-text.pdf'),
      undefined,
      () => true, // cancel before the first page
    );
    expect(cancelled.ok).toBe(false);
    if (!cancelled.ok) {
      expect(cancelled.message).toContain('cancelled');
    }
  });
});
