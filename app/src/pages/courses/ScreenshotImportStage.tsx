/**
 * Screenshot Import stage — multiple image upload with drag & drop,
 * thumbnails, reordering, rotation, removal, duplicate detection and
 * local OCR (Tesseract.js) with progress. Nothing leaves the browser.
 */

import { useEffect, useRef, useState } from 'react';

import {
  OcrSession,
  runScreenshotOcr,
  validateScreenshot,
  perceptualHash,
  rotateImage,
  type ScreenshotProgress,
} from '../../domain/screenshotOcr';

export interface ScreenshotImportResult {
  combinedText: string;
  averageConfidence: number;
  lowConfidenceCount: number;
  fileNames: string[];
  failures: { fileName: string; message: string }[];
}

interface ShotItem {
  id: string;
  file: File;
  previewUrl: string;
  quarterTurns: number;
}

export function ScreenshotImportStage({
  onExtracted,
  onBusyChange,
}: {
  onExtracted: (result: ScreenshotImportResult) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [shots, setShots] = useState<ShotItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ScreenshotProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validationMessages, setValidationMessages] = useState<string[]>([]);

  const sessionRef = useRef<OcrSession | null>(null);
  const dragIndex = useRef<number | null>(null);

  // Terminate the OCR worker when the stage unmounts (directive §2).
  useEffect(() => {
    return () => {
      void sessionRef.current?.terminate();
      sessionRef.current = null;
    };
  }, []);

  const addFiles = async (fileList: FileList | File[]) => {
    const messages: string[] = [];
    const newItems: ShotItem[] = [];
    const newHashes: string[] = [];
    const dupIds: string[] = [];

    for (const file of Array.from(fileList)) {
      const invalid = await validateScreenshot(file);
      if (invalid) {
        messages.push(`${file.name}: ${invalid.message}`);
        continue;
      }
      const hash = await perceptualHash(file);
      const existingHashes = await Promise.all(
        [...shots, ...newItems].map((s) => perceptualHash(s.file)),
      );
      if (hash && existingHashes.filter(Boolean).includes(hash)) {
        dupIds.push(file.name);
        messages.push(`${file.name}: duplicate of an image already added — skipped.`);
        continue;
      }
      if (hash) newHashes.push(hash);
      newItems.push({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        quarterTurns: 0,
      });
    }

    setValidationMessages((prev) => [...prev, ...messages]);
    if (newItems.length > 0) setShots((prev) => [...prev, ...newItems]);
  };

  const removeShot = (id: string) => {
    setShots((prev) => {
      const item = prev.find((s) => s.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
  };

  const moveShot = (from: number, to: number) => {
    setShots((prev) => {
      if (to < 0 || to >= prev.length || from === to) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const rotateShot = async (id: string) => {
    setShots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, quarterTurns: (s.quarterTurns + 1) % 4 } : s)),
    );
  };

  const handleExtract = async () => {
    if (shots.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    onBusyChange?.(true);
    setProgress({ stage: 'preparing', imageIndex: 0, imageCount: shots.length, imageName: '', percent: null });

    try {
      sessionRef.current = new OcrSession();
      // Apply pending rotations first — OCR sees the rotated files.
      const rotated: File[] = [];
      for (const shot of shots) {
        rotated.push(await rotateImage(shot.file, shot.quarterTurns));
      }
      const result = await runScreenshotOcr(
        rotated,
        (p) => setProgress(p),
        sessionRef.current,
      );
      await sessionRef.current.terminate();
      sessionRef.current = null;

      if (!result.ok) {
        setError(
          result.failures.length > 0
            ? result.failures.map((f) => `${f.fileName}: ${f.message}`).join(' ')
            : 'No readable text was found in the selected images.',
        );
        return;
      }
      onExtracted({
        combinedText: result.combinedText,
        averageConfidence: result.averageConfidence,
        lowConfidenceCount: result.lowConfidenceWords.length,
        fileNames: result.results.map((r) => r.fileName),
        failures: result.failures.map((f) => ({ fileName: f.fileName, message: f.message })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Screenshot extraction failed.');
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      setProgress(null);
    }
  };

  return (
    <div className="source-panel">
      <p className="muted">
        Screenshots are processed on your device only — images are never
        uploaded. Add course screenshots in curriculum order; you can reorder
        before extracting. PNG, JPG and WebP up to 10 MB each.
      </p>

      <label className="file-drop">
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
          disabled={busy}
        />
        <span>Add screenshots…</span>
      </label>

      {validationMessages.length > 0 && (
        <div className="state state-notice" role="status">
          {validationMessages.map((m, i) => (
            <p key={i} className="muted">{m}</p>
          ))}
        </div>
      )}

      {shots.length > 0 && (
        <ol className="screenshot-list" aria-label="Screenshots in extraction order">
          {shots.map((shot, index) => (
            <li
              key={shot.id}
              draggable
              onDragStart={() => (dragIndex.current = index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex.current !== null) moveShot(dragIndex.current, index);
                dragIndex.current = null;
              }}
            >
              <img src={shot.previewUrl} alt={`Screenshot ${index + 1} preview`} width={96} />
              <span className="muted">#{index + 1} · {shot.file.name}</span>
              <span className="wizard-inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => moveShot(index, index - 1)} disabled={index === 0 || busy}>↑</button>
                <button type="button" className="btn btn-ghost" onClick={() => moveShot(index, index + 1)} disabled={index === shots.length - 1 || busy}>↓</button>
                <button type="button" className="btn btn-secondary" onClick={() => void rotateShot(shot.id)} disabled={busy}>Rotate</button>
                <button type="button" className="btn btn-ghost" onClick={() => removeShot(shot.id)} disabled={busy}>Remove</button>
              </span>
            </li>
          ))}
        </ol>
      )}

      {busy && progress && (
        <div className="state" role="status" aria-live="polite">
          <p>
            {progress.stage === 'recognising'
              ? `Recognising text ${progress.imageIndex + 1} of ${progress.imageCount}: ${progress.imageName}`
              : progress.stage === 'combining'
                ? 'Combining recognised pages…'
                : 'Preparing images…'}
          </p>
          <p className="muted">Running locally in your browser — no estimate.</p>
        </div>
      )}

      {error && (
        <div className="state state-notice" role="alert">
          <p>{error}</p>
        </div>
      )}

      <div className="wizard-inline-actions">
        <button type="button" className="btn btn-primary" onClick={() => void handleExtract()} disabled={busy || shots.length === 0}>
          {busy ? 'Extracting…' : 'Extract text from screenshots'}
        </button>
      </div>
    </div>
  );
}
