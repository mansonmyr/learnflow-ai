/**
 * Browser-side PDF selectable-text extraction (SPECIFICATION.md v1.5 §6.4).
 *
 * The file is processed locally in the browser; the original PDF is never
 * uploaded. Limits are conservative constants. Scanned/image-only PDFs are
 * detected (insufficient selectable text) and reported as a fallback case.
 */
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

export const PDF_MAX_BYTES = 15 * 1024 * 1024; // 15 MB
export const PDF_MAX_PAGES = 200;
/** A page with fewer characters than this counts as textless. */
export const MIN_CHARS_PER_TEXTFUL_PAGE = 20;

/** Extraction can be cancelled between pages; extractPdfText rejects with
 *  a PDF_CANCELLED symbol so callers can distinguish user cancellation. */
export const PDF_CANCELLED = 'pdf_cancelled';

export type PdfExtractionProgress = {
  stage: 'reading' | 'pages';
  currentPage: number;
  totalPages: number;
};

export type PdfExtractionSuccess = {
  ok: true;
  fileName: string;
  pageTexts: { page: number; text: string }[];
  totalPages: number;
};

export type PdfExtractionFailure = {
  ok: false;
  fileName: string;
  reason:
    | 'wrong_type'
    | 'too_large'
    | 'too_many_pages'
    | 'unreadable'
    | 'encrypted'
    | 'no_text';
  message: string;
};

export type PdfExtractionResult = PdfExtractionSuccess | PdfExtractionFailure;

type GetDocumentFn = typeof import('pdfjs-dist')['getDocument'];
let getDocument: GetDocumentFn | null = null;

export function validateFile(
  file: File,
  maxBytes: number = PDF_MAX_BYTES,
): PdfExtractionFailure | null {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'wrong_type',
      message: 'That file is not a PDF. Select a PDF syllabus or course outline.',
    };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'too_large',
      message: `That PDF is ${(file.size / (1024 * 1024)).toFixed(1)} MB. The limit is ${maxBytes / (1024 * 1024)} MB — try splitting the document.`,
    };
  }
  return null;
}

/**
 * Extract selectable text page by page. `onProgress` receives stage updates.
 * Must run in a browser (uses pdfjs-dist worker and FileReader/Blob APIs).
 */
export async function extractPdfText(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void,
  shouldCancel?: () => boolean,
): Promise<PdfExtractionResult> {
  const invalid = validateFile(file);
  if (invalid) return invalid;

  try {
    if (!getDocument) {
      // The legacy build avoids unsupported modern JS syntax in Node/jsdom
      // environments; browsers use the standard build.
      const isBrowser = typeof window !== 'undefined' && typeof window.document !== 'undefined';
      const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
      const useLegacy = !isBrowser || isJsdom;
      const pdfjs = useLegacy
        ? await import('pdfjs-dist/legacy/build/pdf.mjs')
        : await import('pdfjs-dist');
      getDocument = pdfjs.getDocument;
    }

    onProgress?.({ stage: 'reading', currentPage: 0, totalPages: 0 });
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await getDocument({ data }).promise;

    if (doc.numPages > PDF_MAX_PAGES) {
      void (doc as unknown as { destroy?: () => void }).destroy?.();
      return {
        ok: false,
        fileName: file.name,
        reason: 'too_many_pages',
        message: `That PDF has ${doc.numPages} pages. The limit is ${PDF_MAX_PAGES} pages.`,
      };
    }

    const pageTexts: { page: number; text: string }[] = [];
    let textfulPages = 0;

    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      if (shouldCancel?.()) {
        void (doc as unknown as { destroy?: () => void }).destroy?.();
        throw new (class extends Error {
          readonly pdfCancelled = true;
          constructor() {
            super('PDF extraction cancelled.');
          }
        })();
      }
      onProgress?.({
        stage: 'pages',
        currentPage: pageNumber,
        totalPages: doc.numPages,
      });
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if ('str' in item) {
          const textItem = item as TextItem;
          if (textItem.str) {
            text += textItem.str;
            if (textItem.hasEOL) text += '\n';
          }
        }
      }
      text = text.trim();
      if (text.length >= MIN_CHARS_PER_TEXTFUL_PAGE) {
        textfulPages++;
      }
      pageTexts.push({ page: pageNumber, text });
      page.cleanup();
    }

    void (doc as unknown as { destroy?: () => void }).destroy?.();

    if (textfulPages === 0) {
      return {
        ok: false,
        fileName: file.name,
        reason: 'no_text',
        message:
          'No selectable text was found in this PDF — it looks like a scanned document. Paste the syllabus text or enter the course manually instead.',
      };
    }

    return {
      ok: true,
      fileName: file.name,
      pageTexts,
      totalPages: doc.numPages,
    };
  } catch (error) {
    if (error instanceof Error && (error as { pdfCancelled?: boolean }).pdfCancelled) {
      return {
        ok: false,
        fileName: file.name,
        reason: 'unreadable',
        message: 'PDF extraction was cancelled.',
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    if (/password/i.test(message)) {
      return {
        ok: false,
        fileName: file.name,
        reason: 'encrypted',
        message: 'This PDF is password-protected and cannot be read.',
      };
    }
    return {
      ok: false,
      fileName: file.name,
      reason: 'unreadable',
      message: 'This PDF could not be read. It may be corrupted. Try pasting the text instead.',
    };
  }
}
