# Phase 2 Acceptance — Controlled Live Tests

These scripts are prepared but **not executed** where they consume Gemini quota.
They run only when you authorise the retry and the free-tier quota has reset.

---

## 1. Controlled live AI acceptance test (one PMM030 run)

**Prerequisite:** you authorise the run and the Firebase Gemini free-tier daily
quota is available. **One controlled run only** — no repeated attempts.

**Request-count expectation (calculated, not guessed):** the PMM030 syllabus
extracts to approximately **15,133 characters (~3,783 tokens)**. The section
splitter caps requests at **12,000 characters each** and **6 requests per
extraction** (paragraph-boundary splitting, sentence-boundary fallback), so a
full PMM030 run issues **exactly 2 model requests** (15,133 / 12,000 → 2
sections). The single controlled test therefore comprises **2 underlying model
requests**. If the first request returns HTTP 429, the run stops immediately —
no retries, no further requests.

Steps (I execute these when you say "run the AI acceptance test"):

1. Start the dev server and open the course wizard.
2. Provide the PMM030 syllabus text by extracting it locally from your PDF
   (the document stays on your machine; only the consented text goes to the
   AI request).
3. Give consent, click **Structure with AI**, and record:
   - HTTP status from the Firebase AI Logic gateway
     (`firebasevertexai.googleapis.com`, POST `generateContent`)
   - App Check verification (token attached and accepted)
   - End-to-end latency (model request → validated draft)
4. Verify the structured draft (title, workload, module list) appears in
   stage 2 with provenance labels.
5. Edit at least one generated field (e.g. change a module title).
6. Complete the wizard and confirm & save.
7. Reopen the saved course from My Courses and verify persistence.
8. Verify in Firestore that exactly one course, its modules and tasks exist
   (no duplicate records from the edit).

**Pass criteria:** structured draft is schema-valid and editable; save
succeeds; reopen shows the edited field; no duplicate records.
**Do not claim pass before every step is observed.**

If the quota is still exhausted (HTTP 429), the test stops and reports —
no retries that would burn quota.

---

## 2. Safari manual PDF test (your task)

On macOS Safari:

1. Start the app: from the repo's `app/` directory run `npm run dev`, then
   open `http://localhost:5173/courses/new/wizard` and sign in.
2. On **Stage 1 — Course source**, choose **Upload a PDF**.
3. Select a real syllabus PDF from your own files (a ~6-page selectable-text
   spec is ideal; the committed test fixtures in
   `app/tests/fixtures/` are synthetic and can also be used).
4. Verify:
   - the file is accepted (no size/type error),
   - extraction progress is shown ("Reading the PDF…" → "Extracting — page x of N"),
   - the wizard advances to **Stage 2 — Course details**.
5. Check the extracted content at Stage 2 (course title and workload fields
   populated where the source states them; the AI panel offers structuring —
   skip it and enter fields manually if quota is unavailable).
6. Continue through the wizard (structure → workload → review) and confirm
   the extracted content is editable at every stage.
7. Report: did selection, progress, completion, and editability all work?
   Any error message verbatim?

Also try a large PDF (100–200 pages): it should be **accepted** under the
200-page limit, extract within a few seconds, and show page-count progress.

---

## 3. Coverage notes (reported rules)

PDF extraction:
- Limits: 15 MB, 200 pages, selectable text only (no OCR).
- Progress: one update per page; cancellation checked before each page.
- Image-only pages: extracted as empty; a PDF with **no** textful pages is
  rejected with a "scanned document" fallback. Pages that contain no text
  are reported as such — the app never claims to have read them.

AI section processing (when a live run is authorised):
- Global input guard: source text up to **250,000 characters** is accepted
  for AI structuring; anything larger is rejected before any request.
- Hard limit: **every** model request contains at most 12,000 characters of
  source text — including the final one. Overflow beyond the 6-request
  budget is omitted, never merged into an oversized request.
- Maximum model requests per extraction: **6** — so at most
  **72,000 characters** of source text are submitted (6 × 12,000).
  The fixed per-section instruction boilerplate (~180 chars) is not source
  text and is additional.
- Splits at paragraph boundaries; oversized paragraphs split at sentence
  boundaries; a single sentence longer than the cap is hard-cut.
- If the text exceeds 6 sections, the saved draft carries an explicit
  assumption stating exactly how many characters were analysed, the
  percentage, and how many were omitted, plus a `partial_coverage`
  missing-field entry — partial coverage is visible, never silent.
- Every merged section result passes full schema validation; module/task
  local ids are namespaced per section so duplicates are impossible.
- The ENEB 194-page document (≈200k extracted characters) is **accepted**
  by the service and processed partially: 6 capped requests (~72k chars,
  ~36%), the remainder omitted and reported. Full-document structuring is
  not claimed.

Worked example: a 194-page textbook PDF (~188k extracted chars) needs 16
12k-char sections; only 6 are submitted (72k chars, ~38%), the remainder is
omitted and the warning states both numbers.
