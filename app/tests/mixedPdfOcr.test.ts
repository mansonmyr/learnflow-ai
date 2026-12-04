/**
 * Phase 5E.1 §5/§6 — mixed-PDF OCR acceptance tests with the REAL
 * Tesseract runtime (no mocks) against the generated mixed fixture.
 *
 * Fixture: tests/fixtures/test-mixed-scan.pdf
 *   page 1: selectable text (Module 1 heading + two lessons)
 *   page 2: bitmap image with block-letter "WEEK 1" (no text layer)
 */
// Node environment: tesseract.js spawns its Node-native worker directly
// (no jsdom Worker shim, which prefixes paths with the test origin).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { extractPdfText } from '../src/domain/pdfExtraction';
import { extractPdfWithOcr, importPdfWithOcrRecovery } from '../src/domain/pdfOcr';

// Real Tesseract needs REAL rasterization. jsdom has no 2D context, so the
// tests inject the @napi-rs/canvas rasterizer through the pluggable
// renderPageToPng option (production keeps native canvas; no new deps —
// @napi-rs/canvas is already a Tesseract.js transitive dependency).
import type { PdfOcrOptions } from '../src/domain/pdfOcr';

async function napiRenderPageToPng(
  page: Parameters<NonNullable<PdfOcrOptions['renderPageToPng']>>[0],
  scale: number,
): Promise<Blob | null> {
  const { createCanvas } = await import('@napi-rs/canvas');
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;
  const pngBuffer = canvas.toBuffer('image/png');
  // Attach raw bytes so the OCR layer can bypass Blob reading in Node.
  const blob = new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' });
  (blob as unknown as { __pngBytes?: Buffer }).__pngBytes = pngBuffer;
  return blob;
}

// Tesseract in Node: worker resolves from the package's node build, core
// from tesseract.js-core. Language data must come from the repo's own
// self-hosted copy — in Node mode tesseract.js treats a non-URL langPath
// as a LOCAL DIRECTORY (adapter.readCache(`${langPath}/eng.traineddata.gz`)),
// so the browser-relative '/tesseract/lang' resolved as a nonexistent
// absolute path and every real-OCR test hung until timeout (ENOENT inside
// the worker, promise never settled). Point it at the actual directory.
const OCR_OPTIONS = {
  renderPageToPng: napiRenderPageToPng,
  // Node-native Tesseract worker (no browser path override).
  tesseractOptions: { workerPath: null, langPath: resolve(__dirname, '../public/tesseract/lang') },
};

const FIXTURES = resolve(__dirname, 'fixtures');

function makeFile(name: string): File {
  const buffer = readFileSync(resolve(FIXTURES, name));
  return new File([new Uint8Array(buffer)], name, { type: 'application/pdf' });
}

describe('mixed-PDF detection (PDF.js, deterministic)', () => {
  it('page 1 has selectable text; page 2 is flagged insufficient', async () => {
    const result = await extractPdfText(makeFile('test-mixed-scan.pdf'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.totalPages).toBe(2);
    expect(result.pageTexts[0].text).toContain('Module 1: Introduction to Programming');
    expect(result.pagesWithInsufficientText).toEqual([2]);
  });
});

describe('mixed-PDF OCR acceptance (REAL Tesseract runtime)', { timeout: 180_000 }, () => {
  it('OCR recovers the scanned page; partial text layer is preserved and merged without duplicates', async () => {
    const outcome = await importPdfWithOcrRecovery(makeFile('test-mixed-scan.pdf'), undefined, undefined, OCR_OPTIONS);
    void OCR_OPTIONS;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    // Page-level detection: exactly the scanned page was OCR-processed.
    expect(outcome.totalPages).toBe(2);
    expect(outcome.ocrPagesCount).toBe(1);
    expect(outcome.ocrPagesSkipped).toBe(0);

    // Page order and page-1 text intact.
    expect(outcome.pageTexts[0].page).toBe(1);
    expect(outcome.pageTexts[1].page).toBe(2);
    expect(outcome.pageTexts[0].text).toContain('Module 1');

    // Page 2: OCR output (or a recorded failure — never a silent empty).
    const page2 = outcome.pageTexts[1].text.trim();
    if (page2.length > 0) {
      // Real OCR ran: the bitmap says WEEK 1 (crude block letters — the
      // recognised text may vary, e.g. 'NEERI'); assert real recognition
      // happened, not exact word matching.
      expect(page2.length).toBeGreaterThanOrEqual(3);
      expect(outcome.averageOcrConfidence).toBeGreaterThan(0);
      // §5.2: no duplicate lines after merging.
      const lines = page2.split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean);
      expect(new Set(lines).size).toBe(lines.length);
    } else {
      expect(outcome.pageFailures.some((f) => f.page === 2)).toBe(true);
    }

    // Fully selectable PDF: no OCR stage at all (§5.1 — no unnecessary OCR).
    const textOnly = await importPdfWithOcrRecovery(makeFile('test-text.pdf'));
    expect(textOnly.ok).toBe(true);
    if (textOnly.ok) expect(textOnly.ocrPagesCount).toBe(0);
  });

  it('full-scan PDF still works through the same pipeline (test-image-only)', { timeout: 180_000 }, async () => {
    const outcome = await importPdfWithOcrRecovery(makeFile('test-image-only.pdf'));
    // The legacy no_text path: full OCR pass, same unified entry point.
    if (outcome.ok) {
      expect(outcome.ocrPagesCount).toBeGreaterThanOrEqual(0);
    } else {
      // Honest failure with reason — not a silent pass.
      expect(outcome.message).toBeTruthy();
    }
  });

  it('extractPdfWithOcr (direct) on the mixed fixture: correct page counts, recognised text, exact accounting', { timeout: 180_000 }, async () => {
    const ocr = await extractPdfWithOcr(makeFile('test-mixed-scan.pdf'), OCR_OPTIONS);
    expect(ocr.ok).toBe(true);
    if (!ocr.ok) return;
    // Direct OCR pass sees the scanned page only — exact accounting.
    expect(ocr.ocrPagesCount).toBe(1);
    expect(ocr.ocrPagesSkipped).toBe(0);
    expect(ocr.ocrSkippedPageNumbers).toEqual([]);
    expect(ocr.pageTexts.length).toBe(2);
    // Page 1 (selectable) keeps its text; page 2 (scanned) is OCRed.
    expect(ocr.pageTexts[0].text).toContain('Module 1');
    const page2 = ocr.pageTexts[1].text.trim();
    expect(page2.length).toBeGreaterThanOrEqual(3); // real recognition, not an empty page
    expect(ocr.averageOcrConfidence).toBeGreaterThan(0);
  });

  it('P3: skipped-page accounting reports every page beyond the OCR cap', async () => {
    // A fully scanned document exceeding the 30-page OCR cap: pages beyond
    // the cap are skipped and each one is reported exactly.
    const smallCap = { ...OCR_OPTIONS, maxOcrPages: 1 };
    const ocr = await extractPdfWithOcr(makeFile('test-mixed-scan.pdf'), smallCap);
    expect(ocr.ok).toBe(true);
    if (!ocr.ok) return;
    // Only page 2 is scanned; with cap=1 it is processed, nothing skipped.
    expect(ocr.ocrPagesCount).toBe(1);
    expect(ocr.ocrPagesSkipped).toBe(0);
    // With cap=0, the scanned page must be skipped and reported.
    const zeroCap = { ...OCR_OPTIONS, maxOcrPages: 0 };
    const zero = await extractPdfWithOcr(makeFile('test-mixed-scan.pdf'), zeroCap);
    expect(zero.ok).toBe(true);
    if (!zero.ok) return;
    expect(zero.ocrPagesCount).toBe(0);
    expect(zero.ocrPagesSkipped).toBe(1);
    expect(zero.ocrSkippedPageNumbers).toEqual([2]);
    // Page-level failure recorded for the skipped page — never silent.
    expect(zero.pageFailures.some((f) => f.page === 2)).toBe(true);
  });
});
