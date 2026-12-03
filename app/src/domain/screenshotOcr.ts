/**
 * Screenshot OCR extraction — browser-side Tesseract.js pipeline.
 *
 * Everything runs locally in the browser (Web Worker + WASM). Images are
 * never uploaded; nothing is sent to Gemini unless the learner separately
 * consents in the existing AI structuring step.
 *
 * Pipeline per directive §5:
 *  1. validate type/size (PNG/JPG/JPEG/WebP, byte + pixel limits)
 *  2. preview generation (object URLs, never persisted)
 *  3. duplicate detection (perceptual hash on downscaled grayscale pixels)
 *  4. rotation (re-encode via canvas) — resizing/cropping deferred to the
 *     browser's native decode+canvas path
 *  5. OCR with a shared, reused worker per import session
 *  6. text + word-level confidence preserved
 *  7. pages combined in the learner's chosen order
 *  8. combined text handed to the existing course-structure extraction
 *
 * OCR output is untrusted text — the downstream extraction service already
 * treats it as data, never as instructions.
 */

import { createWorker, type Worker } from 'tesseract.js';
import { TESSERACT_WORKER_OPTIONS, tesseractWorkerOptions } from '../lib/tesseractRuntime';

export const SCREENSHOT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB per image
export const SCREENSHOT_MAX_PIXELS = 30_000_000; // ~30 MP
export const SCREENSHOT_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const SCREENSHOT_ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export type OcrStage =
  | 'validating'
  | 'preparing'
  | 'recognising'
  | 'combining'
  | 'done';

export interface ScreenshotProgress {
  stage: OcrStage;
  imageIndex: number;
  imageCount: number;
  imageName: string;
  /** 0–100 progress within the current image, when the engine reports it. */
  percent: number | null;
}

export interface OcrImageResult {
  ok: true;
  fileName: string;
  text: string;
  /** Mean word confidence 0–100 for this image. */
  confidence: number;
  /** Word-level tokens with confidence, for uncertainty highlighting. */
  words: { text: string; confidence: number }[];
  previewUrl: string;
}

export interface OcrImageFailure {
  ok: false;
  fileName: string;
  reason:
    | 'unsupported_type'
    | 'too_large'
    | 'too_many_pixels'
    | 'unreadable_image'
    | 'ocr_failed'
    | 'no_text_found';
  message: string;
}

export type OcrOutcome = OcrImageResult | OcrImageFailure;

// ------------------------------------------------------------------ validation

/** MIME + extension + size + pixel-dimension validation (directive §9). */
export async function validateScreenshot(file: File): Promise<OcrImageFailure | null> {
  const nameLower = file.name.toLowerCase();
  const extOk = SCREENSHOT_ACCEPTED_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
  const typeOk = (SCREENSHOT_ACCEPTED_TYPES as readonly string[]).includes(file.type);
  if (!extOk && !typeOk) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'unsupported_type',
      message: 'Only PNG, JPG, JPEG and WebP images are supported.',
    };
  }
  if (file.size > SCREENSHOT_MAX_BYTES) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'too_large',
      message: `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${SCREENSHOT_MAX_BYTES / 1024 / 1024} MB.`,
    };
  }
  // Signature check: PNG/JPEG/WebP magic numbers (defence against spoofed MIME).
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const isPng = header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
  const isJpeg = header[0] === 0xff && header[1] === 0xd8;
  const isWebp = header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  if (!isPng && !isJpeg && !isWebp) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'unsupported_type',
      message: 'That file is not a valid PNG, JPG or WebP image.',
    };
  }
  const dimensions = await imageDimensions(file);
  if (dimensions && dimensions.width * dimensions.height > SCREENSHOT_MAX_PIXELS) {
    return {
      ok: false,
      fileName: file.name,
      reason: 'too_many_pixels',
      message: 'That image is too large (over 30 megapixels).',
    };
  }
  return null;
}

async function imageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ duplicate detection

/** 8×8 grayscale average-hash. Two images with equal hashes are duplicates. */
export async function perceptualHash(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file, { resizeWidth: 8, resizeHeight: 8, resizeQuality: 'low' });
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const data = ctx.getImageData(0, 0, 8, 8).data;
    let gray: number[] = [];
    for (let i = 0; i < 64; i++) {
      gray.push(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
    }
    const mean = gray.reduce((a, b) => a + b, 0) / 64;
    return gray.map((g) => (g >= mean ? '1' : '0')).join('');
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ rotation

/** Rotate an image by quarter-turns and re-encode as PNG (lossless round-trip). */
export async function rotateImage(file: File, quarterTurns: number): Promise<File> {
  const turns = ((quarterTurns % 4) + 4) % 4;
  if (turns === 0) return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const swap = turns % 2 === 1;
  canvas.width = swap ? bitmap.height : bitmap.width;
  canvas.height = swap ? bitmap.width : bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[a-z]+$/i, '') + '.png', { type: 'image/png' });
}

// ------------------------------------------------------------------ OCR engine

/**
 * A reusable OCR worker for one import session. Created lazily, reused for
 * every image, terminated on session end / unmount (directive §2).
 */
export class OcrSession {
  private worker: Worker | null = null;
  private creating: Promise<Worker> | null = null;
  /** Worker-options override (5E.1 §6 tests: node_modules asset paths).
   *  Production passes nothing — self-hosted origin paths apply. */
  private optionsOverride: Record<string, unknown> | undefined;

  constructor(optionsOverride?: Record<string, unknown>) {
    this.optionsOverride = optionsOverride;
  }

  private async ensureWorker(): Promise<Worker> {
    if (this.worker) return this.worker;
    if (!this.creating) {
      // Self-hosted assets only (Phase 5B): worker/core/lang resolve to the
      // deployed origin's /tesseract/ directory — never a CDN. Tests may
      // override the paths via the constructor.
      // An explicit `workerPath: null` in the override removes the browser
      // path entirely — tesseract.js then uses its Node-native worker
      // (5E.1 §6 headless tests). Production keeps the self-hosted paths.
      const opts = { ...tesseractWorkerOptions(), ...this.optionsOverride };
      if (opts.workerPath === null) delete opts.workerPath;
      this.creating = createWorker(
        TESSERACT_WORKER_OPTIONS.language,
        1, // OEM.LSTM_ONLY — default engine mode
        opts,
      );
    }
    this.worker = await this.creating;
    return this.worker;
  }

  async recognize(
    file: File | Buffer,
    onProgress?: (percent: number) => void,
  ): Promise<{ text: string; confidence: number; words: { text: string; confidence: number }[] }> {
    const worker = await this.ensureWorker();
    await worker.setParameters({ preserve_interword_spaces: '1' });
    // Node worker mode (5E.1 §6 tests) takes the raw PNG bytes directly —
    // it cannot read a Blob-backed File stream.
    const input = typeof Buffer !== 'undefined' && Buffer.isBuffer(file)
      ? file
      : file;
    // tesseract.js omits block data unless explicitly requested; the Node
    // worker (tests) needs `blocks: true` or words/confidence stay empty.
    const wantsBlocks = this.optionsOverride?.workerPath === null;
    const { data } = await worker.recognize(input, {}, { text: true, blocks: wantsBlocks || undefined });
    if (onProgress) onProgress(100);
    // tesseract.js v7 nests words under blocks -> paragraphs -> lines.
    const words: { text: string; confidence: number }[] = [];
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            if (typeof word.text === 'string' && word.text.trim().length > 0) {
              words.push({ text: word.text, confidence: word.confidence ?? 0 });
            }
          }
        }
      }
    }
    const mean =
      words.length > 0
        ? Math.round(words.reduce((sum: number, w: { confidence: number }) => sum + w.confidence, 0) / words.length)
        : 0;
    return { text: data.text ?? '', confidence: mean, words };
  }

  /** Terminate the worker — call on unmount or when the import session ends. */
  async terminate(): Promise<void> {
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      this.creating = null;
      await w.terminate();
    }
  }
}

// ------------------------------------------------------------------ pipeline

export interface ScreenshotPipelineResult {
  ok: boolean;
  /** Successful OCR results in the learner's chosen order. */
  results: OcrImageResult[];
  failures: OcrImageFailure[];
  /** Combined text in learner order (blank-line separated pages). */
  combinedText: string;
  /** Low-confidence words across all images, for review warnings. */
  lowConfidenceWords: { fileName: string; text: string; confidence: number }[];
  averageConfidence: number;
}

export const LOW_CONFIDENCE_THRESHOLD = 60;

/**
 * Run OCR over the given files in the learner's chosen order.
 * Files must already be validated + rotated; duplicates must already be
 * removed (the UI layer drives those steps with validateScreenshot and
 * perceptualHash).
 */
export async function runScreenshotOcr(
  files: File[],
  onProgress?: (p: ScreenshotProgress) => void,
  session: OcrSession = new OcrSession(),
): Promise<ScreenshotPipelineResult> {
  const results: OcrImageResult[] = [];
  const failures: OcrImageFailure[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.({ stage: 'recognising', imageIndex: i, imageCount: files.length, imageName: file.name, percent: 0 });
    try {
      const { text, confidence, words } = await session.recognize(file);
      if (text.trim().length === 0) {
        failures.push({
          ok: false,
          fileName: file.name,
          reason: 'no_text_found',
          message: 'No readable text was found in that image.',
        });
        continue;
      }
      results.push({
        ok: true,
        fileName: file.name,
        text,
        confidence,
        words,
        previewUrl: URL.createObjectURL(file),
      });
    } catch (error) {
      failures.push({
        ok: false,
        fileName: file.name,
        reason: 'ocr_failed',
        message: error instanceof Error ? error.message : 'Text recognition failed for that image.',
      });
    }
  }

  onProgress?.({ stage: 'combining', imageIndex: files.length, imageCount: files.length, imageName: '', percent: null });

  const combinedText = results.map((r) => r.text.trim()).join('\n\n');
  const lowConfidenceWords = results.flatMap((r) =>
    r.words
      .filter((w) => w.confidence < LOW_CONFIDENCE_THRESHOLD)
      .map((w) => ({ fileName: r.fileName, text: w.text, confidence: w.confidence })),
  );
  const averageConfidence =
    results.length > 0
      ? Math.round(results.reduce((sum, r) => sum + r.confidence, 0) / results.length)
      : 0;

  onProgress?.({ stage: 'done', imageIndex: files.length, imageCount: files.length, imageName: '', percent: null });

  return { ok: results.length > 0, results, failures, combinedText, lowConfidenceWords, averageConfidence };
}
