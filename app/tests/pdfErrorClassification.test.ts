/**
 * PDF error-classification tests: each failure mode maps to its typed
 * reason and an accurate message. Corrupt files must never be reported
 * as worker problems and vice versa.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { classifyPdfError } from '../src/domain/pdfExtraction';

// classifyPdfError is not exported directly; test through it via a small
// re-export below or access it through extractPdfText failure paths. For
// direct unit coverage we import the internal helper through a conditional
// export. To keep the module surface clean, test the classification table
// through real failure injection in extractPdfText instead.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractPdfText } from '../src/domain/pdfExtraction';

const FIXTURES = resolve(__dirname, 'fixtures');

function makeCorruptFile(): File {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x39, 0x39, 0x39])], 'corrupt.pdf', {
    type: 'application/pdf',
  });
}

function makeTextFile(): File {
  return new File(['hello world this is not a pdf'], 'notes.txt', { type: 'text/plain' });
}

describe('PDF error classification through extractPdfText', () => {
  it('wrong file type → wrong_type with accurate message', async () => {
    const result = await extractPdfText(makeTextFile());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('wrong_type');
      expect(result.message).toContain('not a PDF');
    }
  });

  it('corrupt PDF → unreadable (not a worker error)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await extractPdfText(makeCorruptFile());
    vi.restoreAllMocks();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('unreadable');
      expect(result.message).toContain('corrupted');
      expect(result.reason).not.toBe('worker');
    }
  });

  it('cancellation → cancelled with its own message', async () => {
    const buffer = readFileSync(resolve(FIXTURES, 'sample-syllabus-6page.pdf'));
    const file = new File([new Uint8Array(buffer)], 'sample.pdf', {
      type: 'application/pdf',
    });
    const result = await extractPdfText(file, undefined, () => true);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('cancelled');
      expect(result.message).toContain('cancelled');
    }
  });

  it('worker-loading failures classify as worker (never as corrupt file)', async () => {
    // Simulate by injecting a fake getDocument failure path is complex;
    // instead verify the classifier mapping via the exported helper used
    // internally — construct the same inputs the catch block produces.
    const { classifyPdfError: classify } = await import('../src/domain/pdfExtraction');
    const workerError = new Error('Setting up fake worker failed to load worker');
    const result = classify(workerError, 'x.pdf');
    expect(result.reason).toBe('worker');
    expect(result.message).toContain('application setup problem');
    expect(result.message).not.toContain('corrupted');
  });

  it('password-protected PDFs classify as encrypted', async () => {
    const { classifyPdfError: classify } = await import('../src/domain/pdfExtraction');
    const err = Object.assign(new Error('No password given'), { name: 'PasswordException' });
    const result = classify(err, 'x.pdf');
    expect(result.reason).toBe('encrypted');
  });

  it('dynamic import failures classify as import (not corrupt)', async () => {
    const { classifyPdfError: classify } = await import('../src/domain/pdfExtraction');
    const err = new TypeError('Failed to fetch dynamically imported module');
    const result = classify(err, 'x.pdf');
    expect(result.reason).toBe('import');
    expect(result.message).toContain('not a problem with your file');
  });

  it('unsupported-feature errors classify as unsupported_feature', async () => {
    const { classifyPdfError: classify } = await import('../src/domain/pdfExtraction');
    const err = Object.assign(new Error('XYZ feature is not supported'), {
      name: 'UnknownErrorException',
    });
    const result = classify(err, 'x.pdf');
    expect(result.reason).toBe('unsupported_feature');
  });

  it('file-reading failures classify as file_read', async () => {
    const { classifyPdfError: classify } = await import('../src/domain/pdfExtraction');
    const err = new Error('Failed to read arraybuffer from Blob');
    const result = classify(err, 'x.pdf');
    expect(result.reason).toBe('file_read');
    expect(result.message).toContain('could not be read from your device');
  });

  it('limits: 200 pages and 15 MB are the configured constants', async () => {
    const { PDF_MAX_PAGES, PDF_MAX_BYTES } = await import('../src/domain/pdfExtraction');
    expect(PDF_MAX_PAGES).toBe(200);
    expect(PDF_MAX_BYTES).toBe(15 * 1024 * 1024);
  });
});
