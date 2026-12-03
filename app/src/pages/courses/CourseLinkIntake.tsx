/**
 * Course Link intake — retrieves the submitted course page through the
 * Firecrawl-backed server reader (read-course-page) with full SSRF +
 * provider-policy gating, then hands the result to the wizard.
 *
 * Success → editable draft handoff (title/description + syllabus outline
 * via sessionStorage, same channel as screenshot/PDF intake).
 * Failure → honest reason + save-as-reference and manual fallbacks.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { checkUrlPolicy } from '../../domain/urlPolicy';
import { isSafePublicUrl } from '../../services/courseUrlReader';
import { isGitHubRepoUrl } from '../../domain/githubImporter';
import { readCoursePage } from '../../services/courseUrlReader';
import { ErrorMessage } from '../../components/ui/ErrorMessage';

export function CourseLinkIntake() {
  const navigate = useNavigate();
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [reader, setReader] = useState<Awaited<ReturnType<typeof readCoursePage>> | null>(null);
  const [result, setResult] = useState<{
    title: string | null;
    description: string | null;
    modules: string[];
    lessons: string[];
    syllabusFound: boolean;
    url: string;
    provider: string | null;
  } | null>(null);
  const [policyMessage, setPolicyMessage] = useState<string | null>(null);

  const handleRetrieve = async () => {
    const trimmed = urlInput.trim();
    if (trimmed.length === 0 || busy) return;

    // GitHub links route to the dedicated importer with the URL pre-filled.
    if (isGitHubRepoUrl(trimmed)) {
      sessionStorage.setItem('learnflow-intake-github-prefill', trimmed);
      navigate('/courses/new?method=github');
      return;
    }

    // Local policy + safety pre-checks (mirror the wizard stage).
    const policy = checkUrlPolicy(trimmed);
    if (policy.status === 'invalid_url') {
      setError({ title: 'Invalid link', message: 'Please enter a valid course URL.' });
      return;
    }
    const safety = isSafePublicUrl(policy.normalizedUrl ?? trimmed);
    if (!safety.safe || !safety.url) {
      setError({
        title: 'Unsafe address',
        message:
          safety.reason === 'private' || safety.reason === 'credentials'
            ? 'That address points at a private or unsafe location and cannot be read.'
            : 'Please enter a valid http(s) course URL.',
      });
      return;
    }
    // Restricted provider: keep the reference + manual fallbacks honestly.
    if (policy.status === 'policy_restricted') {
      setPolicyMessage(policy.message);
      setResult(null);
      setError(null);
      return;
    }

    setError(null);
    setPolicyMessage(null);
    setBusy(true);
    setStage('Validating course link…');
    try {
      const reader = await readCoursePage(safety.url.toString(), (s) => setStage(s));
      if (reader.ok) {
        setReader(reader);
        setResult({
          title: reader.metadata.title,
          description: reader.metadata.description,
          modules: reader.metadata.modules,
          lessons: reader.metadata.lessons,
          syllabusFound: reader.syllabusFound,
          url: reader.metadata.url,
          provider: reader.metadata.provider,
        });
        setStage(null);
      } else {
        // policy_restricted keeps the link + manual fallbacks; other
        // failures surface the server's honest reason.
        setError({ title: 'Could not read the course page', message: reader.message });
        if (reader.status === 'retrieval_prohibited') {
          setPolicyMessage(reader.message);
        }
      }
    } catch {
      setError({
        title: 'Retrieval failed',
        message: 'LearnFlow could not read that page right now. You can save the link and enter the details manually.',
      });
    } finally {
      setBusy(false);
      setStage(null);
    }
  };

  const handoffToWizard = (withText: boolean) => {
    if (!result) return;
    sessionStorage.setItem('learnflow-intake-url', result.url);
    if (withText) {
      const text = [
        result.title ?? '',
        result.description ?? '',
        ...result.modules.map((m) => `Module: ${m}`),
        ...result.lessons.map((l) => `Lesson: ${l}`),
      ].join('\n');
      sessionStorage.setItem('learnflow-intake-text', text);
      sessionStorage.setItem('learnflow-intake-doc-name', `Course page: ${result.url}`);
    }
    // Phase 5E.1 §2/§5: carry the FULL reader result so the wizard can
    // auto-populate identity fields + metadata + outline without a second
    // retrieval. (Previously this handoff dropped everything except the
    // URL, so the wizard form arrived empty.)
    if (reader && reader.ok) {
      sessionStorage.setItem('learnflow-intake-url-metadata', JSON.stringify({
        title: reader.metadata.title,
        description: reader.metadata.description,
        language: reader.metadata.language,
        provider: reader.metadata.provider,
        institution: reader.metadata.institution,
        retrievalMethod: reader.metadata.retrievalMethod,
        retrievedAt: reader.metadata.retrievedAt,
        draftOutline: reader.metadata.draftOutline,
        courseMetadata: reader.metadata.courseMetadata,
        additionalMetadata: reader.metadata.additionalMetadata,
      }));
    }
    // Wizard hydrates via ?source= param + sessionStorage (same channel as
    // screenshot/PDF intake).
    navigate('/courses/new/wizard?source=url_reference');
  };

  return (
    <div className="card solid-surface">
      <h2>Course Link</h2>
      <p className="muted">
        Paste a course URL and LearnFlow retrieves the page through its
        authorised reader — title, description and any visible syllabus are
        extracted for your review. Sites that block automated reading are
        reported honestly; you can always save the link and enter details
        yourself.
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
            setError(null);
            setPolicyMessage(null);
            setResult(null);
            setReader(null);
          }}
          disabled={busy}
        />
      </div>
      <div className="intake-actions">
        <button type="button" className="btn btn-ghost" onClick={() => window.history.back()}>
          Back
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={urlInput.trim().length === 0 || busy}
          onClick={() => void handleRetrieve()}
        >
          {busy ? 'Reading course page…' : 'Read course page'}
        </button>
      </div>

      {busy && stage && (
        <div className="state" role="status" aria-live="polite">
          <p>{stage}</p>
        </div>
      )}

      {error && (
        <ErrorMessage
          title={error.title}
          message={error.message}
          onRetry={() => setError(null)}
        />
      )}

      {policyMessage && (
        <div className="state state-notice" role="status">
          <p>{policyMessage}</p>
          <div className="intake-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                sessionStorage.setItem('learnflow-intake-url', urlInput.trim());
                window.location.href = '/courses/new/wizard?source=url_reference';
              }}
            >
              Save as reference & continue
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/courses/new/wizard?source=pasted_text')}>
              Paste text instead
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/courses/new/wizard?source=manual')}>
              Enter manually
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="state state-notice" role="status">
          <p>
            <strong>Course page read.</strong>{' '}
            {result.syllabusFound
              ? 'A syllabus outline was extracted — review it in the wizard.'
              : 'Title and description were extracted, but no syllabus outline was found on the page.'}
          </p>
          <p className="muted">
            Source: {result.url}
            {result.provider ? ` · ${result.provider}` : ''}
          </p>
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" onClick={() => handoffToWizard(true)}>
              Review extracted content →
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => handoffToWizard(false)}>
              Save link only →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
