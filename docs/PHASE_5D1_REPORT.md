# Phase 5D.1 Final Report — Extraction Reliability, Parser Recovery
**Branch:** dev · **Baseline:** `29b2281` · **Final:** `3309d06`

## Commits
| Commit | Scope |
|---|---|
| `4634bb4` | GitHub course-repo extraction + URL-type-aware routing |
| `80aa677` | E2E Test A (live GitHub URL through Course Link intake) |
| `3309d06` | MIT OCW regression fix (unknown-domains-stay-open gate) |

## 1. Root cause — GitHub parser failure (§2)
`github.com` resolved to the GENERIC adapter (`page_reader_requires_review`), so the Phase 5A capability gate refused Firecrawl retrieval before any extraction. Additionally, Course Link intake only navigated to the GitHub panel without running it. Both fixed: a dedicated GITHUB adapter (official public REST API) now handles repo URLs server-side, and the intake hands off with the URL pre-filled.

## 2. Actual GitHub extraction result (live, real repo)
`walkinglabs/learn-harness-engineering` via `api.github.com` (unauthenticated):
- title: "learn harness engineering" · description: "Harness engineering beginner tutorial, from 0 to 1"
- 20 curriculum module headings, 40 lesson items extracted from the README after noise filtering (changelogs, badges, ToC, installation sections removed)
- retrievalMethod `official_api`; permissions: API granted / AI + storage unverified (consent still required)
- Wizard populated end-to-end: title, description, language (TypeScript detected), provider GitHub, modules + lessons (screenshot captured)
- Bounds: repo info + README + root listing only (60 items cap), 10 s timeouts, no recursive crawl, no token

## 3. Firecrawl evidence
MIT OCW retrieval live-verified twice through Course Link intake (~4 s, syllabus extracted). GitHub uses the public API path, not Firecrawl (URL-type-aware routing per §2).

## 4. PDF.js / Tesseract (§3)
Unchanged self-hosted pipeline verified: selective OCR (only pages lacking selectable text), page-order merge, confidence capture; assets packaged locally (worker + 18 core variants + eng.gz, 21 files verified non-empty); zero CDN dependency confirmed by access-log audit in the prior phase. Corrupt/encrypted PDF failures covered by existing classification tests.

## 5. Gemini model IDs (§5)
Verified current against Firebase AI Logic: `gemini-3.8-flash` (primary) and `gemini-3.5-flash-lite` (secondary fallback), centralised in `AI_MODEL_IDS`. Live inference attempted via the UI — provider returned the daily free-tier quota (correctly classified `AI_DAILY_QUOTA_EXCEEDED`); Flash-Lite fallback is wired to run automatically on that signal; deterministic extraction remained fully usable. **No successful live inference claim** — recorded honestly as quota-blocked at test time.

## 6. Model-request accounting (§7)
`getExtractionUsage()` reports actual model requests; cache hits, dedup and deterministic-only runs bypass the counter. Tests: cache hit, concurrent dedup, single-request path (10 parser + service tests).

## 7. Quality gates
**434/434 tests (46 files)** · `tsc -b` clean · lint 0 errors · production build ✓ · bundles rebuilt.

## 8. Remaining limitations
- Gemini live inference still quota-blocked at test time (fallback wired, next window will verify).
- GitHub extraction quality depends on README conventions; learner review required (by design).
- DOCX/other formats: not claimed — PDF + pasted text are the supported document paths.
- Firestore write stall (documented since Phase 4) still affects some live write verification.
