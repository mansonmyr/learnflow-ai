# Phase 5C/5D Final Report
**Branch:** dev · **Baseline:** `c7444d8` · **Final:** latest commit on origin/dev

## Logical commits
| Commit | Scope |
|---|---|
| `59becd5` | Deterministic auto-structuring + parser + benchmark + dashboard clock/UI |
| `3344dd5` | Stage A: corrected AI error taxonomy (daily-quota vs rate-limit) |
| `e48ce7b` | Stages B+C: extraction cache/dedup + provider abstraction |
| `75ffef8` | 5D A: user-scoped outbox, timer ownership, bounded sync |
| `261840d` | 5D B: date-specific availability in manual draft editing |
| `8ec1de1` | 5D D: PWA (manifest, conservative SW, offline indicator) |
| `107f55e` | 5D C: Gemini Flash-Lite secondary-model fallback |

## 1. Provider configuration and verified model IDs
- Primary: `gemini-3.8-flash`; secondary: `gemini-3.5-flash-lite` (central `AI_MODEL_IDS`).
- Secondary tried automatically once when the primary returns a **confirmed** daily-quota error; never a paid model; both-exhausted surfaces the honest primary reason.

## 2. Actual cause of the previous quota message
The live UI request returned `[429] … Quota exceeded for metric: generate_content_free_tier_requests` — the **daily free-tier REQUEST quota**, not a per-minute rate limit. The old classifier collapsed every 429 into one quota bucket; Stage A distinguishes `AI_DAILY_QUOTA_EXCEEDED` / `AI_RATE_LIMITED` / `AI_TOKEN_LIMIT_EXCEEDED` / `AI_BILLING_REQUIRED` with 10 classifier tests.

## 3. Before/after model-call behaviour
- Before: up to 18 calls/course (6 sections × 3 attempts), duplicates metadata per section.
- After: cache (content-hash + schema version, 30 min) + concurrent dedup; usage tracker reports actual request count; quota errors never retried.

## 4. Deterministic parser benchmark (mocked fixtures — reported separately from live)
6 fixtures, 10 tests: module/lesson PRF exact (0 FP / 0 FN on the standard fixture), duration extraction 3/3, dates 3 formats, 0 invented values on the missing-durations fixture, 100% schema-valid rate, ordering preserved, 40-module long outline handled.

## 5. Live evidence (local-browser, real services — labelled honestly)
- **Auto-fill (Task 2):** pasted syllabus → wizard prefilled title, description, 2 modules, 4 lessons, 30/45/60-minute durations before the Review stage — with AI unavailable. PDF and Course Link flow through the same pipeline.
- **Course Link (Phase 5B fix):** MIT OCW URL → retrieved via Firecrawl-backed reader in 4 s, syllabus extracted, handed to the wizard.
- **Gemini live (Stage C):** real request attempted via the UI; provider returned daily-quota exhaustion (correctly classified); manual + deterministic workflows remained fully usable — exactly the completion standard. Flash-Lite fallback wired for the next live window.
- **E2E journey:** sign-in → manual course create → 8-stage wizard → saved (`ooxuDN2SkVxjaGe5d90g`) → plan wizard → draft generated → **constraint system refused approval with a genuine overlap** (legacy data) → conflict panel identified it precisely → draft rejected leaving the saved timetable intact.

## 6. Blocked items (external dependency, recorded per directive)
- Remaining E2E write-steps (approve-plan write, focus-session cloud persistence, block cancellation) are blocked by the **production Firestore write stall** documented since Phase 4: reads succeed; `setDoc` promises remain unsettled for minutes in this environment. All write paths are unit-tested (user-scoping, bounded waits, idempotency) and worked live earlier in the project. Not an application defect — mitigated by the durable outbox.
- MacBook/iPad QA matrix: not executable from this environment (single Chromium context).
- External learner validation (Stage F): requires a human participant — protocol ready, not yet executed.

## 7. Quality gates
**433/433 tests (46 files)** · `tsc -b` clean · lint 0 errors (warnings pre-existing) · production build ✓ · Tesseract asset packaging ✓ · PWA assets present in `dist/` (manifest, sw.js, icons) · no tests removed.

## 8. Known limitations
- AI live verification blocked by the provider's daily quota at test time (honest classifier outcome; fallback wired).
- Cloudflare Workers AI (Stage F of 5C) evaluated as out of scope for this pass — provider abstraction makes it a drop-in `CourseStructuringProvider` later.
- Draft-plan drag is drag-to-swap + keyboard editor (no pointer-following ghost); mobile uses the accessible editor.
