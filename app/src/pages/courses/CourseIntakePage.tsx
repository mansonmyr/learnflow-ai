import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { PDF_MAX_BYTES, PDF_MAX_PAGES, type PdfExtractionResult, type PdfFailureReason } from '../../domain/pdfExtraction';
import { importPdfWithOcrRecovery } from '../../domain/pdfOcr';
import { importGitHubRepository } from '../../domain/githubImporter';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { ScreenshotImportStage, type ScreenshotImportResult } from './ScreenshotImportStage';
import { ForageSimulationWizard } from './ForageSimulationWizard';
import { CourseLinkIntake } from './CourseLinkIntake';

type IntakeMethod = 'choose' | 'manual' | 'paste' | 'pdf' | 'url' | 'github' | 'screenshot' | 'forage';

export default function CourseIntakePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [method, setMethod] = useState<IntakeMethod>(() =>
    searchParams.get('method') === 'github' ? 'github' : 'choose',
  );
  const prefillGithubUrl = searchParams.get('method') === 'github' ? sessionStorage.getItem('learnflow-intake-github-prefill') ?? '' : '';

  // React to query-param method changes (e.g. Course Link → GitHub handoff)
  // even when the component stays mounted on the same route.
  useEffect(() => {
    const m = searchParams.get('method');
    if (m === 'github') {
      setMethod('github');
      setOtherOpen(false);
    }
  }, [searchParams]);
  const [otherOpen, setOtherOpen] = useState(false);

  // Shared state between intake steps.
  const [pastedText, setPastedText] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');
  const [githubUrl, setGithubUrl] = useState(prefillGithubUrl);
  const [githubBranch, setGithubBranch] = useState('');
  const [githubBusy, setGithubBusy] = useState(false);
  const [githubStage, setGithubStage] = useState('');
  const [githubError, setGithubError] = useState<string | null>(null);

  const startEditor = (params: URLSearchParams) => {
    navigate(`/courses/new/wizard?${params.toString()}`);
  };

  const handlePasteContinue = () => {
    if (pastedText.trim().length === 0) return;
    sessionStorage.setItem('learnflow-intake-text', pastedText.trim());
    startEditor(new URLSearchParams({ source: 'pasted_text' }));
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setPdfBusy(true);
    setPdfResult(null);
    // Phase 5E.1 §5.3: unified PDF pipeline — scanned pages in a mixed PDF
    // get local OCR recovery here too, same as the wizard route.
    const outcome = await importPdfWithOcrRecovery(file, (message) =>
      setPdfProgress(message),
    );
    setPdfBusy(false);
    if (outcome.ok) {
      setPdfResult({
        ok: true,
        fileName: outcome.fileName,
        pageTexts: outcome.pageTexts,
        totalPages: outcome.totalPages,
      });
      const allText = outcome.pageTexts.map((p) => p.text).join('\n\n');
      sessionStorage.setItem('learnflow-intake-text', allText);
      sessionStorage.setItem('learnflow-intake-doc-name', outcome.fileName);
      sessionStorage.setItem(
        'learnflow-intake-pages',
        JSON.stringify(outcome.pageTexts.map((p) => p.page)),
      );
      startEditor(new URLSearchParams({ source: 'pdf' }));
    } else if (outcome.cancelled) {
      setPdfResult(null);
    } else {
      setPdfResult({
        ok: false,
        fileName: outcome.fileName,
        reason: outcome.reason === 'cancelled' ? 'no_text' : (outcome.reason as PdfFailureReason),
        message: outcome.message,
      });
    }
  };

  const handleGitHubImport = async () => {
    const trimmed = githubUrl.trim();
    if (!trimmed || githubBusy) return;
    setGithubBusy(true);
    setGithubError(null);
    setGithubStage('Connecting to GitHub…');
    try {
      const draft = await importGitHubRepository(trimmed, {
        branch: githubBranch.trim() || undefined,
        onStage: (s) => setGithubStage(s),
      });
      sessionStorage.setItem('learnflow-intake-github-draft', JSON.stringify(draft));
      startEditor(new URLSearchParams({ source: 'github' }));
    } catch (err) {
      setGithubError(
        err instanceof Error ? err.message : 'GitHub repository import failed.',
      );
    } finally {
      setGithubBusy(false);
      setGithubStage('');
    }
  };

  return (
    <section className="page">
      <header className="page-header">
        <h1>Add a course</h1>
        <p>Choose how you'd like to bring the course information into LearnFlow.</p>
      </header>

      {method === 'choose' && (
        <>
        <div className="intake-grid">
          <button type="button" className="intake-option glass-surface" onClick={() => setMethod('manual')}>
            <span className="intake-icon" aria-hidden="true">✎</span>
            <h2>Enter manually</h2>
            <p className="muted">Type the course details, modules and tasks yourself.</p>
          </button>
          <button type="button" className="intake-option glass-surface" onClick={() => setMethod('paste')}>
            <span className="intake-icon" aria-hidden="true">⎘</span>
            <h2>Paste syllabus text</h2>
            <p className="muted">Paste a course outline or syllabus you're allowed to process.</p>
          </button>
          <button type="button" className="intake-option glass-surface" onClick={() => setMethod('pdf')}>
            <span className="intake-icon" aria-hidden="true">⌁</span>
            <h2>Import a PDF</h2>
            <p className="muted">Select a PDF outline; text is extracted in your browser.</p>
          </button>
          <button type="button" className="intake-option glass-surface" onClick={() => setMethod('screenshot')}>
            <span className="intake-icon" aria-hidden="true">◱</span>
            <h2>Upload screenshots</h2>
            <p className="muted">Extract course text from screenshots with on-device OCR.</p>
          </button>
          <button
            type="button"
            className="intake-option glass-surface"
            onClick={() => setOtherOpen((o) => !o)}
            aria-expanded={otherOpen}
          >
            <span className="intake-icon" aria-hidden="true">⋯</span>
            <h2>Other Import</h2>
            <p className="muted">Course link, GitHub repository, or Forage simulation.</p>
          </button>
        </div>
        {otherOpen && (
          <div className="intake-grid intake-subgroup" role="group" aria-label="Other import methods">
            <button type="button" className="intake-option glass-surface" onClick={() => setMethod('url')}>
              <span className="intake-icon" aria-hidden="true">⇗</span>
              <h2>Course Link</h2>
              <p className="muted">Retrieve a course page and extract its details with the authorised reader.</p>
            </button>
            <button type="button" className="intake-option glass-surface" onClick={() => setMethod('github')}>
              <span className="intake-icon" aria-hidden="true">⌥</span>
              <h2>Import from GitHub</h2>
              <p className="muted">Import modules &amp; lessons from a public GitHub learning repository.</p>
            </button>
            <button type="button" className="intake-option glass-surface" onClick={() => setMethod('forage')}>
              <span className="intake-icon" aria-hidden="true">✔</span>
              <h2>Add a Forage Simulation</h2>
              <p className="muted">Plan an external job simulation with your own manual tasks.</p>
            </button>
          </div>
        )}
        </>
      )}

      {method === 'manual' && (
        <ManualEntry onStart={() => startEditor(new URLSearchParams({ source: 'manual' }))} />
      )}

      {method === 'paste' && (
        <div className="card solid-surface">
          <h2>Paste course text</h2>
          <p className="muted">
            Only paste material you have the right to process — for example, a syllabus you
            wrote, an open course outline, or content you're licensed to use.
          </p>
          <textarea
            className="paste-area"
            rows={12}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder={'Module 1: Introduction\nLesson 1.1: Overview (30 minutes)\n…'}
            aria-label="Course text to paste"
          />
          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMethod('choose')}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pastedText.trim().length === 0}
              onClick={handlePasteContinue}
            >
              Continue to review
            </button>
          </div>
        </div>
      )}

      {method === 'pdf' && (
        <div className="card solid-surface">
          <h2>Import a PDF outline</h2>
          <p className="muted">
            The file stays on your device — text is extracted locally in the browser and the
            PDF is never uploaded. Selectable-text PDFs up to {Math.round(PDF_MAX_BYTES / (1024 * 1024))} MB and {PDF_MAX_PAGES} pages.
          </p>
          <label className="file-drop">
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => handleFile(e.target.files?.[0])}
              disabled={pdfBusy}
            />
            <span>{pdfBusy ? pdfProgress : 'Choose a PDF file…'}</span>
          </label>

          {pdfBusy && (
            <div className="state" role="status" aria-live="polite">
              {pdfProgress}
            </div>
          )}

          {pdfResult && !pdfResult.ok && (
            <ErrorMessage
              title="PDF could not be used"
              message={pdfResult.message}
              onRetry={() => setPdfResult(null)}
            />
          )}

          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMethod('choose')}>
              Back
            </button>
          </div>
        </div>
      )}

      {method === 'screenshot' && (
        <div className="card solid-surface">
          <h2>Upload screenshots</h2>
          <p className="muted">
            Recognised on your device only — images are never uploaded. After
            extraction, continue into the course wizard to review and edit the
            recognised structure.
          </p>
          <ScreenshotImportStage
            onExtracted={(result: ScreenshotImportResult) => {
              sessionStorage.setItem('learnflow-intake-text', result.combinedText);
              sessionStorage.setItem('learnflow-intake-doc-name', result.fileNames.join(', ').slice(0, 200));
              sessionStorage.setItem('learnflow-intake-ocr-confidence', String(result.averageConfidence));
              startEditor(new URLSearchParams({ source: 'pdf' }));
            }}
          />
        </div>
      )}

      {method === 'forage' && <ForageSimulationWizard />}

      {method === 'url' && <CourseLinkIntake />}

      {method === 'github' && (
        <div className="card solid-surface">
          <h2>Import from a public GitHub repository</h2>
          <p className="muted">
            Uses the official GitHub REST API without requiring a token. Extracts modules, lessons,
            source links, commit SHA, and licence metadata for you to review before saving.
          </p>
          <div className="field">
            <label htmlFor="github-url">GitHub repository URL</label>
            <input
              id="github-url"
              type="url"
              placeholder="https://github.com/huggingface/mcp-course"
              value={githubUrl}
              onChange={(e) => {
                setGithubUrl(e.target.value);
                setGithubError(null);
              }}
              disabled={githubBusy}
            />
          </div>
          <div className="field">
            <label htmlFor="github-branch">Branch (optional — defaults to repository default branch)</label>
            <input
              id="github-branch"
              type="text"
              placeholder="main"
              value={githubBranch}
              onChange={(e) => setGithubBranch(e.target.value)}
              disabled={githubBusy}
            />
          </div>
          {githubBusy && (
            <div className="state" role="status" aria-live="polite">
              {githubStage || 'Importing repository…'}
            </div>
          )}
          {githubError && (
            <ErrorMessage
              title="GitHub import could not complete"
              message={githubError}
              onRetry={() => setGithubError(null)}
            />
          )}
          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMethod('choose')} disabled={githubBusy}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={githubUrl.trim().length === 0 || githubBusy}
              onClick={handleGitHubImport}
            >
              {githubBusy ? 'Importing…' : 'Import repository'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function ManualEntry({ onStart }: { onStart: () => void }) {
  return (
    <div className="card solid-surface">
      <h2>Enter the course manually</h2>
      <p className="muted">
        You'll fill in the course title, modules and tasks on the next screen. Every field
        except the title is optional — unknown details can stay blank.
      </p>
      <div className="intake-actions">
        <button type="button" className="btn btn-ghost" onClick={() => history.back()}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onStart}>
          Start entering the course
        </button>
      </div>
    </div>
  );
}
