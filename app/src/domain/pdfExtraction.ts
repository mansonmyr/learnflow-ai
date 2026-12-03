/**
 * Browser-side PDF selectable-text extraction (SPECIFICATION.md §6.4).
 *
 * The file is processed locally in the browser; the original PDF is never
 * uploaded. Limits are conservative constants. Scanned/image-only PDFs are
 * detected and reported as a fallback case.
 *
 * Error handling: the actual PDF.js failure is classified into a typed
 * reason and surfaced verbatim in development console logs (name, message,
 * stack) — never the document contents.
 */
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

export const PDF_MAX_BYTES = 15 * 1024 * 1024; // 15 MB
export const PDF_MAX_PAGES = 200;
/** A page with fewer characters than this counts as textless. */
export const MIN_CHARS_PER_TEXTFUL_PAGE = 20;

export type PdfFailureReason =
  | 'wrong_type'
  | 'too_large'
  | 'too_many_pages'
  | 'worker'
  | 'import'
  | 'unreadable'
  | 'encrypted'
  | 'unsupported_feature'
  | 'file_read'
  | 'cancelled'
  | 'no_text';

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
  /** 5E.1 §5.1: pages whose selectable text fell below the textfulness
   *  threshold — OCR candidates. Empty for fully-selectable PDFs. */
  pagesWithInsufficientText?: number[];
};

export type PdfExtractionFailure = {
  ok: false;
  fileName: string;
  reason: PdfFailureReason;
  message: string;
};

export type PdfExtractionResult = PdfExtractionSuccess | PdfExtractionFailure;

export class PdfCancelledError extends Error {
  constructor() {
    super('PDF extraction cancelled.');
    this.name = 'PdfCancelledError';
  }
}

type GetDocumentFn = typeof import('pdfjs-dist')['getDocument'];
let getDocument: GetDocumentFn | null = null;
let workerConfigured = false;

/**
 * Configure the PDF.js worker for the current environment.
 *
 * Browsers (Vite): the worker is bundled as an asset via `?url`, so the
 * API build and worker always match versions and the URL resolves under
 * the Vite dev server and in production builds — including Safari, which
 * is stricter about module-worker resolution than Chrome.
 *
 * Node/jsdom (tests): the legacy build runs without a dedicated worker.
 * This is a test-environment strategy only — production never silently
 * falls back to a fake worker.
 */
async function ensurePdfjs(): Promise<GetDocumentFn> {
  const isJsdom =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  const isBrowser =
    typeof window !== 'undefined' && typeof window.document !== 'undefined' && !isJsdom;

  if (isBrowser) {
    const [pdfjs, workerUrl] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.mjs?url'),
    ]);
    if (!workerConfigured) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
      workerConfigured = true;
    }
    return pdfjs.getDocument;
  }

  // Test environment: legacy build, no dedicated worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjs.getDocument;
}

/** Map a PDF.js failure to a typed reason and an accurate user message. */
export function classifyPdfError(
  error: unknown,
  fileName: string,
): PdfExtractionFailure {
  const raw = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : '';

  // Development diagnostics: actual exception details, never document data.
  if (import.meta.env.DEV) {
    console.error(
      '[pdfExtraction] extraction failed:',
      name,
      raw,
      error instanceof Error ? error.stack : '',
    );
  }

  if (error instanceof PdfCancelledError) {
    return {
      ok: false,
      fileName,
      reason: 'cancelled',
      message: 'PDF extraction was cancelled.',
    };
  }

  // Worker loading / configuration problems — distinct from corrupt files.
  if (
    /worker/i.test(raw) ||
    /Setting up fake worker/i.test(raw) ||
    /No PDFJSWorker/i.test(raw) ||
    name === 'WorkerError' ||
    name === 'WorkerLoadingError'
  ) {
    return {
      ok: false,
      fileName,
      reason: 'worker',
      message:
        'The PDF engine could not start in this browser. This is an application setup problem, not a problem with your file — please report it.',
    };
  }

  // Dynamic import failures (module resolution, network on first load).
  if (
    /Failed to fetch dynamically imported module|Cannot find module|error loading dynamically imported/i.test(raw)
  ) {
    return {
      ok: false,
      fileName,
      reason: 'import',
      message:
        'The PDF engine could not be loaded. Check your connection and reload the page — this is not a problem with your file.',
    };
  }

  if (/password/i.test(raw) || name === 'PasswordException') {
    return {
      ok: false,
      fileName,
      reason: 'encrypted',
      message: 'This PDF is password-protected and cannot be read.',
    };
  }

  if (/InvalidPDF|invalid pdf|corrupt/i.test(raw) || name === 'InvalidPDFException') {
    return {
      ok: false,
      fileName,
      reason: 'unreadable',
      message: 'This PDF could not be read. It may be corrupted. Try pasting the text instead.',
    };
  }

  if (/feature|unsupported|not supported/i.test(raw) || name === 'UnknownErrorException') {
    return {
      ok: false,
      fileName,
      reason: 'unsupported_feature',
      message:
        'This PDF uses features the reader cannot process. Try pasting the text instead.',
    };
  }

  if (
    /read|blob|arraybuffer|FileReader/i.test(raw) &&
    !/InvalidPDF/i.test(raw)
  ) {
    return {
      ok: false,
      fileName,
      reason: 'file_read',
      message: 'The file could not be read from your device. Try selecting it again.',
    };
  }

  return {
    ok: false,
    fileName,
    reason: 'unreadable',
    message: 'This PDF could not be read. It may be corrupted. Try pasting the text instead.',
  };
}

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
 * Extract selectable text page by page. `onProgress` receives stage updates;
 * `shouldCancel` is polled before each page.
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
      getDocument = await ensurePdfjs();
    }

    onProgress?.({ stage: 'reading', currentPage: 0, totalPages: 0 });

    let data: Uint8Array;
    try {
      data = new Uint8Array(await file.arrayBuffer());
    } catch (readError) {
      return classifyPdfError(readError, file.name);
    }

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
        throw new PdfCancelledError();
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
      pagesWithInsufficientText: pageTexts
        .filter((p) => p.text.trim().length < MIN_CHARS_PER_TEXTFUL_PAGE)
        .map((p) => p.page),
    };
  } catch (error) {
    return classifyPdfError(error, file.name);
  }
}
