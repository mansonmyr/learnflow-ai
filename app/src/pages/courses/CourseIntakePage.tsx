import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { checkUrlPolicy, type UrlPolicyResult } from '../../domain/urlPolicy';
import { extractPdfText, type PdfExtractionResult } from '../../domain/pdfExtraction';
import { importGitHubRepository, isGitHubRepoUrl } from '../../domain/githubImporter';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { ScreenshotImportStage, type ScreenshotImportResult } from './ScreenshotImportStage';
import { ForageSimulationWizard } from './ForageSimulationWizard';

type IntakeMethod = 'choose' | 'manual' | 'paste' | 'pdf' | 'url' | 'github' | 'screenshot' | 'forage';

export default function CourseIntakePage() {
  const navigate = useNavigate();
  const [method, setMethod] = useState<IntakeMethod>('choose');
  const [otherOpen, setOtherOpen] = useState(false);

  // Shared state between intake steps.
  const [pastedText, setPastedText] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlPolicy, setUrlPolicy] = useState<UrlPolicyResult | null>(null);
  const [githubUrl, setGithubUrl] = useState('');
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
    const result = await extractPdfText(file, (p) =>
      setPdfProgress(
        p.stage === 'reading'
          ? 'Reading the PDF…'
          : `Extracting text — page ${p.currentPage} of ${p.totalPages}…`,
      ),
    );
    setPdfResult(result);
    setPdfBusy(false);
    if (result.ok) {
      const allText = result.pageTexts.map((p) => p.text).join('\n\n');
      sessionStorage.setItem('learnflow-intake-text', allText);
      sessionStorage.setItem('learnflow-intake-doc-name', result.fileName);
      sessionStorage.setItem(
        'learnflow-intake-pages',
        JSON.stringify(result.pageTexts.map((p) => p.page)),
      );
      startEditor(new URLSearchParams({ source: 'pdf' }));
    }
  };

  const handleUrlCheck = () => {
    const trimmed = urlInput.trim();
    if (trimmed.length === 0) return;
    if (isGitHubRepoUrl(trimmed)) {
      setGithubUrl(trimmed);
      setMethod('github');
      return;
    }
    setUrlPolicy(checkUrlPolicy(trimmed));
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
              <h2>Save a course link</h2>
              <p className="muted">Keep a course URL as a reference. LearnFlow checks it locally first.</p>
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
            PDF is never uploaded. Selectable-text PDFs up to 15 MB and 100 pages.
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

      {method === 'url' && (
        <div className="card solid-surface">
          <h2>Save a course link</h2>
          <p className="muted">
            LearnFlow checks the address locally before doing anything with it, and does not
            automatically fetch course pages in this version.
          </p>
          <div className="field">
            <label htmlFor="course-url">Course URL</label>
            <input
              id="course-url"
              type="url"
              placeholder="https://…"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setUrlPolicy(null);
              }}
            />
          </div>
          <div className="intake-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMethod('choose')}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={urlInput.trim().length === 0}
              onClick={handleUrlCheck}
            >
              Check link
            </button>
          </div>

          {urlPolicy && (
            <div className={`state ${urlPolicy.status === 'invalid_url' ? 'state-error' : 'state-notice'}`} role="status">
              <p>{urlPolicy.message}</p>
              {urlPolicy.normalizedUrl && (
                <div className="intake-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      sessionStorage.setItem('learnflow-intake-url', urlPolicy.normalizedUrl!);
                      startEditor(new URLSearchParams({ source: 'url_reference' }));
                    }}
                  >
                    Save as reference & continue
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setMethod('paste')}
                  >
                    Paste text instead
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setMethod('manual')}
                  >
                    Enter manually
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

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
