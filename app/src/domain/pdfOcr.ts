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
import { MIN_CHARS_PER_TEXTFUL_PAGE, PDF_MAX_PAGES } from './pdfExtraction';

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
}

/**
 * Extract text from a PDF, OCRescanning image-only pages locally.
 * File-size validation happens before this (existing pdfExtraction guards).
 */
export async function extractPdfWithOcr(
  file: File,
  options: PdfOcrOptions = {},
): Promise<PdfOcrOutcome> {
  const { onProgress, shouldCancel, maxOcrPages = OCR_MAX_PAGES_PER_RUN } = options;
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
      lowConfidenceWords: [],
      averageOcrConfidence: null,
      error: error instanceof Error ? error.message : 'The PDF could not be opened.',
    };
  }

  const ocrSession = new OcrSession();
  const pageTexts: { page: number; text: string; ocr: boolean }[] = [];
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
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        continue;
      }
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      if (!blob) continue;
      const pngFile = new File([blob], `page-${pageNumber}.png`, { type: 'image/png' });
      const { text, confidence, words } = await ocrSession.recognize(pngFile);
      ocrDone += 1;
      const trimmed = text.trim();
      pageTexts.push({ page: pageNumber, text: trimmed, ocr: true });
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
      lowConfidenceWords: [],
      averageOcrConfidence: null,
      error: error instanceof Error ? error.message : 'OCR failed.',
    };
  }
}

