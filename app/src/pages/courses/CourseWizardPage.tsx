import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import {
  SCHEMA_VERSION,
  emptyManualDraft,
  validateCourseDraft,
  type AdditionalDetectedEntry,
  type CourseDraft,
  type ModuleDraft,
  type TaskDraft,
} from '../../domain/courseSchema';
import {
  WIZARD_STEPS,
  validateStep,
} from '../../domain/wizardSteps';
import { recogniseCourseUrl, type RecognitionResult } from '../../domain/providerRecognition';
import type { Provenance } from '../../domain/courseSchema';
import { importGitHubRepository } from '../../domain/githubImporter';
import { readCoursePage, type CourseMetadata, type AdditionalMetadataEntry, type ReaderResult } from '../../services/courseUrlReader';
import {
    loadAvailability,
    saveWeeklyWindow,
    deleteAvailabilityRecord,
    loadStudyPreferences,
} from '../../services/plannerRepository';
import { stepIndexForKey, validateAvailabilityWindow } from '../../domain/wizardSteps';
import { parseOutlineText } from '../../domain/courseAutoParser';
import type { WeeklyAvailabilityWindow } from '../../domain/studyPlanner';
import { ScreenshotImportStage } from './ScreenshotImportStage';
import { PDF_MAX_BYTES, PDF_MAX_PAGES, type PdfExtractionResult, type PdfFailureReason } from '../../domain/pdfExtraction';
import { importPdfWithOcrRecovery } from '../../domain/pdfOcr';
import { checkAiAvailability, extractCourseDraft } from '../../services/courseExtractionService';
import { AiError } from '../../services/aiErrors';
import { saveCourse, loadCourse } from '../../services/courseRepository';

export const PROVENANCE_LABELS: Record<string, string> = {
  user_entered: 'You entered',
  source_stated: 'From source',
  derived: 'Calculated',
  ai_proposed: 'AI proposed',
  unknown: 'Unspecified',
};

let localIdCounter = 0;
function nextLocalId(prefix: string) {
  localIdCounter += 1;
  return `new-${prefix}-${localIdCounter}`;
}

// ---------------------------------------------------------------- Phase 5E auto-fill

type OutlineModules = { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];

/** Prefill-only helper: returns `base` when the incoming value is empty,
 *  otherwise keeps what the learner entered (§12: never overwrite edits). */
export function prefillField<T, P extends Provenance>(
  base: { value: T | null; provenance: P },
  incoming: { value: T | null; provenance: P },
  incomingProvenance: 'source_stated' | 'derived',
): { value: T | null; provenance: P } {
  if (base.value !== null && base.value !== undefined && base.value !== ('' as unknown as T)) return base;
  if (incoming.value === null || incoming.value === undefined) return base;
  return { value: incoming.value, provenance: incomingProvenance as P };
}

/** Build module draft objects from a retrieved outline (same mapping the
 *  manual "Import this outline" button uses). */
export function buildOutlineModules(outline: OutlineModules, url: string): ModuleDraft[] {
  return outline.map((m, i) => ({
    localId: nextLocalId('mod'),
    title: m.title,
    description: { value: null, provenance: 'unknown' },
    sortOrder: i,
    estimatedMinutes: { value: null, provenance: 'unknown' },
    tasks: m.lessons.map((l, j) => ({
      localId: nextLocalId('task'),
      title: l.title,
      sortOrder: j,
      estimatedMinutes:
        l.durationMinutes !== null
          ? ({ value: l.durationMinutes, provenance: 'source_stated' } as const)
          : ({ value: null, provenance: 'unknown' } as const),
      dueDate: { value: null, provenance: 'unknown' } as const,
      sourcePage: null,
      sourceUrl: url,
      completedMinutes: 0,
    })),
  }));
}

/** Parse an explicitly stated duration into minutes (§2.2). Supports
 *  minutes and hours (incl. fractional); week/day spans return null — they
 *  are course duration, never study minutes. */
export function parseDurationToMinutes(phrase: string): number | null {
  const m = phrase.match(/(\d{1,3}(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return /h/i.test(m[2]) ? Math.round(n * 60) : Math.round(n);
}

/** Apply the server's courseMetadata + additionalMetadata + the reader's
 *  top-level metadata to a draft, prefill-only (§2). Uncertain/absent
 *  fields stay untouched; fields without a form counterpart are preserved
 *  in additionalDetected. */
export function prefillFromCourseMetadata(
  d: CourseDraft,
  meta: CourseMetadata | undefined,
  extra: AdditionalMetadataEntry[] | undefined,
  sourceUrl: string,
  readerTopLevel?: { title: string | null; description: string | null; language: string | null; provider: string | null; institution: string | null },
): CourseDraft {
  if (!meta && !readerTopLevel) return d;

  // §2.3: dates keep their semantics — a course end date never becomes an
  // assessment deadline.
  const detected: AdditionalDetectedEntry[] = [];
  if (meta?.endDate?.value && !d.endDate.value) {
    detected.push({ label: 'Course end date', value: meta.endDate.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.academicLevel?.value) {
    detected.push({ label: 'Academic level', value: meta.academicLevel.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.difficulty?.value) {
    detected.push({ label: 'Difficulty', value: meta.difficulty.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.certificate?.value) {
    detected.push({ label: 'Certificate', value: meta.certificate.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.credits?.value) {
    detected.push({ label: 'Credits', value: meta.credits.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.pacing?.value) {
    detected.push({ label: 'Pacing', value: meta.pacing.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.deliveryMode?.value) {
    detected.push({ label: 'Delivery mode', value: meta.deliveryMode.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.assessmentSummary?.value) {
    detected.push({ label: 'Assessment', value: meta.assessmentSummary.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.gradingPolicy?.value) {
    detected.push({ label: 'Grading policy', value: meta.gradingPolicy.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.requiredTextbooks?.value?.length) {
    detected.push({ label: 'Required textbooks', value: meta.requiredTextbooks.value.join('; '), provenance: 'source_stated', sourceUrl });
  }
  if (meta?.courseCode?.value) {
    detected.push({ label: 'Course code', value: meta.courseCode.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.department?.value) {
    detected.push({ label: 'Department', value: meta.department.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.subject?.value) {
    detected.push({ label: 'Subject', value: meta.subject.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.weeksCount?.value) {
    detected.push({ label: 'Weeks', value: String(meta.weeksCount.value), provenance: 'source_stated', sourceUrl });
  }
  if (meta?.lastUpdated?.value) {
    detected.push({ label: 'Last updated', value: meta.lastUpdated.value, provenance: 'source_stated', sourceUrl });
  }
  // Instructors and learning objectives have no dedicated draft field —
  // preserve them rather than dropping them (§2.1).
  if (meta?.instructors?.value?.length) {
    detected.push({ label: 'Instructors', value: meta.instructors.value.join('; '), provenance: 'source_stated', sourceUrl });
  }
  if (meta?.learningObjectives?.value?.length) {
    detected.push({ label: 'Learning objectives', value: meta.learningObjectives.value.join('; '), provenance: 'source_stated', sourceUrl });
  }
  if (meta?.keywords?.value?.length) {
    detected.push({ label: 'Keywords', value: meta.keywords.value.join(', '), provenance: 'source_stated', sourceUrl });
  }
  if (meta?.canonicalUrl?.value && meta.canonicalUrl.value !== sourceUrl) {
    detected.push({ label: 'Canonical URL', value: meta.canonicalUrl.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.fee?.value) {
    detected.push({ label: 'Fee', value: meta.fee.value, provenance: 'source_stated', sourceUrl });
  }
  if (meta?.institution?.value) {
    detected.push({ label: 'Institution', value: meta.institution.value, provenance: 'source_stated', sourceUrl });
  }
  // §2.2: weeks are course span — recorded, never converted to minutes.

  const updated: CourseDraft = {
    ...d,
    // §2.1: reader TOP-LEVEL metadata first (title/description/language/
    // provider), then courseMetadata — each prefill-only.
    title: prefillField(d.title, { value: readerTopLevel?.title ?? null, provenance: 'source_stated' }, 'source_stated'),
    description: prefillField(d.description, { value: readerTopLevel?.description ?? null, provenance: 'source_stated' }, 'source_stated'),
    language: prefillField(d.language, { value: readerTopLevel?.language ?? null, provenance: 'source_stated' }, 'source_stated'),
    provider: prefillField(d.provider, { value: readerTopLevel?.provider ?? meta?.institution?.value ?? null, provenance: 'source_stated' }, 'source_stated'),
    prerequisites: meta?.prerequisites?.value
      ? prefillField(d.prerequisites, { value: meta.prerequisites.value, provenance: 'source_stated' }, 'source_stated')
      : d.prerequisites,
    estimatedTotalMinutes:
      meta?.totalDuration?.value
        ? prefillField(
            d.estimatedTotalMinutes,
            { value: parseDurationToMinutes(meta.totalDuration.value), provenance: 'source_stated' },
            'source_stated',
          )
        : d.estimatedTotalMinutes,
    weeklyWorkloadMinutes:
      meta?.weeklyWorkload?.value
        ? prefillField(
            d.weeklyWorkloadMinutes,
            { value: parseDurationToMinutes(meta.weeklyWorkload.value), provenance: 'source_stated' },
            'source_stated',
          )
        : d.weeklyWorkloadMinutes,
    startDate: meta?.startDate?.value
      ? prefillField(d.startDate, { value: meta.startDate.value, provenance: 'source_stated' }, 'source_stated')
      : d.startDate,
    // endDate → endDate-equivalent does not exist in the draft schema; the
    // course end date is preserved in additionalDetected above. Only an
    // explicitly identified assessment deadline would touch this field —
    // courseMetadata has none, so assessmentDeadline is never prefilled here.
    // Comprehensive metadata is preserved for the Review stage's
    // "Additional detected information" panel (§4.2/§12).
    additionalDetected: [
      ...detected,
      ...(extra ?? []).map((e) => ({ label: e.label, value: e.value, provenance: e.provenance as Provenance, sourceUrl: e.sourceUrl ?? sourceUrl })),
    ]
      // Dedupe by label+value so repeat retrieval never doubles entries.
      .filter((entry, i, all) => all.findIndex((x) => x.label === entry.label && x.value === entry.value) === i)
      .slice(0, 40),
  };
  return updated;
}

type WizardMode = 'create' | 'edit';

export default function CourseWizardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { courseId } = useParams<{ courseId?: string }>();
  const [params] = useSearchParams();
  const sourceParam = params.get('source');
  const mode: WizardMode = courseId ? 'edit' : 'create';

  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<CourseDraft>(() => emptyManualDraft());
  const [sourceChosen, setSourceChosen] = useState<boolean>(() => !!sourceParam);
  const [showValidation, setShowValidation] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  // Guard: the hydrate effect must run once per mount, not on every render
  // (it has no dependency array and re-running it would reset wizard progress).
  const didHydrate = useRef(false);

  // AI structuring state (offered on stage 1 for pasted/PDF text)
  const [aiText, setAiText] = useState('');
  const [aiState, setAiState] = useState<'hidden' | 'offer' | 'running' | 'error' | 'done'>('hidden');
  const [aiProgress, setAiProgress] = useState<{ stage: string; done: number; total: number | null } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiConsent, setAiConsent] = useState(false);
  // Deterministic auto-fill: prefill the draft from source text the
  // moment it exists — no AI needed, no learner action required.
  const [autoStructured, setAutoStructured] = useState(false);
  const [autoStructureNote, setAutoStructureNote] = useState<string | null>(null);
  const aiAvailable = useMemo(() => checkAiAvailability().available, []);

  // URL recognition state (stage 1) — provider-aware, no fetching
  const [urlInput, setUrlInput] = useState('');
  const [urlRecognition, setUrlRecognition] = useState<RecognitionResult | null>(null);
  const [urlProvider, setUrlProvider] = useState<string | null>(null);
  const [readerResult, setReaderResult] = useState<ReaderResult | null>(null);
  const [readerStage, setReaderStage] = useState<string | null>(null);
  const [readerBusy, setReaderBusy] = useState(false);
  // Provider-level AI permission for API-derived content (PART C): user
  // consent cannot override a false value.
  const [providerAiBlocked, setProviderAiBlocked] = useState<string | null>(null);

  // PDF state (stage 1) — progress is managed inside SourceStage
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);

  const [pasteText, setPasteText] = useState('');
  const [sourceMethod, setSourceMethod] = useState<'manual' | 'paste' | 'pdf' | 'url' | 'github' | 'screenshot' | null>(
    sourceParam === 'manual' || sourceParam === 'pasted_text' || sourceParam === 'pdf' || sourceParam === 'url_reference' || sourceParam === 'github'
      ? (sourceParam === 'pasted_text' ? 'paste' : sourceParam === 'url_reference' ? 'url' : sourceParam === 'pdf' ? 'pdf' : sourceParam === 'github' ? 'github' : 'manual')
      : null,
  );

  // Load an existing course in edit mode.
  useEffect(() => {
    let cancelled = false;
    if (courseId && user) {
      loadCourse(user.uid, courseId)
        .then((data) => {
          if (cancelled || !data) return;
          setDraft(rebuildDraft(data));
          setSourceChosen(true);
          // Editing starts at the review stage for quick corrections.
          setStep(7);
        })
        .catch(() => setSaveError('This course could not be loaded.'));
    }
    return () => {
      cancelled = true;
    };
  }, [courseId, user]);

  // Hydrate from the intake handoff (sessionStorage) when arriving with ?source=.
  useEffect(() => {
    if (mode !== 'create' || !sourceParam || didHydrate.current) return;
    didHydrate.current = true;
    const text = sessionStorage.getItem('learnflow-intake-text');
    const url = sessionStorage.getItem('learnflow-intake-url');
    const docName = sessionStorage.getItem('learnflow-intake-doc-name');
    const provider = sessionStorage.getItem('learnflow-intake-provider');

    if (sourceParam === 'url_reference' && url) {
      // Phase 5E.1 §2/§5: apply the full retrieval payload carried from the
      // Course Link intake (identity + metadata + outline) — automatic
      // population, prefill-only.
      const rawMeta = sessionStorage.getItem('learnflow-intake-url-metadata');
      setDraft((d) => {
        let next: CourseDraft = {
          ...d,
          sourceType: 'url_reference',
          sourceUrl: url,
          provider: provider ? { value: provider, provenance: 'derived' } : d.provider,
        };
        if (rawMeta) {
          try {
            const m = JSON.parse(rawMeta) as {
              title: string | null;
              description: string | null;
              language: string | null;
              provider: string | null;
              institution: string | null;
              retrievalMethod: string;
              retrievedAt: string | null;
              draftOutline?: { modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[]; sources: string[] };
              courseMetadata?: CourseMetadata;
              additionalMetadata?: AdditionalMetadataEntry[];
            };
            if (m.draftOutline && m.draftOutline.modules.length > 0) {
              next = validateCourseDraft({
                ...next,
                importNote: `Syllabus auto-imported from ${url} via ${m.retrievalMethod}. Review every module and lesson against the source before saving.`,
                modules: buildOutlineModules(m.draftOutline.modules, url),
                assumptions: [
                  'Module and lesson titles come from the retrieved syllabus page(s): ' + m.draftOutline.sources.join(', '),
                  'Durations are kept only where the source stated them; everything else stays unknown.',
                ],
              });
            }
            next = prefillFromCourseMetadata(
              next,
              m.courseMetadata,
              m.additionalMetadata,
              url,
              {
                title: m.title,
                description: m.description,
                language: m.language,
                provider: m.provider,
                institution: m.institution,
              },
            );
          } catch {
            // malformed handoff metadata: keep the plain url_reference draft
          }
        }
        return validateCourseDraft(next);
      });
      setStep(1);
    } else if (sourceParam === 'pdf') {
      setDraft((d) => ({ ...d, sourceType: 'pdf', sourceDocumentName: docName }));
      if (text) {
        setAiText(text);
        setAiState('offer');
      }
      setStep(1);
    } else if (sourceParam === 'pasted_text' && text) {
      setDraft((d) => ({ ...d, sourceType: 'pasted_text' }));
      setAiText(text);
      setAiState('offer');
      setStep(1);
    } else if (sourceParam === 'github') {
      const rawGh = sessionStorage.getItem('learnflow-intake-github-draft');
      if (rawGh) {
        try {
          const parsedGh = validateCourseDraft(JSON.parse(rawGh));
          setDraft(parsedGh);
          setSourceChosen(true);
          setStep(1);
        } catch {
          // fall back to stage 0 if malformed
        }
      }
    } else if (sourceParam === 'manual') {
      setStep(1);
    }
  }, [mode, sourceParam]);

  // Deterministic auto-fill (Phase 5C Stage E): the moment source text
  // exists (paste, PDF, OCR, link extraction), parse it WITHOUT AI and
  // prefill the draft. The learner reviews every field before saving; the
  // AI offer remains as optional semantic refinement.
  useEffect(() => {
    if (autoStructured || !aiText.trim() || mode !== 'create') return;
    const report = parseOutlineText(aiText, {
      sourceType: draft.sourceType,
      sourceUrl: draft.sourceUrl,
      sourceDocumentName: draft.sourceDocumentName,
      provider: draft.provider.value,
    });
    if (report.draft && (report.draft.modules.length > 0 || report.draft.title.value)) {
      setAutoStructured(true);
      // Prefill only empty fields — never overwrite learner-entered data.
      setDraft((d) =>
        validateCourseDraft({
          ...report.draft!,
          title: d.title.value ? d.title : report.draft!.title,
          provider: d.provider.value ? d.provider : report.draft!.provider,
          description: d.description.value ? d.description : report.draft!.description,
          sourceType: d.sourceType,
          sourceUrl: d.sourceUrl,
          sourceDocumentName: d.sourceDocumentName,
          importNote:
            'Auto-structured from your source without AI. Review every field — durations are kept only where stated.',
        }),
      );
      setAutoStructureNote(
        `Auto-structured: ${report.moduleCount} module(s), ${report.lessonCount} lesson(s) extracted from the source. Review and correct before saving.`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiText, autoStructured, mode]);

  const stepValidation = useMemo(
    () => validateStep(WIZARD_STEPS[step].key, draft, sourceChosen),
    [step, draft, sourceChosen],
  );

  const updateDraft = useCallback((patch: Partial<CourseDraft>) => {
    setDraft((d) => validateCourseDraft({ ...d, ...patch, schemaVersion: SCHEMA_VERSION }));
    setSaveState('idle');
  }, []);

  const setProvenanced = useCallback(
    (key: ProvenancedKey, value: string | number | null) => {
      setDraft((d) =>
        validateCourseDraft({
          ...d,
          [key as string]: { value, provenance: 'user_entered' },
          schemaVersion: SCHEMA_VERSION,
        }),
      );
      setSaveState('idle');
    },
    [],
  );

  const goNext = () => {
    if (!stepValidation.canContinue) {
      setShowValidation(true);
      return;
    }
    setShowValidation(false);
    setStep((s) => Math.min(s + 1, WIZARD_STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setShowValidation(false);
    setStep((s) => Math.max(s - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpTo = (target: number) => {
    // Review screen allows returning to any earlier stage.
    if (step === WIZARD_STEPS.length - 1 && target < step) {
      setStep(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSave = async () => {
    if (!user || saveState === 'saving') return; // duplicate-submission guard
    if (!stepValidation.canContinue) {
      setShowValidation(true);
      return;
    }
    setSaveState('saving');
    setSaveError(null);
    try {
      const id = await saveCourse(user.uid, draft, { courseId, confirm: true });
      // Success only after Firestore confirms; then navigate away.
      sessionStorage.removeItem('learnflow-intake-text');
      sessionStorage.removeItem('learnflow-intake-doc-name');
      sessionStorage.removeItem('learnflow-intake-pages');
      sessionStorage.removeItem('learnflow-intake-url');
      sessionStorage.removeItem('learnflow-intake-github-draft');
      navigate(`/courses/${id}`, { replace: true });
    } catch (error) {
      setSaveState('error');
      setSaveError(
        error instanceof Error ? error.message : 'The course could not be saved. Please try again.',
      );
    }
  };

  const handleSaveDraft = async () => {
    if (!user || saveState === 'saving') return;
    // A draft still needs the minimum shape (title + one module/task),
    // but is never presented as confirmed.
    const { canContinue } = validateStep('review', draft, sourceChosen);
    if (!canContinue) {
      setShowValidation(true);
      return;
    }
    setSaveState('saving');
    try {
      const id = await saveCourse(user.uid, draft, { courseId, confirm: false });
      navigate(`/courses/${id}`, { replace: true });
    } catch (error) {
      setSaveState('error');
      setSaveError(
        error instanceof Error ? error.message : 'The draft could not be saved. Please try again.',
      );
    }
  };

  const runAi = async () => {
    if (!aiConsent || aiState === 'running') return; // duplicate-submission guard

    // Provider permission gate (PART C): a provider that has not permitted AI
    // processing of its API-derived content blocks structuring REGARDLESS of
    // user consent. The consent checkbox is about the user's own rights over
    // THEIR material; it cannot license the provider's data.
    if (providerAiBlocked) {
      setAiState('error');
      setAiError(providerAiBlocked);
      return;
    }
    setAiState('running');
    setAiError(null);
    setAiProgress({ stage: 'Reading course material', done: 0, total: null });
    try {
      const proposed = await extractCourseDraft({
        text: aiText,
        userConsent: true,
        // Provider permission claim for API-derived material (PART C)
        sourceAiPermission: readerResult?.ok
          ? {
              provider: readerResult.metadata.provider ?? 'this provider',
              aiProcessingPermitted: readerResult.metadata.aiProcessingPermitted,
            }
          : undefined,
        onSectionProgress: ({ section, total }) => {
          setAiProgress({ stage: 'Structuring modules and topics', done: section, total });
        },
        onRetry: () => {
          setAiProgress({ stage: 'Retrying — the service was briefly busy', done: 0, total: null });
        },
      });
      setAiProgress({ stage: 'Completing the structure', done: 1, total: 1 });
      setDraft(proposed);
      setAiState('done');
      setAiProgress(null);
      setStep(1); // Show the structured details for review
    } catch (error) {
      setAiState('error');
      setAiProgress(null);
      setAiError(error instanceof AiError ? error.message : 'AI structuring failed.');
    }
  };

  const current = WIZARD_STEPS[step];

  return (
    <section className="page wizard-page">
      <header className="page-header">
        <h1>{mode === 'edit' ? 'Edit course' : 'Create a course'}</h1>
        <p>{current.hint}</p>
      </header>

      <Stepper step={step} onJump={jumpTo} />

      <div className="glass-container wizard-shell">
        <div className="glass-inner wizard-stage">
          <h2 className="wizard-stage-title">{current.title}</h2>

          {step === 0 && (
            <SourceStage
              method={sourceMethod}
              setMethod={(m) => {
                setSourceMethod(m);
                setSourceChosen(true);
              }}
              pasteText={pasteText}
              setPasteText={setPasteText}
              onPasteContinue={(overrideText?: string) => {
                const text = (overrideText ?? pasteText).trim();
                sessionStorage.setItem('learnflow-intake-text', text);
                setAiText(text);
                setAiState('offer');
                // If this material was API-derived from a provider whose AI
                // permission is false, set the block message (consent cannot
                // override). User-typed material passes its own source check.
                if (readerResult?.ok === true && !readerResult.metadata.aiProcessingPermitted) {
                  setProviderAiBlocked(
                    'AI structuring of metadata retrieved from this provider is not permitted yet. You can still save the course and enter your own notes or an authorised outline for structuring.',
                  );
                } else {
                  setProviderAiBlocked(null);
                }
                try {
                  updateDraft({
                    sourceType: urlProvider ? 'url_reference' : 'pasted_text',
                  });
                } catch (validationError) {
                  console.error('[wizard] paste-continue validation failed:', validationError);
                }
                setStep(1);
              }}
              pdfResult={pdfResult}
              setPdfResult={setPdfResult}
              onPdfExtracted={(result) => {
                const allText = result.pageTexts.map((p) => p.text).join('\n\n');
                sessionStorage.setItem('learnflow-intake-text', allText);
                sessionStorage.setItem('learnflow-intake-doc-name', result.fileName);
                setAiText(allText);
                setAiState('offer');
                updateDraft({ sourceType: 'pdf', sourceDocumentName: result.fileName });
                setPdfResult(result);
              }}
              urlInput={urlInput}
              setUrlInput={setUrlInput}
              recognition={urlRecognition}
              setRecognition={setUrlRecognition}
              readerResult={readerResult}
              readerStage={readerStage}
              readerBusy={readerBusy}
              clearReader={() => setReaderResult(null)}
              onReadPage={async () => {
                setReaderBusy(true);
                setReaderStage(null);
                setReaderResult(null);
                const result = await readCoursePage(urlInput.trim(), (stage) =>
                  setReaderStage(stage),
                );
                setReaderResult(result);
                setReaderBusy(false);
                // Phase 5E §5: automatic population — no extra click. When
                // retrieval succeeded, prefill the draft from the outline +
                // metadata immediately. Prefill-only: fields the learner
                // already edited are never overwritten.
                if (result.ok) {
                  const m = result.metadata;
                  const outline = m.draftOutline;
                  setDraft((d) => {
                    let next = d;
                    if (outline && outline.modules.length > 0 && d.modules.length === 0) {
                      next = validateCourseDraft({
                        ...d,
                        sourceType: 'url_reference',
                        sourceUrl: m.url,
                        importNote: `Syllabus auto-imported from ${m.url} via ${m.retrievalMethod}. Review every module and lesson against the source before saving.`,
                        modules: buildOutlineModules(outline.modules, m.url),
                        assumptions: [
                          'Module and lesson titles come from the retrieved syllabus page(s): ' + outline.sources.join(', '),
                          'Durations are kept only where the source stated them; everything else stays unknown.',
                        ],
                      });
                    }
                    return validateCourseDraft(
                      prefillFromCourseMetadata(
                        next,
                        m.courseMetadata,
                        m.additionalMetadata,
                        m.url,
                        // §2.1: reader top-level metadata (title/description/
                        // language/provider) is the primary source for the
                        // identity fields.
                        {
                          title: m.title,
                          description: m.description,
                          language: m.language,
                          provider: m.provider,
                          institution: m.institution,
                        },
                      ),
                    );
                  });
                }
              }}
              onUrlSaved={(normalized, provider) => {
                sessionStorage.setItem('learnflow-intake-url', normalized);
                if (provider) sessionStorage.setItem('learnflow-intake-provider', provider);
                setUrlProvider(provider ?? null);
                updateDraft({
                  sourceType: 'url_reference',
                  sourceUrl: normalized,
                  ...(provider
                    ? { provider: { value: provider, provenance: 'derived' as const } }
                    : {}),
                });
                if (provider) {
                  sessionStorage.setItem('learnflow-intake-text', '');
                }
                setStep(1);
              }}
              onGitHubImported={(ghDraft) => {
                setDraft(ghDraft);
                setSourceChosen(true);
                setStep(1);
              }}
              onOutlineImported={(outline) => {
                // Build an editable draft from the retrieved syllabus
                // (source-stated, never-invented; durations only when
                // explicitly present). Permissions were checked by the
                // server before this payload existed.
                const draftModules: ModuleDraft[] = outline.modules.map((m, i) => ({
                  localId: nextLocalId('mod'),
                  title: m.title,
                  description: { value: null, provenance: 'unknown' },
                  sortOrder: i,
                  estimatedMinutes: { value: null, provenance: 'unknown' },
                  tasks: m.lessons.map((l, j) => ({
                    localId: nextLocalId('task'),
                    title: l.title,
                    sortOrder: j,
                    estimatedMinutes:
                      l.durationMinutes !== null
                        ? ({ value: l.durationMinutes, provenance: 'source_stated' } as const)
                        : ({ value: null, provenance: 'unknown' } as const),
                    dueDate: { value: null, provenance: 'unknown' } as const,
                    sourcePage: null,
                    sourceUrl: outline.url,
                    completedMinutes: 0,
                  })),
                }));
                setDraft((d) =>
                  validateCourseDraft({
                    ...d,
                    title: { value: d.title.value, provenance: d.title.provenance },
                    sourceType: 'url_reference',
                    sourceUrl: outline.url,
                    importNote: `Syllabus imported from ${outline.url} via ${outline.retrievalMethod}${outline.retrievedAt ? ` on ${new Date(outline.retrievedAt).toLocaleDateString()}` : ''}. Review every module and lesson against the source before saving.`,
                    modules: draftModules,
                    assumptions: [
                      'Module and lesson titles come from the retrieved syllabus page(s): ' + outline.sources.join(', '),
                      'Durations are kept only where the source stated them; everything else stays unknown.',
                    ],
                  }),
                );
                setSourceChosen(true);
                setStep(1); // Basics stage: review title/description, then continue through the stages
              }}
              onScreenshotExtracted={(result) => {
                sessionStorage.setItem('learnflow-intake-text', result.combinedText);
                sessionStorage.setItem('learnflow-intake-doc-name', result.fileNames.join(', ').slice(0, 200));
                setAiText(result.combinedText);
                setAiState('offer');
                updateDraft({
                  sourceType: 'pdf',
                  sourceDocumentName: result.fileNames.join(', ').slice(0, 200),
                  importNote: `Imported from ${result.fileNames.length} screenshot(s) via on-device OCR (avg confidence ${result.averageConfidence}%).`,
                });
                setStep(1);
              }}
            />
          )}

          {step === 1 && (
            <DetailsStage draft={draft} setProvenanced={setProvenanced} />
          )}

          {step === 2 && (
            <ModuleOutlineStage draft={draft} updateDraft={updateDraft} />
          )}

          {step === 3 && (
            <LessonsStage draft={draft} updateDraft={updateDraft} />
          )}

          {step === 4 && (
            <WorkloadStage draft={draft} setProvenanced={setProvenanced} />
          )}

          {step === 5 && (
            <TimelineStage draft={draft} setProvenanced={setProvenanced} />
          )}

          {step === 6 && (
            <TimetableStage />
          )}

          {step === 7 && (
            <ReviewStage
              draft={draft}
              mode={mode}
              jumpTo={(target) => {
                setStep(target);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </div>

        {/* Floating glass action bar */}
        <footer className="glass-toolbar wizard-actions">
          <div className="wizard-actions-left">
            {step > 0 && (
              <button type="button" className="btn btn-secondary" onClick={goBack}>
                ← Back
              </button>
            )}
            {mode === 'create' && step > 1 && step < 7 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleSaveDraft}
                disabled={saveState === 'saving'}
              >
                Save draft & exit
              </button>
            )}
          </div>
          <div className="wizard-actions-right">
            {showValidation && stepValidation.messages.length > 0 && (
              <span className="wizard-validation" role="alert">
                {stepValidation.messages[0]}
              </span>
            )}
            {step < WIZARD_STEPS.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={goNext}
                disabled={step === 0 && !sourceChosen}
              >
                Continue →
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSave}
                disabled={saveState === 'saving'}
              >
                {saveState === 'saving' ? 'Saving…' : 'Confirm and Save Course'}
              </button>
            )}
          </div>
        </footer>
      </div>

      {saveError && <ErrorMessage message={saveError} onRetry={() => setSaveError(null)} />}

      {/* AI structuring panel appears on the details stage when source text exists */}
      {autoStructureNote && (
        <div className="state state-notice" role="status">
          <p><strong>{autoStructureNote}</strong></p>
          <p className="muted">
            Fields are pre-filled from the source. Semantic refinement with AI
            is optional below; you can also continue and edit everything yourself.
          </p>
        </div>
      )}

      {step === 1 && aiState !== 'hidden' && aiState !== 'done' && (
        <AiPanel
          state={aiState}
          progress={aiProgress}
          text={aiText}
          consent={aiConsent}
          error={aiError}
          available={aiAvailable}
          deterministicApplied={autoStructured}
          deterministicNote={autoStructureNote}
          onConsent={setAiConsent}
          onRun={runAi}
          onText={setAiText}
          onSkip={() => setAiState('hidden')}
        />
      )}
      {aiState === 'done' && step === 1 && (
        <div className="state state-notice">
          <p>AI proposed a structure — review the details and continue. Every field is editable and labelled by origin.</p>
          <button type="button" className="link" onClick={() => setAiState('offer')}>
            Re-run structuring
          </button>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------ Stepper

const STEP_SHORT_LABELS: Record<string, string> = {
  source: 'Source',
  basics: 'Basics',
  modules: 'Modules',
  lessons: 'Lessons',
  workload: 'Workload',
  timeline: 'Timeline',
  timetable: 'Timetable',
  review: 'Review',
};

function Stepper({ step, onJump }: { step: number; onJump: (target: number) => void }) {
  const atReview = step === WIZARD_STEPS.length - 1;
  const progressPercent = Math.round((step / (WIZARD_STEPS.length - 1)) * 100);
  return (
    <div className="wizard-stepper-wrap">
      <p className="wizard-stepper-status">
        <strong>Step {step + 1} of {WIZARD_STEPS.length}</strong>
        <span className="muted"> · {WIZARD_STEPS[step].title}</span>
      </p>
      <div
        className="wizard-stepper-bar"
        role="progressbar"
        aria-valuenow={step + 1}
        aria-valuemin={1}
        aria-valuemax={WIZARD_STEPS.length}
        aria-label={`Step ${step + 1} of ${WIZARD_STEPS.length}: ${WIZARD_STEPS[step].title}`}
      >
        <div className="wizard-stepper-bar-fill" style={{ width: `${progressPercent}%` }} />
      </div>
      <ol className="glass-stepper wizard-stepper" aria-label="Course creation steps">
        {WIZARD_STEPS.map((s, index) => {
          const state = index === step ? 'current' : index < step ? 'done' : 'todo';
          return (
            <li key={s.key} className={`stepper-item stepper-${state}`}>
              <button
                type="button"
                className="stepper-btn"
                disabled={!atReview || index === step}
                onClick={() => onJump(index)}
                aria-current={index === step ? 'step' : undefined}
                aria-label={`Step ${index + 1}: ${s.title}`}
              >
                <span className="stepper-dot" aria-hidden="true">
                  {index < step ? '✓' : index + 1}
                </span>
                <span className="stepper-label">{STEP_SHORT_LABELS[s.key] ?? s.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------ Stage 1: Source

type SourceStageProps = {
  method: 'manual' | 'paste' | 'pdf' | 'url' | 'github' | 'screenshot' | null;
  setMethod: (m: 'manual' | 'paste' | 'pdf' | 'url' | 'github' | 'screenshot') => void;
  pasteText: string;
  setPasteText: (t: string) => void;
  onPasteContinue: () => void;
  pdfResult: PdfExtractionResult | null;
  setPdfResult: (r: PdfExtractionResult | null) => void;
  onPdfExtracted: (r: PdfExtractionResult & { ok: true }) => void;
  urlInput: string;
  setUrlInput: (u: string) => void;
  recognition: RecognitionResult | null;
  setRecognition: (r: RecognitionResult | null) => void;
  readerResult: ReaderResult | null;
  readerStage: string | null;
  readerBusy: boolean;
  onReadPage: () => void;
  clearReader: () => void;
  onUrlSaved: (normalized: string, provider?: string) => void;
  onGitHubImported: (draft: CourseDraft) => void;
  onOutlineImported: (outline: { modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[]; sources: string[]; url: string; retrievalMethod: string; retrievedAt: string | null }) => void;
  onScreenshotExtracted: (result: { combinedText: string; averageConfidence: number; lowConfidenceCount: number; fileNames: string[]; failures: { fileName: string; message: string }[] }) => void;
};

function SourceStage(props: SourceStageProps) {
  const {
    method, setMethod, pasteText, setPasteText, onPasteContinue,
    pdfResult, setPdfResult, onPdfExtracted,
    urlInput, setUrlInput, recognition, setRecognition, onUrlSaved,
    readerResult, readerStage, readerBusy, onReadPage, clearReader,
    onGitHubImported, onOutlineImported, onScreenshotExtracted,
  } = props;

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [ghUrl, setGhUrl] = useState('');
  const [ghBranch, setGhBranch] = useState('');
  const [ghBusy, setGhBusy] = useState(false);
  const [ghStage, setGhStage] = useState('');
  const [ghError, setGhError] = useState<string | null>(null);

  const handleGitHubImport = async () => {
    const trimmed = ghUrl.trim();
    if (!trimmed || ghBusy) return;
    setGhBusy(true);
    setGhError(null);
    setGhStage('Connecting to GitHub…');
    try {
      const ghDraft = await importGitHubRepository(trimmed, {
        branch: ghBranch.trim() || undefined,
        onStage: (s) => setGhStage(s),
      });
      onGitHubImported(ghDraft);
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'GitHub repository import failed.');
    } finally {
      setGhBusy(false);
      setGhStage('');
    }
  };

  const ocrCancelRef = useRef(false);
  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setPdfResult(null);
    setBusy(true);
    try {
      // Phase 5E.1 §5.3: ONE shared pipeline for every PDF entry point —
      // selectable-text extraction, page-level OCR recovery for mixed
      // PDFs (§5.1), partial-text preservation (§5.2), ordered merge.
      ocrCancelRef.current = false;
      const outcome = await importPdfWithOcrRecovery(
        file,
        (message) => setProgress(message),
        () => ocrCancelRef.current,
      );
      if (!outcome.ok) {
        if (outcome.cancelled) {
          setProgress('');
          setPdfResult({
            ok: false,
            fileName: file.name,
            reason: 'no_text',
            message: 'OCR cancelled. Paste the syllabus text or enter the course manually.',
          });
        } else {
          setPdfResult({
            ok: false,
            fileName: file.name,
            reason: outcome.reason === 'cancelled' ? 'no_text' : (outcome.reason as PdfFailureReason),
            message: outcome.message,
          });
        }
      } else {
        const confidenceNote =
          outcome.averageOcrConfidence !== null
            ? ` (average OCR confidence ${outcome.averageOcrConfidence}%${outcome.lowConfidenceWords.length > 0 ? `, ${outcome.lowConfidenceWords.length} low-confidence word(s)` : ''})`
            : '';
        const skipNote =
          outcome.ocrPagesSkipped > 0
            ? ` — ${outcome.ocrPagesSkipped} scanned page(s) skipped (OCR page limit)`
            : '';
        onPdfExtracted({
          ok: true,
          fileName: file.name + confidenceNote + skipNote,
          pageTexts: outcome.pageTexts,
          totalPages: outcome.totalPages,
        });
      }
    } catch (error) {
      // Unexpected exception (extraction itself catches its own errors —
      // this guards against anything thrown outside it).
      setPdfResult({
        ok: false,
        fileName: file.name,
        reason: 'unreadable',
        message:
          error instanceof Error && error.message
            ? `PDF extraction failed unexpectedly: ${error.message}`
            : 'PDF extraction failed unexpectedly. Try pasting the text instead.',
      });
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  return (
    <div className="source-stage">
      <div className="intake-grid">
        <button
          type="button"
          className={`intake-option glass-controls${method === 'manual' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('manual')}
        >
          <span className="intake-icon" aria-hidden="true">✎</span>
          <h3>Enter manually</h3>
          <p>Type the course details yourself.</p>
        </button>
        <button
          type="button"
          className={`intake-option glass-controls${method === 'paste' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('paste')}
        >
          <span className="intake-icon" aria-hidden="true">⎘</span>
          <h3>Paste course text</h3>
          <p>Paste an outline you're allowed to process.</p>
        </button>
        <button
          type="button"
          className={`intake-option glass-controls${method === 'pdf' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('pdf')}
        >
          <span className="intake-icon" aria-hidden="true">⌁</span>
          <h3>Upload a PDF</h3>
          <p>Text is extracted in your browser.</p>
        </button>
        <button
          type="button"
          className={`intake-option glass-controls${method === 'url' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('url')}
        >
          <span className="intake-icon" aria-hidden="true">⇗</span>
          <h3>Enter a URL</h3>
          <p>Keep a course link as a reference.</p>
        </button>
        <button
          type="button"
          className={`intake-option glass-controls${method === 'github' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('github')}
        >
          <span className="intake-icon" aria-hidden="true">⌥</span>
          <h3>GitHub repository</h3>
          <p>Import modules &amp; lessons from a public repo.</p>
        </button>
        <button
          type="button"
          className={`intake-option glass-controls${method === 'screenshot' ? ' intake-option-active' : ''}`}
          onClick={() => setMethod('screenshot')}
        >
          <span className="intake-icon" aria-hidden="true">◱</span>
          <h3>Screenshot import</h3>
          <p>Extract text from course screenshots with on-device OCR.</p>
        </button>
      </div>

      {method === 'manual' && (
        <p className="muted source-hint">
          Everything continues on the next steps — every field except the title is optional.
        </p>
      )}

      {method === 'paste' && (
        <div className="source-panel">
          <label htmlFor="paste-text" className="field-label">
            Course text
          </label>
          <textarea
            id="paste-text"
            className="paste-area"
            rows={8}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Module 1: Introduction\nLesson 1.1: Overview (30 minutes)\n…'}
          />
          <div className="wizard-inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={pasteText.trim().length === 0}
              onClick={() => onPasteContinue()}
            >
              Use this text →
            </button>
          </div>
        </div>
      )}

      {method === 'pdf' && (
        <div className="source-panel">
          <p className="muted">
            The file stays on your device. Selectable-text PDFs up to {Math.round(PDF_MAX_BYTES / (1024 * 1024))} MB / {PDF_MAX_PAGES} pages. No OCR — scanned documents are not supported.
          </p>
          <label className="file-drop">
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => handleFile(e.target.files?.[0])}
              disabled={busy}
            />
            <span>{busy ? progress : 'Choose a PDF file…'}</span>
          </label>
          {busy && (
            <div className="state" role="status" aria-live="polite">
              {progress}
              {progress.includes('Recognising scanned page') && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => { ocrCancelRef.current = true; }}
                >
                  Cancel OCR
                </button>
              )}
            </div>
          )}
          {pdfResult && !pdfResult.ok && (
            <ErrorMessage
              title="PDF could not be used"
              message={pdfResult.message}
              onRetry={() => setPdfResult(null)}
            />
          )}
        </div>
      )}

      {method === 'url' && (
        <UrlImportStage
          urlInput={urlInput}
          setUrlInput={setUrlInput}
          recognition={recognition}
          setRecognition={setRecognition}
          readerResult={readerResult}
          readerStage={readerStage}
          readerBusy={readerBusy}
          onReadPage={onReadPage}
          clearReader={clearReader}
          onUrlSaved={onUrlSaved}
          setPasteText={setPasteText}
          onPasteContinue={onPasteContinue}
          onOutlineImported={onOutlineImported}
        />
      )}

      {method === 'github' && (
        <div className="source-panel">
          <div className="field">
            <label htmlFor="wizard-gh-url" className="field-label">Public GitHub repository URL</label>
            <input
              id="wizard-gh-url"
              type="url"
              placeholder="https://github.com/huggingface/mcp-course"
              value={ghUrl}
              onChange={(e) => {
                setGhUrl(e.target.value);
                setGhError(null);
              }}
              disabled={ghBusy}
            />
          </div>
          <div className="field">
            <label htmlFor="wizard-gh-branch" className="field-label">Branch (optional)</label>
            <input
              id="wizard-gh-branch"
              type="text"
              placeholder="Default branch"
              value={ghBranch}
              onChange={(e) => setGhBranch(e.target.value)}
              disabled={ghBusy}
            />
          </div>
          {ghBusy && (
            <div className="state" role="status" aria-live="polite">
              {ghStage || 'Importing from GitHub…'}
            </div>
          )}
          {ghError && <ErrorMessage title="GitHub import failed" message={ghError} onRetry={() => setGhError(null)} />}
          <div className="wizard-inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={ghUrl.trim().length === 0 || ghBusy}
              onClick={handleGitHubImport}
            >
              {ghBusy ? 'Importing…' : 'Import repository'}
            </button>
          </div>
        </div>
      )}

      {method === 'screenshot' && (
        <ScreenshotImportStage onExtracted={onScreenshotExtracted} />
      )}
    </div>
  );
}

// ------------------------------------------------- Stage 1b: URL import

function UrlImportStage({
  urlInput,
  setUrlInput,
  recognition,
  setRecognition,
  readerResult,
  readerStage,
  readerBusy,
  onReadPage,
  clearReader,
  onUrlSaved,
  setPasteText,
  onPasteContinue,
  onOutlineImported,
}: {
  urlInput: string;
  setUrlInput: (u: string) => void;
  recognition: RecognitionResult | null;
  setRecognition: (r: RecognitionResult | null) => void;
  readerResult: ReaderResult | null;
  readerStage: string | null;
  readerBusy: boolean;
  onReadPage: () => void;
  clearReader: () => void;
  onUrlSaved: (normalized: string, provider?: string) => void;
  setPasteText: (t: string) => void;
  onPasteContinue: (overrideText?: string) => void;
  onOutlineImported: (outline: { modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[]; sources: string[]; url: string; retrievalMethod: string; retrievedAt: string | null }) => void;
}) {
  // User-assisted fields, preserved while the user works in this stage.
  const [courseTitle, setCourseTitle] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('');
  const [syllabusText, setSyllabusText] = useState('');

  const handleCheck = () => {
    setRecognition(recogniseCourseUrl(urlInput.trim()));
  };

  // Read Course Page: clear stale recognition so the genuine retrieval
  // status is what the user sees next.
  const handleRead = () => {
    setRecognition(null);
    onReadPage();
  };

  // Successful reader result ALWAYS takes precedence over the
  // recognition-fallback panel (PART A: stale recognition must never
  // hide genuine retrieval results).
  if (readerResult?.ok) {
    return (
      <div className="source-panel">
        <ReaderResultPanel
          result={readerResult}
          onUrlSaved={onUrlSaved}
          setPasteText={setPasteText}
          onPasteContinue={onPasteContinue}
          onOutlineImported={onOutlineImported}
        />
      </div>
    );
  }

  // Reader failure: show the actual error (auth, API, network) with the
  // link-saving fallback — also ahead of the recognition panel.
  if (readerResult && !readerResult.ok) {
    return (
      <div className="source-panel">
        <div className="state state-notice" role="status">
          <p>{readerResult.message}</p>
          <div className="wizard-inline-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={readerBusy}
              onClick={() => onUrlSaved(urlInput.trim())}
            >
              Save link & continue →
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={readerBusy}
              onClick={onReadPage}
            >
              Try reading again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Successful recognition (no reader result yet) → assisted-import panel.
  if (recognition?.ok) {
    return (
      <div className="source-panel">
        <div className="state state-notice" role="status">
          <p>
            <strong>{recognition.providerLabel} course recognised.</strong>{' '}
            You can try reading the course page automatically, or enter the
            details yourself below.
          </p>
          <div className="wizard-inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={readerBusy}
              onClick={handleRead}
            >
              {readerBusy ? 'Reading…' : 'Read Course Page'}
            </button>
          </div>
        </div>
        <div className="review-row">
          <dt>Course link</dt>
          <dd>
            <span className="review-value">{recognition.url}</span>
            <a
              href={recognition.url}
              target="_blank"
              rel="noreferrer noopener"
              className="btn btn-secondary"
            >
              Open Course Page ↗
            </a>
          </dd>
        </div>
        {recognition.suggestedTitle && (
          <p className="muted">
            Suggested title from the link (verify it): {recognition.suggestedTitle}
          </p>
        )}
        <div className="field">
          <label htmlFor="url-course-title">Course title</label>
          <input
            id="url-course-title"
            type="text"
            value={courseTitle}
            onChange={(e) => setCourseTitle(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="url-course-desc">Short description</label>
          <textarea
            id="url-course-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="url-course-hours">Estimated total learning hours (optional)</label>
          <input
            id="url-course-hours"
            type="number"
            min={0}
            value={estimatedHours}
            onChange={(e) => setEstimatedHours(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="url-syllabus">Syllabus or module outline (text you own or are authorised to process)</label>
          <textarea
            id="url-syllabus"
            rows={6}
            value={syllabusText}
            onChange={(e) => setSyllabusText(e.target.value)}
            placeholder={'Module 1: …\nLesson 1.1: … (30 minutes)\n…'}
          />
          <p className="muted">
            Only enter text you have the right to use — e.g. your own notes or
            an openly licensed outline. Do not copy protected course materials.
          </p>
        </div>
        <div className="wizard-inline-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onUrlSaved(recognition.url, recognition.provider)}
          >
            Save link & enter details manually →
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={syllabusText.trim().length === 0}
            onClick={() => {
              // Hand user-supplied text to the standard AI structuring flow,
              // preserving the URL reference and their entered title.
              onUrlSaved(recognition.url, recognition.provider);
              setPasteText(syllabusText.trim());
              onPasteContinue();
            }}
          >
            Auto-structure course (AI refinement) →
          </button>
        </div>
      </div>
    );
  }

  // Rejection, reader result, or nothing checked yet.
  return (
    <div className="source-panel">
      <p className="muted">
        LearnFlow reads publicly accessible course pages to extract the title,
        description and any visible syllabus outline. Sites that block
        automated reading (login walls, bot protection) are reported honestly
        — you can always paste the information instead.
      </p>
      <label htmlFor="wiz-url" className="field-label">Course URL</label>
      <input
        id="wiz-url"
        type="url"
        placeholder="https://…"
        value={urlInput}
        onChange={(e) => {
          setUrlInput(e.target.value);
          setRecognition(null);
          clearReader();
        }}
      />
      <div className="wizard-inline-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={urlInput.trim().length === 0 || readerBusy}
          onClick={handleRead}
        >
          {readerBusy ? 'Reading…' : 'Read Course Page'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={urlInput.trim().length === 0 || readerBusy}
          onClick={handleCheck}
        >
          Check provider
        </button>
      </div>

      {readerBusy && readerStage && (
        <div className="state" role="status" aria-live="polite">
          <p><strong>{readerStage}</strong></p>
          <p className="muted">Actual retrieval stage — no estimate.</p>
        </div>
      )}

      {recognition && !recognition.ok && !readerResult && (
        <div className="state state-notice" role="status">
          <p>{recognition.message}</p>
          {recognition.outcome !== 'invalid_url' && recognition.outcome !== 'unsafe_url' && (
            <p className="muted">
              You can still continue: enter the course details manually on the
              next steps, or paste text you are authorised to process.
            </p>
          )}
          <div className="wizard-inline-actions">
            <button type="button" className="btn btn-secondary" onClick={() => onUrlSaved(urlInput.trim())}>
              Save link & continue →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Reader success panel: structured metadata preview + onward actions. */
function ReaderResultPanel({
  result,
  onUrlSaved,
  setPasteText,
  onPasteContinue,
  onOutlineImported,
}: {
  result: Extract<ReaderResult, { ok: true }>;
  onUrlSaved: (normalized: string, provider?: string) => void;
  setPasteText: (t: string) => void;
  onPasteContinue: (overrideText?: string) => void;
  onOutlineImported: (outline: { modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[]; sources: string[]; url: string; retrievalMethod: string; retrievedAt: string | null }) => void;
}) {
  const { metadata } = result;
  const [editedTitle, setEditedTitle] = useState(metadata.title ?? '');
  const [editedDescription, setEditedDescription] = useState(metadata.description ?? '');
  const [editable, setEditable] = useState(false);

  const statusLabel: Record<string, string> = {
    retrieved_full: 'Course page read — structured course data found',
    retrieved_metadata: 'Course page read — title and description extracted',
  };

  const PROV_LABELS: Record<string, string> = {
    confirmed_api: 'From official API',
    permitted_public_metadata: 'From public page',
    user_entered: 'You entered',
    unverified: 'Unverified',
  };

  const prov = metadata.provenance;
  const badge = (p: string) => (
    <span className="chip chip-provenance" title="Where this field came from">
      {PROV_LABELS[p] ?? p}
    </span>
  );

  const structuredMaterial = [
    ...metadata.modules.map((m) => `Module: ${m}`),
    ...metadata.lessons.map((l) => `Lesson: ${l}`),
    ...metadata.learningObjectives.map((o) => `Objective: ${o}`),
  ];

  return (
    <div className="source-panel">
      <div className="state state-notice" role="status">
        <p><strong>{statusLabel[result.status] ?? 'Page read'}.</strong></p>
        <p className="muted">{result.note}</p>
        <p className="muted">
          Source: {metadata.url}
          {metadata.provider ? ` · ${metadata.provider}` : ''}
          {metadata.retrievalMethod === 'official_api' ? ' · via official API' : ''}
          {metadata.retrievedAt ? ` · retrieved ${new Date(metadata.retrievedAt).toLocaleString()}` : ''}
        </p>
        {!metadata.aiProcessingPermitted && (
          <p className="form-notice" role="note">
            AI structuring of content retrieved from this provider is not
            permitted yet. You can still save the course link and enter your
            own notes or an authorised outline for structuring.
          </p>
        )}
        {!metadata.metadataStoragePermitted && (
          <p className="form-notice" role="note">
            Storing this provider's retrieved metadata in LearnFlow is not yet
            confirmed as permitted. The course link is saved and you can enter
            the details yourself — the retrieved preview is shown for
            reference only and is not stored.
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor="reader-title">
          Course title {badge(prov.title)}
        </label>
        <input
          id="reader-title"
          type="text"
          value={editable ? editedTitle : (metadata.title ?? '')}
          onChange={(e) => setEditedTitle(e.target.value)}
          readOnly={!editable}
        />
      </div>

      <div className="field">
        <label htmlFor="reader-desc">
          Description {badge(prov.description)}
        </label>
        <textarea
          id="reader-desc"
          rows={4}
          value={editable ? editedDescription : (metadata.description ?? '')}
          onChange={(e) => setEditedDescription(e.target.value)}
          readOnly={!editable}
        />
      </div>

      {(metadata.institution || metadata.instructors.length > 0 || metadata.durationMinutes !== null) && (
        <dl className="detail-list">
          {metadata.institution && (
            <div>
              <dt>Institution {badge(prov.institution)}</dt>
              <dd>{metadata.institution}</dd>
            </div>
          )}
          {metadata.instructors.length > 0 && (
            <div>
              <dt>Instructors {badge(prov.instructors)}</dt>
              <dd>{metadata.instructors.join(', ')}</dd>
            </div>
          )}
          {metadata.durationMinutes !== null && (
            <div>
              <dt>Duration {badge(prov.durationMinutes)}</dt>
              <dd>{Math.round(metadata.durationMinutes / 60)} hours</dd>
            </div>
          )}
        </dl>
      )}

      {(metadata.modules.length > 0 || metadata.lessons.length > 0) && (
        <div className="field">
          <label>
            Course outline {result.syllabusFound ? '' : '(no syllabus vocabulary detected)'}
            {metadata.draftOutline && (
              <span className="muted"> · {metadata.draftOutline.pagesRetrieved} page(s) · sources: {metadata.draftOutline.sources.join(', ')}</span>
            )}
          </label>
          <ul className="task-view-list">
            {metadata.draftOutline
              ? metadata.draftOutline.modules.map((m, mi) => (
                  <li key={`dm-${mi}`}>
                    <span className="task-view-title"><strong>{m.title}</strong></span>
                    <ul className="task-view-list">
                      {m.lessons.map((l, li) => (
                        <li key={`dl-${mi}-${li}`}>
                          <span className="task-view-title">{l.title}</span>
                          <span className="task-view-meta muted">{l.durationMinutes !== null ? `${l.durationMinutes} min` : 'no estimate'} · {prov.modules === 'permitted_public_metadata' ? 'source-stated' : 'unverified'}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))
              : (
                <>
                  {metadata.modules.map((m) => (
                    <li key={`m-${m}`}><span className="task-view-title">{m}</span> {badge(prov.modules)}</li>
                  ))}
                  {metadata.lessons.map((l) => (
                    <li key={`l-${l}`}><span className="task-view-title">{l}</span> {badge(prov.lessons)}</li>
                  ))}
                </>
              )}
          </ul>
        </div>
      )}

      <div className="wizard-inline-actions">
        {metadata.draftOutline && metadata.draftOutline.modules.length > 0 && metadata.metadataStoragePermitted && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onOutlineImported({
                modules: metadata.draftOutline!.modules,
                sources: metadata.draftOutline!.sources,
                url: metadata.url,
                retrievalMethod: metadata.retrievalMethod,
                retrievedAt: metadata.retrievedAt,
              })
            }
          >
            Import this outline as an editable draft →
          </button>
        )}
        {!editable && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setEditable(true);
              setEditedTitle(metadata.title ?? '');
              setEditedDescription(metadata.description ?? '');
            }}
          >
            Edit extracted information
          </button>
        )}
        {editable && (
          <button type="button" className="btn btn-secondary" onClick={() => setEditable(false)}>
            Done editing
          </button>
        )}
        <a
          href={metadata.url}
          target="_blank"
          rel="noreferrer noopener"
          className="btn btn-secondary"
        >
          Open Course Page ↗
        </a>
        {metadata.aiProcessingPermitted && metadata.metadataStoragePermitted ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={structuredMaterial.length === 0}
            onClick={() => {
              // AI + storage both permitted: pass the reviewed material to
              // the standard structuring flow.
              const material = `${editedTitle}\n\n${editedDescription}\n\n${structuredMaterial.join('\n')}`;
              onUrlSaved(metadata.url);
              setPasteText(material);
              onPasteContinue(material);
            }}
          >
            Auto-structure course (AI refinement) →
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              // Storage/AI not permitted for API-derived fields: save only
              // the link; the user enters their own authorised material.
              onUrlSaved(metadata.url);
              onPasteContinue('');
            }}
          >
            Save link & add my own course details →
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => onUrlSaved(metadata.url)}>
          Save link & enter manually →
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ Stage 2: Details

function DetailsStage({
  draft,
  setProvenanced,
}: {
  draft: CourseDraft;
  setProvenanced: (key: ProvenancedKey, value: string | number | null) => void;
}) {
  return (
    <div className="wizard-fields">
      <div className="field">
        <label htmlFor="wiz-title">Course title <span className="required">*</span></label>
        <input
          id="wiz-title"
          type="text"
          required
          value={draft.title.value ?? ''}
          onChange={(e) => setProvenanced('title', e.target.value || null)}
        />
        <ProvenanceChip provenance={draft.title.provenance} />
      </div>

      <div className="field-grid">
        <div className="field">
          <label htmlFor="wiz-provider">Provider or institution</label>
          <input
            id="wiz-provider"
            type="text"
            value={draft.provider.value ?? ''}
            onChange={(e) => setProvenanced('provider', e.target.value || null)}
          />
        </div>
        <div className="field">
          <label htmlFor="wiz-language">Language</label>
          <input
            id="wiz-language"
            type="text"
            placeholder="e.g. English"
            value={draft.language.value ?? ''}
            onChange={(e) => setProvenanced('language', e.target.value || null)}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="wiz-description">Description</label>
        <textarea
          id="wiz-description"
          rows={4}
          value={draft.description.value ?? ''}
          onChange={(e) => setProvenanced('description', e.target.value || null)}
        />
      </div>

      <div className="field">
        <label htmlFor="wiz-format">Learning format</label>
        <select
          id="wiz-format"
          value={draft.format.value ?? ''}
          onChange={(e) => setProvenanced('format', e.target.value || null)}
        >
          <option value="">Unspecified</option>
          <option value="self-paced">Self-paced online</option>
          <option value="cohort">Cohort / scheduled</option>
          <option value="hybrid">Hybrid</option>
          <option value="in-person">In person</option>
        </select>
      </div>

      {draft.sourceUrl && (
        <p className="muted source-ref">
          Course reference: <a href={draft.sourceUrl} target="_blank" rel="noreferrer noopener">{draft.sourceUrl}</a>
          <br />Saved as a reference only — LearnFlow did not retrieve this page.
        </p>
      )}
      {draft.sourceDocumentName && (
        <p className="muted source-ref">Source document: {draft.sourceDocumentName} (processed locally)</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Stage 3: Structure

function ModuleOutlineStage({
  draft,
  updateDraft,
}: {
  draft: CourseDraft;
  updateDraft: (patch: Partial<CourseDraft>) => void;
}) {
  const { modules } = draft;

  const addModule = () => {
    const next: ModuleDraft = {
      localId: nextLocalId('mod'),
      title: '',
      description: { value: null, provenance: 'unknown' },
      sortOrder: modules.length,
      estimatedMinutes: { value: null, provenance: 'unknown' },
      tasks: [],
    };
    updateDraft({ modules: [...modules, next] });
  };

  const updateModule = (index: number, patch: Partial<ModuleDraft>) => {
    updateDraft({ modules: modules.map((m, i) => (i === index ? { ...m, ...patch } : m)) });
  };

  const removeModule = (index: number) => {
    updateDraft({
      modules: modules.filter((_, i) => i !== index).map((m, i) => ({ ...m, sortOrder: i })),
    });
  };

  const moveModule = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= modules.length) return;
    const reordered = [...modules];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    updateDraft({ modules: reordered.map((m, i) => ({ ...m, sortOrder: i })) });
  };

  return (
    <div className="structure-stage">
      <div className="modules-header">
        <h3>Modules</h3>
        <button type="button" className="btn btn-secondary" onClick={addModule}>
          Add module
        </button>
      </div>

      {modules.length === 0 && (
        <p className="muted">No modules yet. Add at least one module or task before continuing.</p>
      )}

      {modules.map((mod, index) => (
        <fieldset key={mod.localId} className="module-editor glass-inner">
          <legend>Module {index + 1}</legend>
          <div className="module-actions">
            <div className="module-move">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => moveModule(index, -1)}
                disabled={index === 0}
                aria-label={`Move module ${index + 1} up`}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => moveModule(index, 1)}
                disabled={index === modules.length - 1}
                aria-label={`Move module ${index + 1} down`}
              >
                ↓
              </button>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => removeModule(index)}
              aria-label={`Remove module ${index + 1}`}
            >
              Remove
            </button>
          </div>

          <div className="field">
            <label htmlFor={`w-mod-title-${mod.localId}`}>Module title</label>
            <input
              id={`w-mod-title-${mod.localId}`}
              type="text"
              value={mod.title}
              onChange={(e) => updateModule(index, { title: e.target.value })}
            />
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor={`w-mod-desc-${mod.localId}`}>Description</label>
              <input
                id={`w-mod-desc-${mod.localId}`}
                type="text"
                value={mod.description.value ?? ''}
                onChange={(e) =>
                  updateModule(index, {
                    description: { value: e.target.value || null, provenance: 'user_entered' },
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor={`w-mod-min-${mod.localId}`}>Estimated minutes</label>
              <input
                id={`w-mod-min-${mod.localId}`}
                type="number"
                min={0}
                step={5}
                value={mod.estimatedMinutes.value ?? ''}
                onChange={(e) =>
                  updateModule(index, {
                    estimatedMinutes: {
                      value: e.target.value === '' ? null : Number(e.target.value),
                      provenance: 'user_entered',
                    },
                  })
                }
              />
            </div>
          </div>

          <p className="muted">
            {mod.tasks.length} lesson{mod.tasks.length === 1 ? '' : 's'} — edit them in the next step.
          </p>
        </fieldset>
      ))}
    </div>
  );
}

/** Stage 4: lessons/assessments for one selected module. */
function LessonsStage({
  draft,
  updateDraft,
}: {
  draft: CourseDraft;
  updateDraft: (patch: Partial<CourseDraft>) => void;
}) {
  const { modules } = draft;
  const [selected, setSelected] = useState(0);
  const safeIndex = Math.min(selected, Math.max(0, modules.length - 1));
  const mod = modules[safeIndex];

  const updateModule = (index: number, patch: Partial<ModuleDraft>) => {
    updateDraft({ modules: modules.map((m, i) => (i === index ? { ...m, ...patch } : m)) });
  };

  if (!mod) {
    return (
      <div className="structure-stage">
        <p className="muted">
          No modules yet — go back one step to add the module outline first.
        </p>
      </div>
    );
  }

  const totalMinutes = mod.tasks.reduce(
    (sum, t) => sum + (t.estimatedMinutes.value ?? 0),
    0,
  );

  return (
    <div className="structure-stage">
      {modules.length > 1 && (
        <div className="field">
          <label htmlFor="w-lesson-module">Module</label>
          <select
            id="w-lesson-module"
            value={safeIndex}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {modules.map((m, i) => (
              <option key={m.localId ?? i} value={i}>
                Module {i + 1}: {m.title || '(untitled)'} — {m.tasks.length} lesson{m.tasks.length === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="muted">
        Module {safeIndex + 1} · {mod.tasks.length} lesson{mod.tasks.length === 1 ? '' : 's'}
        {totalMinutes > 0 ? ` · ${totalMinutes} min total` : ''}
      </p>
      <TaskListEditor
        tasks={mod.tasks}
        onChange={(tasks) => updateModule(safeIndex, { tasks })}
      />
    </div>
  );
}

function TaskListEditor({
  tasks,
  onChange,
}: {
  tasks: TaskDraft[];
  onChange: (tasks: TaskDraft[]) => void;
}) {
  const addTask = () => {
    onChange([
      ...tasks,
      {
        localId: nextLocalId('task'),
        title: '',
        sortOrder: tasks.length,
        estimatedMinutes: { value: null, provenance: 'unknown' },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        completedMinutes: 0,
      },
    ]);
  };

  const updateTask = (index: number, patch: Partial<TaskDraft>) => {
    onChange(tasks.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const removeTask = (index: number) => {
    onChange(tasks.filter((_, i) => i !== index).map((t, i) => ({ ...t, sortOrder: i })));
  };

  return (
    <div className="task-list">
      <div className="task-list-header">
        <h4>Lessons / assignments</h4>
        <div className="wizard-inline-actions">
          {tasks.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => onChange([])}>
              Delete all
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={addTask}>
            Add task
          </button>
        </div>
      </div>
      {tasks.length === 0 && <p className="muted">No tasks in this module yet.</p>}
      {tasks.map((task, index) => (
        <div key={task.localId} className="task-editor-row">
          <div className="field">
            <label htmlFor={`w-task-${task.localId}`}>Task {index + 1}</label>
            <input
              id={`w-task-${task.localId}`}
              type="text"
              value={task.title}
              onChange={(e) => updateTask(index, { title: e.target.value })}
            />
          </div>
          <div className="field task-minutes">
            <label htmlFor={`w-task-min-${task.localId}`}>Minutes</label>
            <input
              id={`w-task-min-${task.localId}`}
              type="number"
              min={0}
              step={5}
              value={task.estimatedMinutes.value ?? ''}
              onChange={(e) =>
                updateTask(index, {
                  estimatedMinutes: {
                    value: e.target.value === '' ? null : Number(e.target.value),
                    provenance: 'user_entered',
                  },
                })
              }
            />
          </div>
          <button
            type="button"
            className="btn btn-ghost task-remove"
            onClick={() => removeTask(index)}
            aria-label={`Remove task ${index + 1}`}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ Stage 4: Workload

function WorkloadStage({
  draft,
  setProvenanced,
}: {
  draft: CourseDraft;
  setProvenanced: (key: ProvenancedKey, value: string | number | null) => void;
}) {
  return (
    <div className="wizard-fields">
      <div className="field-grid">
        <div className="field">
          <label htmlFor="w-hours">Estimated total study hours</label>
          <input
            id="w-hours"
            type="number"
            min={0}
            step={1}
            value={draft.estimatedTotalMinutes.value !== null ? draft.estimatedTotalMinutes.value / 60 : ''}
            onChange={(e) => {
              const hours = e.target.value === '' ? null : Number(e.target.value);
              setProvenanced('estimatedTotalMinutes', hours === null ? null : Math.round(hours * 60));
            }}
          />
          <ProvenanceChip provenance={draft.estimatedTotalMinutes.provenance} />
        </div>
        <div className="field">
          <label htmlFor="w-weekly">Estimated weekly workload hours</label>
          <input
            id="w-weekly"
            type="number"
            min={0}
            step={1}
            value={draft.weeklyWorkloadMinutes.value !== null ? draft.weeklyWorkloadMinutes.value / 60 : ''}
            onChange={(e) => {
              const hours = e.target.value === '' ? null : Number(e.target.value);
              setProvenanced('weeklyWorkloadMinutes', hours === null ? null : Math.round(hours * 60));
            }}
          />
          <ProvenanceChip provenance={draft.weeklyWorkloadMinutes.provenance} />
        </div>
      </div>
      <p className="muted">
        These are course estimates, not fixed scheduling commitments. Unknown estimates stay blank — nothing is invented.
      </p>
    </div>
  );
}

/** Stage 6: course dates & prerequisites (optional fields, cross-validated). */
function TimelineStage({
  draft,
  setProvenanced,
}: {
  draft: CourseDraft;
  setProvenanced: (key: ProvenancedKey, value: string | number | null) => void;
}) {
  return (
    <div className="wizard-fields">
      <div className="field-grid">
        <div className="field">
          <label htmlFor="w-start">Course start date</label>
          <input
            id="w-start"
            type="date"
            value={draft.startDate.value ?? ''}
            onChange={(e) => setProvenanced('startDate', e.target.value || null)}
          />
        </div>
        <div className="field">
          <label htmlFor="w-end">Course end date</label>
          <input
            id="w-end"
            type="date"
            value={draft.endDate.value ?? ''}
            onChange={(e) => setProvenanced('endDate', e.target.value || null)}
          />
        </div>
      </div>

      <div className="field-grid">
        <div className="field">
          <label htmlFor="w-target">Target completion date</label>
          <input
            id="w-target"
            type="date"
            value={draft.targetCompletionDate.value ?? ''}
            onChange={(e) => setProvenanced('targetCompletionDate', e.target.value || null)}
          />
        </div>
        <div className="field">
          <label htmlFor="w-assessment">Assessment / assignment deadline</label>
          <input
            id="w-assessment"
            type="date"
            value={draft.assessmentDeadline.value ?? ''}
            onChange={(e) => setProvenanced('assessmentDeadline', e.target.value || null)}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="w-prereq">Prerequisites & other constraints</label>
        <textarea
          id="w-prereq"
          rows={3}
          value={draft.prerequisites.value ?? ''}
          onChange={(e) => setProvenanced('prerequisites', e.target.value || null)}
        />
      </div>

      <p className="muted">All fields are optional — dates absent from the course source stay blank.</p>
    </div>
  );
}

// ------------------------------------------------------------ Stage 7: Timetable

/**
 * Weekly study availability — a USER-LEVEL planner preference managed via
 * the existing planner repository. Never stored inside CourseDraft and
 * never duplicated per course. Skippable: an empty timetable never blocks
 * saving a course.
 */
function TimetableStage() {
  const { user } = useAuth();
  const [windows, setWindows] = useState<WeeklyAvailabilityWindow[]>([]);
  const [timezone, setTimezone] = useState<string>('');
  const [weekday, setWeekday] = useState(1);
  const [start, setStart] = useState('19:00');
  const [end, setEnd] = useState('21:00');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [windowError, setWindowError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ weeklyWindows }, prefs] = await Promise.all([
          loadAvailability(user.uid),
          loadStudyPreferences(user.uid),
        ]);
        if (cancelled) return;
        setWindows(weeklyWindows);
        setTimezone(prefs.timezone);
      } catch {
        if (!cancelled) setLoadError('Existing availability could not be loaded. You can continue — manage windows later in Settings.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleAdd = async () => {
    if (!user || busy) return;
    const validation = validateAvailabilityWindow({ localStart: start, localEnd: end });
    if (validation.length > 0) {
      setWindowError(validation[0]);
      return;
    }
    setWindowError(null);
    setBusy(true);
    const win: WeeklyAvailabilityWindow = {
      id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weekday,
      localStart: start,
      localEnd: end,
      isActive: true,
    };
    try {
      await saveWeeklyWindow(user.uid, win);
      setWindows((prev) =>
        [...prev, win].sort((a, b) => a.weekday - b.weekday || a.localStart.localeCompare(b.localStart)),
      );
      setNotice('Study window saved.');
    } catch {
      setWindowError('Could not save the study window. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (!user || busy) return;
    setBusy(true);
    try {
      await deleteAvailabilityRecord(user.uid, id);
      setWindows((prev) => prev.filter((w) => w.id !== id));
      setNotice('Study window removed.');
    } catch {
      setWindowError('Could not remove the study window. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return (
    <div className="wizard-fields">
      <p className="muted">
        These are your usual study periods across all courses. You can change them later in Settings.
      </p>

      {loadError && (
        <div className="state state-notice" role="status">
          <p>{loadError}</p>
        </div>
      )}
      {notice && (
        <div className="state state-notice" role="status">
          <p>{notice}</p>
        </div>
      )}

      {windows.length > 0 ? (
        <ul className="task-view-list" aria-label="Weekly study windows">
          {windows.map((w) => (
            <li key={w.id}>
              <span>
                <strong>{DAYS[w.weekday] ?? 'Monday'}</strong> · {w.localStart}–{w.localEnd}
              </span>
              <span className="wizard-inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void handleRemove(w.id)} disabled={busy}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No weekly study windows yet. Add one below, or skip this step.</p>
      )}

      <div className="field-grid">
        <div className="field">
          <label htmlFor="w-tt-day">Weekday</label>
          <select id="w-tt-day" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} disabled={busy}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="w-tt-start">Start time</label>
          <input id="w-tt-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label htmlFor="w-tt-end">End time</label>
          <input id="w-tt-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} disabled={busy} />
        </div>
      </div>
      {windowError && (
        <span className="wizard-validation" role="alert">{windowError}</span>
      )}
      <div className="wizard-inline-actions">
        <button type="button" className="btn btn-secondary" onClick={() => void handleAdd()} disabled={busy}>
          Add study window
        </button>
      </div>
      {timezone && <p className="muted">Timezone: {timezone}</p>}
      <p className="muted">You can skip this step — an empty timetable never blocks saving the course.</p>
    </div>
  );
}

// ------------------------------------------------------------ Stage 5: Review

function ReviewStage({
  draft,
  mode,
  jumpTo,
}: {
  draft: CourseDraft;
  mode: WizardMode;
  jumpTo: (target: number) => void;
}) {
  const rows: { label: string; value: string; provenance: string; step: number }[] = [
    {
      label: 'Title',
      value: draft.title.value ?? '—',
      provenance: draft.title.provenance,
      step: stepIndexForKey('basics'),
    },
    {
      label: 'Provider',
      value: draft.provider.value ?? 'Not specified',
      provenance: draft.provider.provenance,
      step: stepIndexForKey('basics'),
    },
    {
      label: 'Description',
      value: draft.description.value ? draft.description.value.slice(0, 120) + (draft.description.value.length > 120 ? '…' : '') : 'Not specified',
      provenance: draft.description.provenance,
      step: stepIndexForKey('basics'),
    },
    {
      label: 'Format',
      value: draft.format.value ?? 'Unspecified',
      provenance: draft.format.provenance,
      step: stepIndexForKey('basics'),
    },
    {
      label: 'Language',
      value: draft.language.value ?? 'Unspecified',
      provenance: draft.language.provenance,
      step: stepIndexForKey('basics'),
    },
    {
      label: 'Total estimate',
      value: draft.estimatedTotalMinutes.value !== null ? `${Math.round(draft.estimatedTotalMinutes.value / 60)} hours` : 'No estimate',
      provenance: draft.estimatedTotalMinutes.provenance,
      step: stepIndexForKey('workload'),
    },
    {
      label: 'Weekly workload',
      value: draft.weeklyWorkloadMinutes.value !== null ? `${Math.round(draft.weeklyWorkloadMinutes.value / 60)} hours` : 'No estimate',
      provenance: draft.weeklyWorkloadMinutes.provenance,
      step: stepIndexForKey('workload'),
    },
    {
      label: 'Starts',
      value: draft.startDate.value ?? 'Unknown',
      provenance: draft.startDate.provenance,
      step: stepIndexForKey('timeline'),
    },
    {
      label: 'Ends',
      value: draft.endDate.value ?? 'Unknown',
      provenance: draft.endDate.provenance,
      step: stepIndexForKey('timeline'),
    },
    {
      label: 'Assessment deadline',
      value: draft.assessmentDeadline.value ?? 'Unknown',
      provenance: draft.assessmentDeadline.provenance,
      step: stepIndexForKey('timeline'),
    },
  ];

  const taskCount = draft.modules.reduce((sum, m) => sum + m.tasks.length, 0);

  return (
    <div className="review-stage">
      <div className="glass-inner review-section">
        <div className="review-section-header">
          <h3>Course details</h3>
          <button type="button" className="link" onClick={() => jumpTo(stepIndexForKey('basics'))}>Edit</button>
        </div>
        <dl className="review-list">
          {rows.slice(0, 5).map((row) => (
            <ReviewRow key={row.label} row={row} />
          ))}
        </dl>
      </div>

      <div className="glass-inner review-section">
        <div className="review-section-header">
          <h3>Structure — {draft.modules.length} module{draft.modules.length === 1 ? '' : 's'}, {taskCount} task{taskCount === 1 ? '' : 's'}</h3>
          <button type="button" className="link" onClick={() => jumpTo(stepIndexForKey('modules'))}>Edit</button>
        </div>
        {draft.modules.map((mod, i) => (
          <div key={mod.localId} className="review-module">
            <p className="review-module-title">
              Module {i + 1}: {mod.title || <em>(untitled)</em>}
              {mod.estimatedMinutes.value !== null && (
                <span className="muted"> · {mod.estimatedMinutes.value} min</span>
              )}
            </p>
            <ul className="task-view-list">
              {mod.tasks.map((task) => (
                <li key={task.localId}>
                  <span className="task-view-title">{task.title || <em>(untitled)</em>}</span>
                  <span className="task-view-meta muted">
                    {task.estimatedMinutes.value !== null ? `${task.estimatedMinutes.value} min` : 'no estimate'}
                    {task.dueDate.value ? ` · due ${task.dueDate.value}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {draft.modules.length === 0 && <p className="muted">No modules.</p>}
      </div>

      <div className="glass-inner review-section">
        <div className="review-section-header">
          <h3>Workload & timeline</h3>
          <button type="button" className="link" onClick={() => jumpTo(stepIndexForKey('workload'))}>Edit</button>
        </div>
        <dl className="review-list">
          {rows.slice(5).map((row) => (
            <ReviewRow key={row.label} row={row} />
          ))}
        </dl>
      </div>

      {draft.additionalDetected && draft.additionalDetected.length > 0 && (
        <div className="glass-inner review-section">
          <div className="review-section-header">
            <h3>Additional detected information</h3>
          </div>
          <p className="muted">
            Recognised in the source but without a dedicated form field. Included with the
            saved course for reference — edit or ignore as you see fit.
          </p>
          <dl className="review-list">
            {draft.additionalDetected.map((entry, i) => (
              <div className="review-row" key={`${entry.label}-${i}`}>
                <dt>{entry.label} <span className="chip">{entry.provenance.replace('_', ' ')}</span></dt>
                <dd>{entry.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {draft.githubMetadata && (
        <div className="glass-inner review-section">
          <div className="review-section-header">
            <h3>GitHub Source &amp; Attribution</h3>
          </div>
          <dl className="review-list">
            <div className="review-row">
              <dt>Repository</dt>
              <dd>{draft.githubMetadata.owner}/{draft.githubMetadata.repo}</dd>
            </div>
            <div className="review-row">
              <dt>Branch &amp; Commit</dt>
              <dd>{draft.githubMetadata.branch} @ <code>{draft.githubMetadata.commitSha.slice(0, 7)}</code></dd>
            </div>
            <div className="review-row">
              <dt>Licence</dt>
              <dd>{draft.sourceLicense ?? 'Not stated'}</dd>
            </div>
            {draft.sourceAttribution && (
              <div className="review-row">
                <dt>Attribution</dt>
                <dd>{draft.sourceAttribution}</dd>
              </div>
            )}
          </dl>
          {draft.assumptions.length > 0 && (
            <div className="state state-notice" role="status">
              {draft.assumptions.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'edit' && (
        <p className="muted">Saving applies your changes to the existing course — no duplicate records are created.</p>
      )}
    </div>
  );
}

function ReviewRow({ row }: { row: { label: string; value: string; provenance: string } }) {
  return (
    <div className="review-row">
      <dt>{row.label}</dt>
      <dd>
        <span className="review-value">{row.value}</span>
        <span className="chip chip-provenance">{PROVENANCE_LABELS[row.provenance] ?? 'Unspecified'}</span>
      </dd>
    </div>
  );
}

// ------------------------------------------------------------ AI panel

function AiPanel({
  state,
  progress,
  text,
  consent,
  error,
  available,
  deterministicApplied,
  deterministicNote,
  onConsent,
  onRun,
  onText,
  onSkip,
}: {
  state: 'offer' | 'running' | 'error';
  progress: { stage: string; done: number; total: number | null } | null;
  text: string;
  consent: boolean;
  error: string | null;
  available: boolean;
  /** Deterministic structure is already applied to the draft (Phase 5E.1:
   *  the AI path is OPTIONAL refinement — quota exhaustion never blocks
   *  a usable, structured result). */
  deterministicApplied: boolean;
  deterministicNote: string | null;
  onConsent: (v: boolean) => void;
  onRun: () => void;
  onText: (v: string) => void;
  onSkip: () => void;
}) {
  return (
    <div className="glass-container ai-panel">
      <div className="glass-inner">
        <h3>Auto-structure course</h3>
        <p className="muted">Optional — you can fill everything in yourself.</p>
        {!available && (
          <p className="form-notice">AI structuring is not available right now. Continue manually.</p>
        )}
        {available && (
          <>
            <div className="field">
              <label htmlFor="wiz-ai-text">Source text</label>
              <textarea
                id="wiz-ai-text"
                rows={5}
                value={text}
                onChange={(e) => onText(e.target.value)}
              />
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => onConsent(e.target.checked)}
                disabled={state === 'running'}
              />
              <span>
                I have the right to process this text and consent to sending it to the
                configured AI provider (Google Gemini) for structuring.
              </span>
            </label>
            {state === 'error' && error && (
              deterministicApplied ? (
                <div className="state state-notice" role="status">
                  <p>
                    <strong>AI structuring was not run</strong> ({error}) — your course is
                    still fully structured deterministically and ready to use.
                  </p>
                  {deterministicNote && <p className="muted">{deterministicNote}</p>}
                  <p className="muted">
                    Continue to the next steps to review the extracted modules, or edit any
                    field yourself. You can retry AI refinement later (e.g. after the daily
                    quota resets) via "Re-run structuring".
                  </p>
                </div>
              ) : (
                <ErrorMessage message={error} />
              )
            )}
            <div className="wizard-inline-actions">
              <button type="button" className="btn btn-ghost" onClick={onSkip}>
                Skip — I'll enter it myself
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!consent || state === 'running' || text.trim().length === 0}
                onClick={onRun}
              >
                {state === 'running' ? 'Structuring…' : 'Auto-structure course'}
              </button>
            </div>
          </>
        )}
        {state === 'running' && progress && (
          <div className="state" role="status" aria-live="polite">
            <p>
              <strong>{progress.stage}…</strong>
              {progress.total !== null && progress.done > 0 && (
                <span className="muted">
                  {' '}— section {progress.done} of {progress.total} complete
                </span>
              )}
            </p>
            <p className="muted">
              Actual progress based on completed section requests — no estimate.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ helpers

type ProvenancedField = { value: string | number | null; provenance: string };
type ProvenancedKey = {
  [K in keyof CourseDraft]: CourseDraft[K] extends ProvenancedField ? K : never;
}[keyof CourseDraft];

function ProvenanceChip({ provenance }: { provenance: string }) {
  return <span className="chip chip-provenance">{PROVENANCE_LABELS[provenance] ?? 'Unspecified'}</span>;
}

function rebuildDraft(data: {
  course: {
    title: string; provider: string | null; description: string | null; language: string | null;
    format: string | null; prerequisites: string | null; startDate: string | null;
    endDate: string | null; targetCompletionDate: string | null; assessmentDeadline: string | null;
    estimatedTotalMinutes: number | null; weeklyWorkloadMinutes: number | null;
    sourceType: string; sourceUrl: string | null; sourceDocumentName: string | null;
    sourceAuthor?: string | null; sourceLicense?: string | null; sourceAttribution?: string | null;
    githubMetadata?: CourseDraft['githubMetadata'];
  };
  modules: { id: string; title: string; description: string | null; estimatedMinutes: number | null }[];
  tasks: { id: string; moduleId: string | null; title: string; estimatedMinutes: number | null; dueDate: string | null; sourcePage: number | null; sourceUrl?: string | null; completedMinutes: number }[];
}): CourseDraft {
  const base = emptyManualDraft();
  const user = 'user_entered' as const;
  return {
    ...base,
    sourceType: (data.course.sourceType as CourseDraft['sourceType']) ?? 'manual',
    sourceUrl: data.course.sourceUrl,
    sourceDocumentName: data.course.sourceDocumentName,
    sourceAuthor: data.course.sourceAuthor ? { value: data.course.sourceAuthor, provenance: 'source_stated' } : base.sourceAuthor,
    sourceLicense: data.course.sourceLicense ?? null,
    sourceAttribution: data.course.sourceAttribution ?? null,
    githubMetadata: data.course.githubMetadata ?? null,
    title: { value: data.course.title, provenance: user },
    provider: { value: data.course.provider, provenance: user },
    description: { value: data.course.description, provenance: user },
    language: { value: data.course.language, provenance: user },
    format: { value: data.course.format, provenance: user },
    prerequisites: { value: data.course.prerequisites, provenance: user },
    startDate: { value: data.course.startDate, provenance: user },
    endDate: { value: data.course.endDate, provenance: user },
    targetCompletionDate: { value: data.course.targetCompletionDate, provenance: user },
    assessmentDeadline: { value: data.course.assessmentDeadline, provenance: user },
    estimatedTotalMinutes: { value: data.course.estimatedTotalMinutes, provenance: user },
    weeklyWorkloadMinutes: { value: data.course.weeklyWorkloadMinutes, provenance: user },
    modules: data.modules.map((m, i) => ({
      localId: m.id,
      title: m.title,
      description: { value: m.description, provenance: user },
      sortOrder: i,
      estimatedMinutes: { value: m.estimatedMinutes, provenance: user },
      tasks: data.tasks
        .filter((t) => t.moduleId === m.id)
        .map((t, j) => ({
          localId: t.id,
          title: t.title,
          sortOrder: j,
          estimatedMinutes: { value: t.estimatedMinutes, provenance: user },
          dueDate: { value: t.dueDate, provenance: user },
          sourcePage: t.sourcePage,
          sourceUrl: t.sourceUrl ?? null,
          completedMinutes: t.completedMinutes,
        })),
    })),
  };
}
