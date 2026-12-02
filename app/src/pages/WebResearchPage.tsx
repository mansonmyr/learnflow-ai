/**
 * Web Research page — natural-language research entry point.
 *
 * Flow: question → AI-orchestrated search/retrieval (server-gated) →
 * evidence-linked answer with clickable citations → optional course
 * candidates → "Import" hands a CourseDraft to the existing wizard.
 * The planner is never touched here.
 */

import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { ErrorMessage } from '../components/ui/ErrorMessage';
import {
  runWebResearch,
  MAX_TOOL_ROUNDS,
  type ResearchGeminiModel,
} from '../services/webResearchOrchestrator';
import type { ResearchAnswer, ResearchCourseCandidate } from '../domain/webResearchDomain';
import { candidateToDraft } from '../domain/researchToDraft';
import { checkAiAvailability } from '../services/courseExtractionService';
import { getFirebaseServices } from '../lib/firebase';

type ResearchPhase = 'idle' | 'running' | 'done' | 'error';

export default function WebResearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [phase, setPhase] = useState<ResearchPhase>('idle');
  const [progress, setProgress] = useState('');
  const [answer, setAnswer] = useState<ResearchAnswer | null>(null);
  const [candidates, setCandidates] = useState<ResearchCourseCandidate[]>([]);
  const [toolCalls, setToolCalls] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  const aiAvailable = useMemo(() => checkAiAvailability().available, []);
  const canRun = Boolean(user) && aiAvailable && question.trim().length >= 4 && !runningRef.current;

  const handleRun = async () => {
    if (!canRun || runningRef.current) return;
    runningRef.current = true;
    setPhase('running');
    setError(null);
    setAnswer(null);
    setCandidates([]);
    setProgress('Starting research…');

    try {
      const { getAI, getGenerativeModel } = await import('firebase/ai');
      const { app } = getFirebaseServices();
      const ai = getAI(app);
      const model = getGenerativeModel(ai, { model: 'gemini-3.8-flash' }) as unknown as ResearchGeminiModel;

      setProgress('Searching and retrieving — this can take up to a minute…');
      const result = await runWebResearch(question.trim(), model);
      setAnswer(result.answer);
      setCandidates(result.candidates);
      setToolCalls(result.toolCallsMade);
      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The research failed. Try again.');
      setPhase('error');
    } finally {
      runningRef.current = false;
    }
  };

  const handleImport = (candidate: ResearchCourseCandidate) => {
    const draft = candidateToDraft(candidate);
    sessionStorage.setItem('learnflow-intake-research-draft', JSON.stringify(draft));
    navigate('/courses/new/wizard?source=manual&research=1');
  };

  return (
    <section className="page">
      <header className="page-header">
        <h1>Web Research</h1>
        <p>
          Ask about courses or learning resources. LearnFlow searches permitted
          public sources, retrieves selected pages, and cites where every
          finding comes from.
        </p>
      </header>

      {!aiAvailable && (
        <div className="state state-notice" role="status">
          <p>
            AI research is not available in this environment. You can still use
            the course wizard's manual, paste, PDF, link and GitHub imports.
          </p>
        </div>
      )}

      <div className="card solid-surface">
        <label htmlFor="research-question" className="field-label">Research question</label>
        <input
          id="research-question"
          type="text"
          placeholder='e.g. "Find a beginner-friendly course on machine learning"'
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={400}
          disabled={phase === 'running'}
        />
        <div className="wizard-inline-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canRun}
            onClick={handleRun}
          >
            {phase === 'running' ? 'Researching…' : 'Research'}
          </button>
        </div>
        {phase === 'running' && (
          <div className="state" role="status" aria-live="polite">
            <p>{progress}</p>
            <p className="muted">Up to {MAX_TOOL_ROUNDS} search/retrieval steps. No estimate.</p>
          </div>
        )}
      </div>

      {error && <ErrorMessage title="Research failed" message={error} onRetry={() => setPhase('idle')} />}

      {answer && (
        <div className="card solid-surface">
          <h2>Answer</h2>
          <p>{answer.answer}</p>

          <h3>Key findings</h3>
          <ul className="task-view-list">
            {answer.findings.map((f, i) => (
              <li key={i}>
                <span>{f.text}</span>
                <span className="wizard-inline-actions">
                  {f.sourceIndexes.map((idx) => (
                    <a key={idx} href={answer.sources[idx]?.url} target="_blank" rel="noreferrer" className="chip">
                      [{idx + 1}] {answer.sources[idx]?.domain}
                    </a>
                  ))}
                  {f.interpretation && <span className="chip">LearnFlow interpretation</span>}
                  {!f.interpretation && f.sourceIndexes.length === 0 && (
                    <span className="chip">Unattributed</span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          <h3>Sources</h3>
          <ul className="task-view-list">
            {answer.sources.map((s) => (
              <li key={s.index}>
                <span>
                  <a href={s.url} target="_blank" rel="noreferrer">{s.title ?? s.url}</a>
                  <span className="muted"> · {s.domain} · {s.kind === 'retrieved_page' ? 'page retrieved' : 'search snippet'}</span>
                </span>
                {s.warning && <span className="chip">{s.warning}</span>}
              </li>
            ))}
          </ul>
          <p className="muted">{toolCalls} search/retrieval step(s) used.</p>
        </div>
      )}

      {candidates.length > 0 && (
        <div className="card solid-surface">
          <h2>Course candidates</h2>
          <p className="muted">
            Pages that look like course listings. Import opens the wizard with
            an editable, unverified draft — nothing is saved before you confirm.
          </p>
          <ul className="task-view-list">
            {candidates.map((c, i) => (
              <li key={`${c.url}-${i}`}>
                <span>
                  <strong>{c.title}</strong>
                  <span className="muted"> · {c.domain}{c.outline.length > 0 ? ` · ${c.outline.length} outline lines` : ''}</span>
                </span>
                <span className="wizard-inline-actions">
                  <a href={c.url} target="_blank" rel="noreferrer" className="btn btn-ghost">Open page ↗</a>
                  <button type="button" className="btn btn-secondary" onClick={() => handleImport(c)}>
                    Import as draft →
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
