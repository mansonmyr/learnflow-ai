# Phase 2 Acceptance — Controlled Live Tests

These scripts are prepared but **not executed** where they consume Gemini quota.
They run only when you authorise the retry and the free-tier quota has reset.

---

## 1. Controlled live AI acceptance test (one PMM030 run)

**Prerequisite:** you authorise the run and the Firebase Gemini free-tier daily
quota is available. **One request only** — no repeated attempts.

Steps (I execute these when you say "run the AI acceptance test"):

1. Start the dev server and open the course wizard.
2. Paste the PMM030 syllabus text (from your local PDF at
   `~/Downloads/UoL IT Project Management/PMM030-MC_Information_technology_project_management.pdf`,
   extracted locally — the document is not uploaded anywhere except the
   consented AI request).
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

1. Start the app: `cd app && npm run dev`, then open
   `http://localhost:5173/courses/new/wizard` and sign in.
2. On **Stage 1 — Course source**, choose **Upload a PDF**.
3. Select the PMM030 file:
   `~/Downloads/UoL IT Project Management/PMM030-MC_Information_technology_project_management.pdf`
4. Verify:
   - the file is accepted (no size/type error),
   - extraction progress is shown ("Reading the PDF…" → "Extracting — page x of 6"),
   - the wizard advances to **Stage 2 — Course details**.
5. Check the extracted content at Stage 2 (course title should include
   "PMM030 Information technology project management"; the AI panel offers
   structuring — skip it and enter fields manually if quota is unavailable).
6. Continue through the wizard (structure → workload → review) and confirm
   the extracted content is editable at every stage.
7. Report: did selection, progress, completion, and editability all work?
   Any error message verbatim?

Also try the 194-page ENEB PDF
(`~/Documents/Study/ENEB Higher Education in AI/ARTIFICIAL INTELLIGENCE eneb.pdf`,
14.7 MB): it should be **accepted** under the new 200-page limit, extract in
a few seconds, and show page-count progress.

---

## 3. Coverage notes (reported rules)

PDF extraction:
- Limits: 15 MB, 200 pages, selectable text only (no OCR).
- Progress: one update per page; cancellation checked before each page.
- Image-only pages: extracted as empty; a PDF with **no** textful pages is
  rejected with a "scanned document" fallback. Pages that contain no text
  are reported as such — the app never claims to have read them.

AI section processing (when a live run is authorised):
- Max 12,000 characters per model request; max 6 requests per extraction.
- Splits at paragraph boundaries; a single long paragraph is never split.
- If the text exceeds 6 sections, the tail is merged into section 6 and the
  saved draft carries an explicit assumption:
  "Only the first N of M characters were structured (processing limit)…"
  plus a `partial_coverage` missing-field entry — partial coverage is
  visible, never silent.
- Every merged section result passes full schema validation; module/task
  local ids are namespaced per section so duplicates are impossible.
