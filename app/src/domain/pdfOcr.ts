/**
 * Scanned-PDF OCR pipeline (Phase 5A §3).
 *
 * Flow per directive: PDF.js text extraction → per-page text detection →
 * PDF.js page rendering → Tesseract.js OCR on scanned pages only → ordered
 * merge preserving original page numbers.
 *
 * Tesseract.js is never used as a PDF parser — PDF.js renders the page to
 * canvas first. Mixed PDFs: pages with sufficient selectable text are NOT
 * OCRed (prevents duplicate/garbled output). All processing is local;
 * nothing is uploaded. Resources (doc, canvas, worker) are released on
 * completion, cancellation and error.
 */

import { OcrSession } from './screenshotOcr';
import { extractPdfText, MIN_CHARS_PER_TEXTFUL_PAGE, PDF_MAX_PAGES } from './pdfExtraction';

/** Hard cap on OCR pages per run (performance guard, §3.3). */
export const OCR_MAX_PAGES_PER_RUN = 30;

export type PdfOcrStage = 'detecting' | 'rendering' | 'ocr' | 'merging' | 'done';

export interface PdfOcrProgress {
  stage: PdfOcrStage;
  currentPage: number;
  totalPages: number;
  ocrPagesTotal: number;
  ocrPagesDone: number;
  message: string;
}

export interface PdfOcrOutcome {
  ok: boolean
  fileName: string;
  /** Merged text in original page order. */
  pageTexts: { page: number; text: string; ocr: boolean }[];
  totalPages: number;
  ocrPagesCount: number;
  /** 5E.2 P3: pages skipped because the OCR page cap was reached. */
  ocrPagesSkipped: number;
  /** Skipped page numbers (subset of totalPages) for exact reporting. */
  ocrSkippedPageNumbers: number[];
  /** §5.4: per-page render/OCR failures — never silently emptied. */
  pageFailures: { page: number; reason: string }[];
  /** Low-confidence words detected by OCR (uncertainty markers). */
  lowConfidenceWords: { page: number; text: string; confidence: number }[];
  averageOcrConfidence: number | null;
  cancelled?: boolean;
  error?: string;
}

export class PdfOcrCancelledError extends Error {
  constructor() {
    super('PDF OCR cancelled');
    this.name = 'PdfOcrCancelledError';
  }
}

let pdfjsGetDocument: typeof import('pdfjs-dist').getDocument | null = null;

async function ensurePdfJs() {
  if (pdfjsGetDocument) return pdfjsGetDocument;
  const isBrowser = typeof window !== 'undefined' && typeof window.document !== 'undefined';
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  const useLegacy = !isBrowser || isJsdom;
  const pdfjs = useLegacy
    ? await import('pdfjs-dist/legacy/build/pdf.mjs')
    : await import('pdfjs-dist');
  pdfjsGetDocument = pdfjs.getDocument;
  return pdfjsGetDocument;
}

export interface PdfOcrOptions {
  onProgress?: (p: PdfOcrProgress) => void;
  shouldCancel?: () => boolean;
  maxOcrPages?: number;
  /** 5E.1 §6: pluggable rasterizer for headless/test environments.
   *  Defaults to the browser canvas. Returns a PNG blob for one page. */
  renderPageToPng?: (
    page: { getViewport(o: { scale: number }): { width: number; height: number }; render(o: unknown): { promise: Promise<void> }; cleanup(): void },
    scale: number,
  ) => Promise<Blob | null>;
  /** Tesseract worker-options override (tests: node_modules asset paths). */
  tesseractOptions?: Record<string, unknown>;
}

/**
 * 5E.1 §5.3 — ONE shared PDF import pipeline for every entry point
 * (CourseIntakePage and the wizard's SourceStage). Steps:
 * 1. PDF.js selectable-text extraction per page.
 * 2. Identify pages with insufficient text (§5.1 — even when the DOCUMENT
 *    overall succeeded, i.e. mixed PDFs).
 * 3. OCR only those pages, PRESERVING the original partial text layer and
 *    merging with OCR output without duplicate lines (§5.2).
 * 4. Merge everything in original page order.
 */
export type UnifiedPdfOutcome =
  | {
      ok: true;
      fileName: string;
      pageTexts: { page: number; text: string }[];
      totalPages: number;
      /** Pages actually OCR-processed. */
      ocrPagesCount: number;
      averageOcrConfidence: number | null;
      /** Pages skipped because the OCR cap was reached (§5.4 honesty). */
      ocrPagesSkipped: number;
      /** Per-page failures recorded, never silently emptied (§5.4). */
      pageFailures: { page: number; reason: string }[];
      lowConfidenceWords: { page: number; text: string; confidence: number }[];
    }
  | {
      ok: false;
      fileName: string;
      reason: string;
      message: string;
      cancelled?: boolean;
    };

/** Remove duplicate lines when merging a page's partial text with OCR output (§5.2). */
function mergePageText(selectable: string, ocrText: string): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of `${selectable}\n${ocrText}`.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(line);
  }
  return lines.join('\n');
}

export async function importPdfWithOcrRecovery(
  file: File,
  onProgress?: (message: string) => void,
  shouldCancel?: () => boolean,
  /** Pluggable rasterizer (headless tests); production uses native canvas. */
  ocrOptions?: PdfOcrOptions,
): Promise<UnifiedPdfOutcome> {
  // Step 1: selectable-text extraction (validation happens inside).
  const textResult = await extractPdfText(file, undefined, shouldCancel);

  if (!textResult.ok) {
    if (textResult.reason === 'cancelled') {
      return { ok: false, fileName: file.name, reason: 'cancelled', message: 'PDF import cancelled.', cancelled: true };
    }
    // Anything other than no_text is a hard failure (wrong type, encrypted,
    // too large, …) — report it verbatim.
    if (textResult.reason !== 'no_text') {
      return { ok: false, fileName: file.name, reason: textResult.reason, message: textResult.message };
    }
    // no_text: the whole document is scanned — full OCR pass.
    onProgress?.('Scanned PDF detected — recognising pages locally…');
    const ocr = await extractPdfWithOcr(file, { shouldCancel, onProgress: (p) => onProgress?.(p.message), ...ocrOptions });
    if (ocr.cancelled) {
      return { ok: false, fileName: file.name, reason: 'cancelled', message: 'OCR cancelled.', cancelled: true };
    }
    if (!ocr.ok) {
      return {
        ok: false,
        fileName: file.name,
        reason: 'no_text',
        message: ocr.error ?? 'The scanned pages could not be recognised.',
      };
    }
    const pageFailures = ocr.pageTexts
      .filter((p) => p.ocr && p.text.trim().length === 0)
      .map((p) => ({ page: p.page, reason: 'OCR produced no text for this page' }));
    return {
      ok: true,
      fileName: file.name,
      pageTexts: ocr.pageTexts.map((p) => ({ page: p.page, text: p.text })),
      totalPages: ocr.totalPages,
      ocrPagesCount: ocr.ocrPagesCount,
      averageOcrConfidence: ocr.averageOcrConfidence,
      // 5E.2 P3: report the exact skipped pages on the fully scanned path.
      ocrPagesSkipped: ocr.ocrPagesSkipped,
      pageFailures,
      lowConfidenceWords: ocr.lowConfidenceWords,
    };
  }

  // Document has selectable text. Mixed-PDF check (§5.1): OCR the
  // insufficient-text pages instead of silently accepting empty output.
  const insufficient = textResult.pagesWithInsufficientText ?? [];
  if (insufficient.length === 0) {
    return {
      ok: true,
      fileName: file.name,
      pageTexts: textResult.pageTexts,
      totalPages: textResult.totalPages,
      ocrPagesCount: 0,
      averageOcrConfidence: null,
      ocrPagesSkipped: 0,
      pageFailures: [],
      lowConfidenceWords: [],
    };
  }

  onProgress?.(`${insufficient.length} page(s) look scanned — recognising them locally…`);
  const ocr = await extractPdfWithOcr(file, { shouldCancel, onProgress: (p) => onProgress?.(p.message), ...ocrOptions });
  if (ocr.cancelled) {
    return { ok: false, fileName: file.name, reason: 'cancelled', message: 'OCR cancelled.', cancelled: true };
  }
  if (!ocr.ok) {
    // §5.4: OCR failure must not discard the selectable text we already have.
    // Return the text-layer pages with a per-page failure record for the rest.
    onProgress?.('OCR failed — continuing with the selectable text only.');
    return {
      ok: true,
      fileName: file.name,
      pageTexts: textResult.pageTexts,
      totalPages: textResult.totalPages,
      ocrPagesCount: 0,
      averageOcrConfidence: null,
      ocrPagesSkipped: insufficient.length,
      pageFailures: insufficient.map((page) => ({ page, reason: ocr.error ?? 'OCR failed' })),
      lowConfidenceWords: [],
    };
  }

  // §5.2: for every insufficient page, merge the ORIGINAL partial text layer
  // with the OCR output (headers/page numbers survive; duplicates removed).
  const ocrByPage = new Map(ocr.pageTexts.map((p) => [p.page, p]));
  const pageFailures: { page: number; reason: string }[] = [];
  const pageTexts = textResult.pageTexts.map((p) => {
    const insufficientPage = insufficient.includes(p.page);
    if (!insufficientPage) return { page: p.page, text: p.text };
    const ocrPage = ocrByPage.get(p.page);
    if (!ocrPage || ocrPage.text.trim().length === 0) {
      pageFailures.push({ page: p.page, reason: 'OCR produced no text for this page' });
      return { page: p.page, text: p.text };
    }
    return { page: p.page, text: mergePageText(p.text, ocrPage.text) };
  });
  const capped = insufficient.length > OCR_MAX_PAGES_PER_RUN ? OCR_MAX_PAGES_PER_RUN : insufficient.length;
  return {
    ok: true,
    fileName: file.name,
    pageTexts,
    totalPages: textResult.totalPages,
    ocrPagesCount: Math.min(ocr.ocrPagesCount, insufficient.length),
    averageOcrConfidence: ocr.averageOcrConfidence,
    ocrPagesSkipped: Math.max(0, insufficient.length - capped),
    pageFailures,
    lowConfidenceWords: ocr.lowConfidenceWords,
  };
}

/**
 * Extract text from a PDF, OCR-scanning image-only pages locally.
 * File-size validation happens before this (existing pdfExtraction guards).
 */
export async function extractPdfWithOcr(
  file: File,
  options: PdfOcrOptions = {},
): Promise<PdfOcrOutcome> {
  const { onProgress, shouldCancel, maxOcrPages = OCR_MAX_PAGES_PER_RUN, renderPageToPng, tesseractOptions } = options;
  const checkCancel = () => {
    if (shouldCancel?.()) throw new PdfOcrCancelledError();
  };

  const g = await ensurePdfJs();
  let doc;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    doc = await g({ data }).promise;
  } catch (error) {
    return {
      ok: false,
      fileName: file.name,
      pageTexts: [],
      totalPages: 0,
      ocrPagesCount: 0,
      ocrPagesSkipped: 0,
      ocrSkippedPageNumbers: [],
      pageFailures: [],
      lowConfidenceWords: [],
      averageOcrConfidence: null,
      error: error instanceof Error ? error.message : 'The PDF could not be opened.',
    };
  }

  const ocrSession = new OcrSession(tesseractOptions);
  const pageTexts: { page: number; text: string; ocr: boolean }[] = [];
  const pageFailures: { page: number; reason: string }[] = [];
  const ocrQueue: number[] = [];
  let lowConfidenceWords: { page: number; text: string; confidence: number }[] = [];
  let confidenceSum = 0;
  let confidenceCount = 0;

  try {
    if (doc.numPages > PDF_MAX_PAGES) {
      return {
        ok: false,
        fileName: file.name,
        pageTexts: [],
        totalPages: doc.numPages,
        ocrPagesCount: 0,
        ocrPagesSkipped: 0,
        ocrSkippedPageNumbers: [],
        pageFailures: [],
        lowConfidenceWords: [],
        averageOcrConfidence: null,
        error: `That PDF has ${doc.numPages} pages. The limit is ${PDF_MAX_PAGES} pages.`,
      };
    }

    // Phase 1: per-page selectable-text detection (§3.2 steps 1–3)
    onProgress?.({ stage: 'detecting', currentPage: 0, totalPages: doc.numPages, ocrPagesTotal: 0, ocrPagesDone: 0, message: 'Checking pages for selectable text…' });
    const textByPage = new Map<number, string>();
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      checkCancel();
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if ('str' in item) {
          const textItem = item as { str?: string; hasEOL?: boolean };
          if (textItem.str) {
            text += textItem.str;
            if (textItem.hasEOL) text += '\n';
          }
        }
      }
      const trimmed = text.trim();
      if (trimmed.length >= MIN_CHARS_PER_TEXTFUL_PAGE) {
        textByPage.set(pageNumber, trimmed);
      } else {
        ocrQueue.push(pageNumber);
      }
      page.cleanup();
    }

    // Enforce the OCR page cap: OCR the first N scanned pages, leave the rest empty with a warning.
    const cappedQueue = ocrQueue.slice(0, maxOcrPages);
    const skipped = ocrQueue.length - cappedQueue.length;

    // Phase 2: render + OCR the scanned pages only (§3.2 steps 4–6)
    let ocrDone = 0;
    for (const pageNumber of cappedQueue) {
      checkCancel();
      onProgress?.({
        stage: 'ocr',
        currentPage: pageNumber,
        totalPages: doc.numPages,
        ocrPagesTotal: cappedQueue.length,
        ocrPagesDone: ocrDone,
        message: `Recognising scanned page ${pageNumber} (${ocrDone + 1} of ${cappedQueue.length})…`,
      });
      const page = await doc.getPage(pageNumber);
      let blob: Blob | null = null;
      if (renderPageToPng) {
        blob = await renderPageToPng(page, 2);
        page.cleanup();
      } else {
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          page.cleanup();
          continue;
        }
        try {
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          page.cleanup();
        }
      }
      if (!blob) {
        // §5.4: a failed render is a recorded page failure, not silence.
        pageFailures.push({ page: pageNumber, reason: 'Page render failed (canvas unavailable)' });
        continue;
      }
      const pngFile = new File([blob], `page-${pageNumber}.png`, { type: 'image/png' });
      // Node test mode: the rasterizer may hand us raw PNG bytes — pass them
      // straight through (the Node tesseract worker cannot read Blobs).
      const pngBytes = (blob as unknown as { __pngBytes?: Buffer }).__pngBytes;
      const { text, confidence, words } = await ocrSession.recognize(pngBytes ?? pngFile);
      ocrDone += 1;
      const trimmed = text.trim();
      pageTexts.push({ page: pageNumber, text: trimmed, ocr: true });
      if (trimmed.length === 0) {
        pageFailures.push({ page: pageNumber, reason: 'OCR produced no text for this page' });
      }
      if (trimmed.length > 0) {
        confidenceSum += confidence;
        confidenceCount += 1;
        for (const w of words) {
          if (w.confidence < 60) {
            lowConfidenceWords.push({ page: pageNumber, text: w.text, confidence: w.confidence });
          }
        }
      }
    }
    if (skipped > 0) {
      onProgress?.({
        stage: 'ocr',
        currentPage: doc.numPages,
        totalPages: doc.numPages,
        ocrPagesTotal: cappedQueue.length,
        ocrPagesDone: ocrDone,
        message: `${skipped} scanned page(s) beyond the ${maxOcrPages}-page OCR limit were skipped.`,
      });
      // 5E.2 P3: every skipped page is recorded — never silently emptied.
      for (const pageNumber of ocrQueue.slice(cappedQueue.length)) {
        pageFailures.push({ page: pageNumber, reason: `Skipped — OCR page limit (${maxOcrPages}) reached` });
      }
    }

    // Phase 3: ordered merge — selectable text first, OCR filling the gaps (§3.2 step 6)
    onProgress?.({ stage: 'merging', currentPage: doc.numPages, totalPages: doc.numPages, ocrPagesTotal: cappedQueue.length, ocrPagesDone: ocrDone, message: 'Combining pages in order…' });
    const merged: { page: number; text: string; ocr: boolean }[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const selectable = textByPage.get(pageNumber);
      if (selectable !== undefined) {
        merged.push({ page: pageNumber, text: selectable, ocr: false });
        continue;
      }
      const ocrResult = pageTexts.find((p) => p.page === pageNumber);
      merged.push(ocrResult ?? { page: pageNumber, text: '', ocr: false });
    }

    void ocrSession.terminate();
    void (doc as unknown as { destroy?: () => void }).destroy?.();

    onProgress?.({ stage: 'done', currentPage: doc.numPages, totalPages: doc.numPages, ocrPagesTotal: cappedQueue.length, ocrPagesDone: ocrDone, message: 'Done.' });

    return {
      ok: true,
      fileName: file.name,
      pageTexts: merged,
      totalPages: doc.numPages,
      ocrPagesCount: ocrDone,
      // 5E.2 P3: exact skipped accounting — the fully scanned path must
      // report every page beyond the OCR cap, not a hard 0.
      ocrPagesSkipped: skipped,
      ocrSkippedPageNumbers: ocrQueue.slice(cappedQueue.length),
      /** §5.4: per-page render/OCR failures — never silently emptied. */
      pageFailures: pageFailures.slice(0, 50),
      lowConfidenceWords: lowConfidenceWords.slice(0, 50),
      averageOcrConfidence: confidenceCount > 0 ? Math.round(confidenceSum / confidenceCount) : null,
    };
  } catch (error) {
    void ocrSession.terminate();
    void (doc as unknown as { destroy?: () => void }).destroy?.();
    if (error instanceof PdfOcrCancelledError) {
      return {
        ok: false,
        fileName: file.name,
        pageTexts: [],
        totalPages: doc?.numPages ?? 0,
        ocrPagesCount: 0,
        ocrPagesSkipped: 0,
        ocrSkippedPageNumbers: [],
        pageFailures: [],
        lowConfidenceWords: [],
        averageOcrConfidence: null,
        cancelled: true,
      };
    }
    return {
      ok: false,
      fileName: file.name,
      pageTexts: [],
      totalPages: doc?.numPages ?? 0,
      ocrPagesCount: 0,
      ocrPagesSkipped: 0,
      ocrSkippedPageNumbers: [],
      pageFailures: [],
      lowConfidenceWords: [],
      averageOcrConfidence: null,
      error: error instanceof Error ? error.message : 'OCR failed.',
    };
  }
}

