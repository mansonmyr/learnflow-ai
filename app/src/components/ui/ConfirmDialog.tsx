import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Glass confirmation modal (Pearl White Liquid Glass).
 * Blocks accidental destructive actions; disables the confirm button while
 * processing to prevent duplicate submissions.
 */
type ConfirmDialogProps = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
};

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  busy = false,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [wasBusy, setWasBusy] = useState(false);

  // Focus the dialog on open; return focus is handled by unmount.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  // Escape cancels (unless a submission is in flight).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  // Track busy transitions so the dialog never closes mid-processing.
  useEffect(() => {
    if (busy) setWasBusy(true);
  }, [busy]);

  return (
    <div className="dialog-overlay" role="presentation" onClick={() => !busy && onCancel()}>
      <div
        ref={dialogRef}
        className="glass-modal dialog-box"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title">{title}</h2>
        <div className="dialog-body">{children}</div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={busy || wasBusy}
          >
            {busy ? 'Deleting…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
