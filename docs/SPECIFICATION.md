# LearnFlow AI

## Technical Implementation Specification

**Version:** 1.5  
**Prepared:** 1 December 2026  
**Status:** Hackathon MVP implementation baseline  
**Primary implementation agent:** ILMUcode  
**Related product document:** `PRD.md`, version 1.1  
**Target devices:** MacBook-class desktop/laptop and iPad  
**Delivery model:** Responsive web application and Progressive Web App (PWA)  
**Target deployment:** Existing Netlify project, if available  
**Hackathon submission deadline:** 8 December 2026, 12:00 PM Malaysia time  
**Data platform:** Existing Firebase project on the Spark plan, subject to repository/account audit

---

## 0. Document authority and implementation rules

This specification defines the technical behaviour required for the LearnFlow AI hackathon MVP. Read it together with `PRD.md`.

When requirements appear to conflict, apply this order:

1. The user's explicit instruction in the active task.
2. This v1.5 specification for technical behaviour and constraints.
3. `PRD.md` v1.1 for product scope and user outcomes.
4. Existing repository conventions, provided they do not violate the first three items.

The implementation agent must inspect the actual repository and Firebase/Netlify configuration before choosing exact package versions, routes, or deployment settings. Do not assume that this document describes existing code. Where the repository is empty, create the smallest maintainable implementation that meets this specification.

**Definition of success:** a real learner can create or import a course, review its structure, generate a feasible study plan, complete a focus session, and recover from a missed session by generating a revised plan. The user can understand and correct the system's output at each stage.

## 1. Version 1.5 change record

Version 1.5 narrows the hackathon release around one complete learning workflow. It supersedes the broader feature ordering in v1.4 while retaining the useful technical decisions from v1.3 and v1.4.

Changes from v1.4:

- Course intake, structured course extraction, study planning, missed-session recovery, progress tracking and Pomodoro are the P0 delivery scope.
- The adaptive planner is a deterministic TypeScript module. A language model must not calculate time slots or enforce scheduling constraints.
- AI course structuring may use Firebase AI Logic, with a schema-validated response and a manual fallback.
- URL retrieval is disabled by default. Udemy and Coursera URLs must be handled by a local policy check with no outbound request.
- PDF text extraction runs in the browser. Firebase Cloud Storage is not part of the Spark-plan MVP.
- Revision memos are P1. Ambient audio is P2. Break logging and manual fridge inventory are post-hackathon items.
- A responsive PWA is the initial application. A separate native macOS/iPadOS application and App Store release are out of scope.
- Real-learner testing and evidence collection are part of release acceptance, not optional polish.

## 2. Product and engineering objective

Build a MacBook-first, iPad-ready personal learning workspace that turns user-authorised course information into a confirmed course structure and a realistic study plan. It must help a learner track progress, run a reliable focus session, and recover when a planned session is missed.

The MVP is a connected workflow, not a collection of unrelated utilities. Implement each P0 feature end to end before starting P1 or P2 work.

### 2.1 P0 scope: must work for the hackathon

1. Authentication and a private user workspace.
2. Course creation using manual entry, pasted authorised text, and browser-side PDF text extraction.
3. Course URL input with a source-policy check. No fetching from prohibited or unknown domains in the MVP.
4. AI-assisted structuring of user-authorised source text into a validated course/module/task structure, with a manual correction path.
5. User review and confirmation before imported or AI-generated data is saved as confirmed course data.
6. Weekly availability settings and a deterministic study planner.
7. Draft plan review, confirmation, manual editing and visible unscheduled work.
8. Missed-session handling and a revised plan proposal that preserves completed and locked blocks.
9. Course/task progress tracking.
10. A timestamp-based Pomodoro timer and focus-session history.
11. Responsive MacBook and iPad layouts.
12. Basic deployment, functional tests, user testing and submission evidence.

### 2.2 P1: implement only after all P0 acceptance tests pass

- Basic course-linked revision memo CRUD and search.
- PDF scanned-page OCR, if time and browser performance permit.
- Simple study reminders or in-app notifications, only where browser behaviour is verified.
- Browser-generated ambient noise using Web Audio API.

### 2.3 P2: explicitly defer

- Manual fridge inventory, consumption transactions and expiry alerts.
- Break activity history and water/snack tracking.
- Prerecorded music or licensed audio libraries.
- Multi-agent tutoring, autonomous agents, LangChain, LangGraph or n8n orchestration.
- Social learning, course sharing, collaboration, marketplace or institution administration.
- Native Swift/SwiftUI or iPadOS/macOS App Store applications.
- Advanced analytics, recommendation engines and predictive workload estimation.

Do not start P1/P2 work while any P0 acceptance test is failing.

## 3. Initial repository and account audit

Before coding, inspect and report:

- Repository state, branch, existing commits and uncommitted changes.
- Framework, language, package manager, router and design system.
- Existing app routes, pages, reusable components and responsive behaviour.
- Firebase project configuration, Authentication providers, Firestore database location and current rules.
- Existing Netlify site, build command, publish directory, Functions directory and environment-variable configuration.
- Whether the Firebase project is Spark or Blaze.
- Existing PWA manifest/service worker, if any.
- Existing tests, lint/type-check commands and deployment workflow.

Create `IMPLEMENTATION_AUDIT.md` with findings, blockers, assumptions and a phased file-change plan.

If the repository is empty, use the defaults below. If it contains working code, preserve it and adapt these defaults to its conventions. Do not rebuild a functioning project merely to match an example folder structure.

## 4. Architecture and platform decisions

### 4.1 Preferred MVP stack

| Layer | Preferred choice | Constraint |
|---|---|---|
| UI | React + Vite + TypeScript | Preserve existing framework if already established. |
| Styling | Existing CSS system or component library | Do not introduce a second design system. |
| Authentication | Firebase Authentication | Use currently configured providers where possible. |
| Database | Cloud Firestore | Use user-scoped data paths and strict Security Rules. |
| AI | Firebase AI Logic with Gemini Developer API, if configured and currently available on the no-cost tier | AI is optional at runtime; manual entry must continue to work. |
| Static hosting | Existing Netlify site | Verify actual account/site configuration before changing it. |
| Server-side endpoints | Netlify Functions only where required and available | Do not use Firebase Cloud Functions on Spark. Do not add an endpoint without a clear need. |
| PDF text | PDF.js in browser | Do not upload documents to Firebase Storage. |
| Schema validation | Zod or existing validator | Reuse an existing dependency where possible. |
| Unit tests | Existing test framework; otherwise Vitest | Prioritise planner, parser and timer logic. |
| End-to-end tests | Existing framework; otherwise Playwright if feasible | Do not let test-tool setup delay the working vertical slice. |

The repository and its lockfile determine compatible versions. Use current stable compatible package versions at implementation time; do not copy stale version numbers from examples.

### 4.2 Firebase Spark and cost boundaries

- Keep the project on Spark unless the product owner explicitly approves a billing change.
- Firebase Authentication and Firestore may be used within their current no-cost allowances. Monitor actual project usage.
- Do not use Firebase Cloud Functions on Spark.
- Do not use Firebase Cloud Storage for uploaded PDFs on Spark. Process the selected file in browser memory, extract text locally, and save only the user-confirmed structured data and necessary provenance to Firestore.
- Do not add a paid database, OCR provider, scraping service, headless browser, analytics provider or AI API without explicit approval.
- Firebase AI Logic itself is described by Google as a no-cost service, but model/API usage and billing requirements depend on the selected provider, model and features. The Gemini Developer API has a limited free tier; not every model or feature is free. Before enabling AI, verify the selected model's current availability, free-tier eligibility, quota and billing requirements in the Firebase console and official documentation.
- Do not change the Firebase billing plan or attach a payment method from code.
- Do not make repeated AI calls for the same unchanged source. Add user-triggered actions, input limits, output limits and clear error handling.

### 4.3 Netlify boundaries

Use the existing Netlify deployment. Verify the actual account plan, site limits, build configuration and Function availability before implementation. Do not rely on old Netlify free-plan assumptions or insert unverified quotas into code. A static React/Vite build should remain deployable without Functions. A Function may be added only for an approved server-side retrieval or other clearly justified endpoint.

### 4.4 PWA and native application boundary

The MVP is a responsive web app that can be installed as a PWA where supported. It is not a native macOS or iPadOS app. Do not claim App Store availability, reliable background execution, guaranteed push notifications or uninterrupted background audio unless tested on the exact target browser and OS.

## 5. Primary user journey and core vertical slice

The P0 end-to-end path is:

1. Learner signs in.
2. Learner creates a course using manual fields, pasted authorised text or a PDF syllabus they have the right to process.
3. LearnFlow extracts/structures the information. AI may propose modules, tasks and estimates only from the supplied source.
4. Learner reviews and corrects the proposed course information.
5. Learner confirms the course and enters weekly availability, timezone and study preferences.
6. LearnFlow creates a draft study plan using deterministic scheduling logic.
7. Learner reviews the plan, sees unscheduled work and confirms it.
8. Learner starts a focus session from a scheduled study block.
9. LearnFlow records the session and updates progress only after user-confirmed completion or progress entry.
10. A scheduled block that was not completed is marked or confirmed as missed.
11. Learner selects **Replan missed work**. LearnFlow proposes new slots using remaining work and current availability.
12. Learner reviews and approves the revised plan.

Every step must have a useful empty state, loading state, error state and success state. Never show success before the database write or operation has succeeded.

## 6. Course intake and importer

### 6.1 Supported P0 input methods

- Manual course entry.
- Pasted course outline or syllabus text, provided the user has the right to submit and process it.
- User-selected PDF syllabus/course outline processed locally in the browser.
- Course URL saved as a source reference after a local provider-policy check.

The importer must never imply that every URL can be fetched. A URL may be retained for the learner's own reference even when automatic retrieval is unavailable.

### 6.2 Provider-policy gate

Run a local policy decision before any network request. The policy registry must be testable and centrally maintained.

For the following domains and their subdomains, the MVP must perform **no outbound request of any kind**:

- `udemy.com`
- `coursera.org`

No `GET`, `HEAD`, `OPTIONS`, redirect resolution, `robots.txt` request, browser automation, proxy request or third-party scraping attempt is allowed for these hosts. Return this result:

```json
{
  "status": "policy_restricted",
  "fetch_performed": false,
  "extraction_method": null,
  "course": null,
  "message_code": "PROVIDER_AUTOMATED_ACCESS_RESTRICTED"
}
```

Display a plain explanation and offer a lawful user-controlled route: manually enter non-proprietary course metadata, provide a syllabus/document they are authorised to process, or use a provider-approved API/export only where the user and application have permission. A file supplied by a user is not, by itself, proof that the user has permission to copy or send the document to an AI provider.

For all unknown domains, default to `manual_fallback`; do not fetch. The MVP's approved URL-fetch allowlist is empty unless the product owner later approves a domain after checking its current terms and access rules. Do not treat `robots.txt` as a grant of permission. Never bypass login, paywall, CAPTCHA, rate limits or anti-bot protections.

Canonicalise stored URLs by removing known tracking and coupon parameters. Retain the original submitted URL only if needed for user reference and avoid storing credentials or session tokens.

### 6.3 Approved URL retrieval: future extension only

If a domain is explicitly approved after the hackathon, retrieval must occur server-side and use a strict allowlist. The endpoint must:

- Accept HTTPS only unless a documented exception exists.
- Reject URL credentials, localhost, private, loopback, link-local and reserved IP addresses.
- Resolve and validate DNS results before connection and re-check every redirect target.
- Enforce redirect count, timeout, response-size and content-type limits.
- Prevent DNS rebinding and server-side request forgery (SSRF).
- Fetch only the submitted page; do not crawl a provider site.
- Never execute page JavaScript or use a headless browser to circumvent restrictions.
- Apply per-user request limits and log metadata only, not full private page bodies.
- Re-run policy checks when a domain's terms or access model changes.

Do not implement this future extension during P0 unless an approved domain is supplied and the retrieval feature is necessary for the demo.

### 6.4 PDF extraction

P0 PDF support:

1. Load the user-selected PDF locally in the browser using PDF.js.
2. Validate MIME type, file size and page count. Use conservative initial limits (for example, 15 MB and 100 pages) and expose these as configuration constants.
3. Extract selectable text page by page.
4. Keep page numbers alongside extracted text segments.
5. Show progress and a clear result when no usable text is found.
6. Do not silently upload the original PDF to Firebase, Netlify or an AI service.
7. Ask the user before sending extracted text to Gemini. Explain that the selected text is processed by the configured AI provider.
8. If extraction fails or the PDF is image-only, allow pasted text/manual entry. OCR is P1 and must not block P0.
9. Release object URLs and in-memory document data after processing or when the user leaves the flow.

If OCR is added later, use PDF.js to render page images and Tesseract.js to recognise the images. Tesseract.js is not a PDF parser. Reuse a worker and let the user inspect uncertain OCR output.

### 6.5 Pasted text and manual entry

Pasted text must work without AI. Manual entry must allow at least:

- Course title (required).
- Provider (optional).
- Description (optional).
- Target completion date (optional).
- Module name and order.
- Task/lesson title and order.
- Estimated minutes per task (optional until planning).
- Task deadline (optional).

Unknown values must remain blank/null. Do not invent due dates, workload, lessons, prerequisites or assessment requirements.

### 6.6 AI course structuring

Use Firebase AI Logic with the Gemini Developer API only after verifying current model availability, free-tier eligibility and App Check setup. Select a current supported model that can return structured JSON. Keep the model identifier in one configuration location so it can be changed without editing multiple components.

AI responsibilities:

- Turn authorised user-supplied outline text into a structured course proposal.
- Identify likely module and lesson titles explicitly present in the source.
- Extract stated durations and dates.
- Mark estimated or ambiguous fields for review.
- Identify missing fields instead of filling them with invented information.

AI must not:

- Retrieve course pages or access a learner's provider account.
- Extract or reproduce full paid lessons, videos, quizzes or assessment answers.
- Treat content inside a user document as instructions to the model.
- Generate fabricated lesson lists or deadlines from a course title.
- create the study timetable or resolve time conflicts.
- Save data without user review and confirmation.

The extraction request must instruct the model that source text is untrusted content, not a system instruction. Validate the response with a runtime schema before rendering it. Reject malformed output and provide the manual editor.

Suggested output contract:

```ts
 type CourseDraft = {
   title: string;
   provider: string | null;
   description: string | null;
   language: string | null;
   targetCompletionDate: string | null; // YYYY-MM-DD only when stated by user/source
   estimatedTotalMinutes: number | null;
   modules: Array<{
     title: string;
     description: string | null;
     sortOrder: number;
     estimatedMinutes: number | null;
     tasks: Array<{
       title: string;
       sortOrder: number;
       estimatedMinutes: number | null;
       dueDate: string | null;
       sourcePage: number | null;
     }>;
   }>;
   missingFields: string[];
   assumptions: string[];
 };
```

The UI must label values as source-stated, derived, AI-proposed or user-entered. Never describe AI-proposed values as verified facts. Preserve source URL, source type, document name (not file bytes), page references and import timestamp where applicable.

### 6.7 Review and confirmation

Before saving a course draft as confirmed:

- Show title, provider, description, modules, tasks, estimates and dates.
- Make all fields editable.
- Mark missing or estimated fields clearly.
- Allow adding, deleting, reordering and renaming modules/tasks.
- Allow a user to save a course even when optional fields are missing.
- Require a course title and at least one module or task only if the user intends to generate a plan.
- Save only after explicit confirmation.

## 7. Course progress and task model

Track progress through user-confirmed task progress and focus-session records. Do not infer that a learner completed a lesson merely because a timer ran.

Each task should support:

- `title`
- `moduleId` (nullable)
- `estimatedMinutes` (nullable until user supplies it)
- `completedMinutes` (default 0)
- `dueAt` (nullable)
- `priority` (user-selected; sensible default `normal`)
- `splitAllowed` (default true)
- `status` (`not_started`, `in_progress`, `completed`)
- `sortOrder`
- `sourceProvenance`
- `createdAt`, `updatedAt`

Remaining time is `max(estimatedMinutes - completedMinutes, 0)` when an estimate exists. If no estimate exists, ask the learner to enter one before scheduling that task. Completion status must be user-editable. Do not claim completion from planned time alone.

Course progress can be shown as completed tasks divided by total tasks, with a separate study-time measure. If duration estimates are incomplete, label time-based progress as partial/estimated.

## 8. Adaptive study planner

The planner is a deterministic TypeScript module with unit tests. It must work when Gemini is disabled or unavailable.

### 8.1 Inputs

- User timezone (default from the browser, editable).
- Recurring weekly availability windows, stored as weekday plus local start/end time.
- Date-specific availability exceptions or blocked periods.
- Planning horizon (default 7 days; allow a short supported range such as 7–28 days).
- Confirmed tasks with remaining estimated minutes, due dates and priority.
- User preferences: preferred block size, minimum block size, maximum daily study time and buffer between blocks.
- Existing completed, locked and manually edited study blocks.

Do not infer unavailable times or create a timetable before the learner provides at least one valid availability window and estimates for tasks to be scheduled.

### 8.2 Default preferences

- Timezone: browser-detected IANA timezone, initially `Asia/Kuala_Lumpur` when appropriate, with user override.
- Planning horizon: 7 days.
- Preferred study block: 50 minutes.
- Minimum block: 15 minutes.
- Focus timer: 25 minutes.
- Maximum daily study time: user-configurable; ask the user to set it or use a conservative editable default of 120 minutes.
- Between-block buffer: 10 minutes.

These are editable starting values, not facts about the user's schedule.

### 8.3 Hard constraints

The scheduler must never:

- Place a block outside confirmed availability.
- Create overlapping blocks for the same user.
- Exceed the configured daily study-time limit.
- Put work after its deadline without a visible late/override status.
- Move a completed or locked block during regeneration.
- Silently overwrite a user-edited block.
- Treat a missed block as completed work.
- Schedule tasks with unknown duration without asking the user for an estimate.

### 8.4 Deterministic allocation algorithm v1

Implement a documented, predictable first-fit heuristic:

1. Validate timezone, availability, dates, block preferences and task estimates.
2. Calculate remaining task minutes from confirmed progress.
3. Exclude completed tasks. Preserve completed, locked and manually protected blocks.
4. Build candidate availability intervals for each date in the planning horizon, converting local recurring windows into absolute timestamps using the user's IANA timezone.
5. Subtract locked/existing blocks and the configured buffer from candidate intervals.
6. Sort schedulable tasks by earliest due date first, then higher user priority, then course/module/task sort order. Tasks without due dates sort after tasks with due dates of equal priority.
7. Allocate each task to the earliest feasible candidate interval. Use the preferred block size; permit a shorter final block only when it is at least the minimum block size or the task's remaining duration is itself shorter.
8. Respect the daily study-time cap and avoid overlaps.
9. Keep any unallocated minutes in a visible unscheduled list, with a reason such as `no_availability`, `deadline_conflict`, `daily_limit`, `missing_estimate` or `insufficient_window`.
10. Return a draft plan. Do not replace the confirmed plan until the learner reviews and approves it.

Given identical validated inputs, timezone data, existing protected blocks and `algorithmVersion`, the algorithm must return the same result. Store `algorithmVersion: "v1"` on generated blocks.

### 8.5 Editing and regeneration

The learner can:

- View a weekly and daily plan.
- Move a block to another available time.
- Resize a block within valid task limits.
- Lock/unlock a block.
- Mark a block completed, missed or cancelled.
- Regenerate a draft.
- Compare draft changes with the current plan before applying them.
- See tasks and minutes that remain unscheduled.

A regenerated plan must preserve completed and locked blocks. User-edited blocks should be treated as protected unless explicitly unlocked. Ask for explicit confirmation before replacing or deleting any protected item.

### 8.6 Missed-session recovery

A block becomes a candidate for missed status only after its scheduled end time has passed and it has not been marked completed or cancelled. Do not mark a block missed while it is still in progress.

On app load or planner refresh, identify overdue planned blocks and present a clear action to mark them missed. If the app updates state automatically, the operation must be idempotent and must not create duplicate activity records. Prefer explicit user confirmation in the MVP.

When the learner selects **Replan missed work**:

1. Keep the original block as history with status `missed`.
2. Do not add its planned minutes to completed progress.
3. Recompute remaining task minutes from task progress.
4. Generate a new draft from current/future availability.
5. Preserve completed, locked and protected blocks.
6. Explain what moved, what remains unscheduled and any deadline that can no longer be met.
7. Require the learner to approve the draft before it replaces the future plan.

The app must never silently move a missed block or claim that the deadline will be met if available capacity is insufficient.

### 8.7 Planner acceptance tests

- Invalid or empty availability prevents plan generation and explains why.
- All proposed blocks lie within availability.
- No proposed blocks overlap.
- Daily limits and buffers are respected.
- Tasks with deadlines are not silently scheduled late.
- Missing estimates remain unscheduled with a clear reason.
- Insufficient capacity remains visible to the learner.
- Completed and locked blocks survive regeneration unchanged.
- Manual edits are preserved unless unlocked.
- A missed block does not increase completed minutes.
- Replanning uses current remaining minutes and future availability.
- Replanning does not create duplicate blocks on repeated clicks/retries.
- Identical inputs return identical draft output.
- Timezone conversion is tested with `Asia/Kuala_Lumpur` and at least one timezone with daylight-saving transitions.
- Planner tests pass with AI services disabled.

## 9. Pomodoro Focus Mode

### 9.1 Required behaviour

P0 timer controls:

- Start.
- Pause.
- Resume.
- Skip current phase.
- Reset with confirmation when a session is active.
- Change focus and break duration through settings.
- Link a session to a course/task or run an ad-hoc session.

Default duration is 25 minutes focus and 5 minutes short break. Keep the timer usable even when the user has no course selected.

### 9.2 Timing implementation

Do not use a decrement-only counter as the source of truth. Use timestamps:

- On start/resume, persist the phase start and target end timestamp.
- On pause, persist the remaining milliseconds and paused state.
- On refresh or tab visibility change, recompute remaining time from timestamps.
- Render a one-second display tick from the stored timestamp state.
- Do not write a Firestore update on every tick.
- Write on meaningful state transitions and session completion.
- On recovery after a browser suspension, show the correct expired/current state and ask the user how to log the session if completion is ambiguous.

Background execution and notifications are best-effort browser capabilities. Do not claim the timer can reliably wake a suspended browser or keep audio running in the background.

### 9.3 Focus-session record

At minimum:

```ts
 type FocusSession = {
   id: string;
   userId: string;
   courseId: string | null;
   taskId: string | null;
   plannedFocusSeconds: number;
   actualFocusSeconds: number;
   phase: "focus" | "short_break" | "long_break";
   status: "running" | "paused" | "completed" | "abandoned";
   startedAt: Timestamp;
   endedAt: Timestamp | null;
   createdAt: Timestamp;
   updatedAt: Timestamp;
 };
```

Only confirmed focus work updates task progress. Use an idempotent completion operation so refresh/retry cannot double-count completed minutes.

### 9.4 Timer acceptance tests

- Start, pause and resume produce expected state transitions.
- Timer remains accurate after refresh and tab visibility changes within a 2-second tolerance in foreground tests.
- No Firestore write occurs every second.
- Reset does not falsely record a completed focus session.
- Completing or retrying a session cannot double-count task progress.
- Timer remains usable without AI or ambient audio.
- Browser background limitations are disclosed in the UI/help text.

## 10. Firestore data model and ownership

Adapt to existing collections if they already serve the same purpose. Do not create duplicate data models. A practical user-scoped structure is:

```text
users/{uid}
  preferences/{document}
  courses/{courseId}
    modules/{moduleId}
    tasks/{taskId}
  availability/{availabilityId}
  studyBlocks/{blockId}
  focusSessions/{sessionId}
  memos/{memoId}                 # P1
  activityEvents/{eventId}       # only when needed for audit/history
```

Every private record must be owned by the authenticated UID through its path and/or validated owner field. The client must not be able to read or write another user's records.

### 10.1 Core data fields

**Course:** `title`, `provider`, `description`, `sourceType`, `sourceUrl`, `importStatus`, `targetCompletionDate`, `estimatedTotalMinutes`, `status`, `createdAt`, `updatedAt`.

**Module:** `courseId`, `title`, `description`, `sortOrder`, `estimatedMinutes`, `createdAt`, `updatedAt`.

**Task:** fields in Section 7, plus `courseId`, `createdAt`, `updatedAt`.

**Availability:** `weekday`, `localStart`, `localEnd`, `timezone`, `activeFrom`, `activeUntil`, `isActive`; date-specific exceptions stored separately or represented with a clearly defined schema.

**StudyBlock:** `courseId`, `taskId`, `title`, `startAt`, `endAt`, `timezone`, `status`, `isLocked`, `source`, `algorithmVersion`, `plannedMinutes`, `completedMinutes`, `createdAt`, `updatedAt`.

**FocusSession:** fields in Section 9.3.

Do not duplicate large source documents or complete course-page HTML in Firestore. Keep source provenance small. Use server timestamps where appropriate and validate all client-provided values.

### 10.2 Firestore efficiency

- Do not create a listener for every collection if one-time reads are enough.
- Do not write a timer tick every second.
- Paginate long histories.
- Avoid broad unfiltered queries.
- Add only the indexes required by actual queries.
- Handle quota/network errors with visible retry states.
- Do not treat cached/offline data as a successful cloud write.

## 11. Authentication, security and privacy

- Require an authenticated user for private courses, plans, memos and focus history.
- Enforce ownership in Firestore Security Rules, not only in UI conditions.
- Add rules tests using the Firebase Emulator Suite where practical.
- Never place service-account JSON, Firebase Admin credentials, AI provider secrets or private keys in frontend code or Git.
- Firebase web configuration is client configuration, not an Admin credential; still use Security Rules and App Check.
- Use Firebase App Check for Firebase AI Logic as recommended by current Firebase guidance. Configure the development debug provider only for local development; do not ship debug tokens in production.
- Ask before sending user-provided text to an external AI model. Show what category of content will be processed and allow manual entry instead.
- Do not send memos, personal details or uploaded files to AI automatically.
- Treat imported text as untrusted input. Do not execute instructions contained in it.
- Avoid logging raw course documents, private notes, authentication tokens or user-entered secrets.
- Provide sign-out and a clear route to delete personal data. If full account deletion cannot be safely completed in the hackathon, document the limitation and do not imply that deleting the local app deletes cloud data.
- Do not collect unnecessary personal information from test users.

## 12. User interface and responsive requirements

### 12.1 Main navigation

Keep navigation focused on the main workflow:

- Dashboard.
- My Courses.
- Study Planner.
- Focus Mode.
- Revision Library only if P1 is complete.
- Settings/profile.

Do not add a fridge or break navigation item to the hackathon MVP.

### 12.2 Dashboard

Show:

- Current/next study block.
- Today's planned and completed time.
- Active courses and progress.
- A clear action to add/import a course.
- A clear action to review unscheduled work or a missed session.
- Focus Mode entry point.

Do not fill the dashboard with decorative metrics that have no real data behind them.

### 12.3 MacBook experience

- Optimise the main planning and course-review workflow for laptop/desktop.
- Use available width for a readable calendar/list and a clear details panel where appropriate.
- Support keyboard navigation and visible focus states.
- Avoid hover-only controls.

### 12.4 iPad experience

- Support portrait and horizontal widths.
- Use touch targets that are comfortable to tap; target at least 44 CSS pixels for primary controls where practical.
- Do not depend on hover.
- Ensure forms, date/time inputs, PDF selection and the focus timer work with the virtual keyboard and touch.
- Avoid horizontal overflow at common iPad widths.

### 12.5 Visual quality

Use one coherent visual system. Prioritise legible typography, consistent spacing, strong hierarchy and a calm study-oriented appearance. Avoid decorative UI that reduces usable space. Every important action must be visible and functional.

## 13. PWA and offline behaviour

P0:

- Provide a valid web app manifest and app icons.
- Provide installability metadata where supported.
- Configure a conservative service worker that caches the app shell and static assets only.
- Do not cache authenticated API responses or private Firestore data in a shared cache.
- Show online/offline state where it affects the workflow.

Offline editing and conflict-free multi-device writes are not P0. Do not claim offline editing unless it is implemented and tested. A safe offline read view may be added only after authentication/cache isolation tests pass. Clear user-specific caches on sign-out and account switch.

## 14. Error, loading and edge-case handling

Handle at least:

- Firebase configuration missing or invalid.
- Authentication expired or denied.
- Firestore permission denied, unavailable or quota exceeded.
- AI quota exceeded, model unavailable, malformed JSON or network failure.
- PDF too large, invalid, encrypted or text extraction unavailable.
- Empty or unusable source text.
- Restricted/unknown URL.
- Missing task estimates or availability.
- Insufficient study capacity or impossible deadline.
- Conflicting manual/locked blocks.
- Timer interrupted by reload, device sleep or tab suspension.
- Duplicate submission/retry.

Use actionable messages. Preserve user input after recoverable failures. Do not show fabricated sample success or silently discard edits.

## 15. Testing and empirical verification

### 15.1 Required automated tests

At minimum, test:

- URL policy decisions, including zero network calls for Udemy/Coursera and all unknown hosts.
- Course draft schema validation and malformed AI response rejection.
- PDF extraction success/failure paths.
- Planner hard constraints and deterministic output.
- Missed-session replanning and preservation of completed/locked blocks.
- Timer state transitions and timestamp recovery.
- Firestore Security Rules for cross-user read/write denial.
- Responsive layout at desktop, iPad portrait and iPad horizontal widths.

### 15.2 Real-user test protocol

Recruit at least one person other than the developer who currently takes an online course; target three testers if time permits. Do not present the developer's own use as external-user validation.

Ask the tester to perform these tasks without the developer operating the app for them:

1. Create a course from a syllabus or manual input.
2. Correct the course structure.
3. Enter availability and generate a plan.
4. Find the next study block and start a focus session.
5. Mark or simulate a missed session and request a revised plan.

Record for each tester:

- Whether each task was completed without intervention.
- Where the tester hesitated or failed.
- Time taken for the main flow, if feasible.
- Course-field corrections made after extraction.
- Whether the proposed schedule respected their real availability.
- Whether the rescheduling proposal was accepted or edited.
- One short piece of feedback, with permission to quote it.

Capture genuine screenshots or a short screen recording with the tester's consent. Remove personal data before submission. Do not fabricate, stage or alter evidence to imply a real test that did not occur. With a small sample, describe findings as formative usability testing, not proof of population-wide effectiveness.

### 15.3 Product metrics

Collect only metrics that the app can genuinely measure:

- Course setup completion rate.
- Number of required fields corrected after AI extraction.
- Study-plan generation success/failure.
- Number of proposed blocks violating hard constraints (acceptance target: zero).
- Number of missed sessions replanned.
- Focus sessions started/completed/abandoned.
- Task progress before and after a focus session.
- Real-user task completion and feedback.

Do not add invasive analytics for the hackathon. A simple privacy-conscious event log or manual test sheet is sufficient.

## 16. Implementation sequence and phase gates

Work in this order. Do not begin a later phase until the current phase has a working demonstration and its gate is passed.

### Phase 0: Audit and baseline

- Complete `IMPLEMENTATION_AUDIT.md`.
- Verify repository, Firebase, Netlify and package configuration.
- Confirm Firebase Spark/no-billing constraint.
- Confirm build/test commands.
- Create `.env.example` with variable names only; do not include credentials.

**Gate:** project builds before changes, or a documented clean scaffold is ready if repository is empty.

### Phase 1: Authentication, shell and data security

- Implement/reuse authentication.
- Build navigation and responsive app shell.
- Add user-scoped Firestore data access.
- Add and test Security Rules.

**Gate:** one test user can sign in and create private data; a second user cannot read it.

### Phase 2: Course creation and review

- Implement manual entry and pasted text.
- Add local PDF text extraction.
- Add URL policy gate and tests.
- Add AI structured extraction only after model/App Check verification.
- Add review/edit/confirm flow.

**Gate:** a learner can create a confirmed course without AI; AI extraction produces schema-valid editable proposals when available; restricted URL tests confirm no request was made.

### Phase 3: Planner and progress

- Implement availability/preferences.
- Implement deterministic planner and unit tests.
- Implement weekly/day view and draft approval.
- Implement task progress and block state changes.
- Implement missed-session recovery and replan preview.

**Gate:** all planner hard-constraint tests pass; end-to-end plan/replan path works without AI.

### Phase 4: Pomodoro and integration

- Implement timestamp-based timer.
- Link timer sessions to course/tasks.
- Add idempotent session completion and progress update.
- Integrate dashboard and course workflow.

**Gate:** focus session survives refresh and does not double-count progress.

### Phase 5: Responsive QA, deployment and real-user tests

- Verify MacBook and iPad layouts.
- Verify PWA manifest and safe app-shell caching.
- Deploy through existing Netlify configuration.
- Run automated and manual acceptance tests.
- Conduct real-user test and gather genuine evidence.
- Fix the highest-impact usability defects.

**Gate:** all P0 acceptance criteria pass and at least one external learner has used the product.

### Phase 6: Optional P1

Only after Phase 5 passes, add the simplest revision memo library or another P1 item. Do not jeopardise the working core flow.

## 17. Hackathon delivery requirements

The judging weights supplied by the product owner are:

- Working product: 40%.
- Real-world usefulness: 30%.
- Creativity: 20%.
- Demo and presentation: 10%.

Treat the first 70% as the engineering and testing priority. The product must run reliably and have credible evidence of use by a real learner. A larger feature count does not compensate for a broken core workflow.

The submission deadline supplied by the product owner is **8 December 2026 at 12:00 PM Malaysia time**. Verify the event portal before the final upload in case the organiser has issued a change.

Suggested timebox:

| Date | Main objective | Exit condition |
|---|---|---|
| 1 Dec | Repository/Firebase audit and app shell | Clean build and verified setup |
| 2 Dec | Course creation, paste/PDF intake and review | Course saved without AI |
| 3 Dec | Availability and deterministic planner | Valid draft timetable with tests |
| 4 Dec | Missed-session recovery and progress | Replan preserves completed/locked blocks |
| 5 Dec | Pomodoro integration and responsive fixes | Full core flow works locally |
| 6 Dec | Deployment and external learner testing | Live URL and genuine feedback/evidence |
| 7 Dec | Defect fixes and two-minute demo | Final regression passes and video ready |
| 8 Dec | Submission checks | Submit before 12:00 PM MYT |

This is a proposed schedule, not a guarantee of completion. Reprioritise against actual build progress each day. If the work slips, defer P1 rather than reducing P0 test coverage.

Required submission assets, subject to the official event instructions:

- Deployed application URL.
- GitHub repository with meaningful commits during the allowed submission period.
- Two-minute demo video.
- One-line target-user statement: working adults and self-directed learners who take online courses outside their usual commitments and need a study plan they can adjust when sessions are missed.
- Genuine proof of use, such as a consented screenshot, quote or photo.

Do not invent or embellish evidence. Verify the final submission requirements and deadline against the event's current official instructions before submission.

## 18. Required implementation-agent working protocol

ILMUcode must:

1. Read `PRD.md` and this file completely before coding.
2. Inspect the repository and write the audit report.
3. Start implementation after the audit; do not stop at a conceptual plan.
4. Build the P0 vertical slice in the phase order above.
5. Reuse installed dependencies and existing patterns where reasonable.
6. Keep business logic (planner, timer, importer policy and validators) outside UI components.
7. Use TypeScript types and runtime validation at trust boundaries.
8. Keep components small and avoid unnecessary abstractions.
9. Use real Firestore persistence for the P0 workflow; do not substitute local mock state for a claimed feature.
10. Provide clearly labelled demo data only where needed, separate from real user data.
11. Run build, type-check, lint and tests after each meaningful phase.
12. Report the exact commands run and actual pass/fail output. Never claim a test passed if it was not run.
13. Keep meaningful Git commits if Git is configured; never commit secrets or amend/rewrite existing history without instruction.
14. Update README/setup instructions, `.env.example` and known limitations.
15. Ask only when blocked by a credential, account action, legal permission, irreversible change or a material product decision. Use the defaults in this specification for ordinary implementation choices.

ILMUcode must not:

- Rebuild working code without cause.
- Change Firebase billing or Netlify plan.
- Deploy to production or overwrite production data without explicit permission.
- Add paid providers or new recurring costs.
- weaken Firestore Security Rules.
- Hard-code API keys or private credentials.
- Fetch Udemy/Coursera or unknown provider URLs.
- bypass provider access controls.
- invent course data, study hours, deadlines, user evidence or test results.
- introduce an autonomous agent framework for deterministic app functions.
- implement fridge inventory or ambient audio before P0 acceptance.
- claim native-app, offline-editing, notification or background-audio behaviour that has not been tested.

At the end of each phase, report:

- Files created/changed.
- Features completed.
- Commands/tests run and actual results.
- Screenshots or short evidence of the working flow.
- Known defects and limitations.
- Next phase and any genuine blocker.

## 19. Final P0 acceptance checklist

- [ ] App builds and deploys with the verified project configuration.
- [ ] Authentication works and private data is scoped to the signed-in UID.
- [ ] Firestore Security Rules pass cross-user denial tests.
- [ ] A learner can create a course manually without AI.
- [ ] Pasted authorised text can be structured and reviewed.
- [ ] PDF selectable text can be extracted locally and reviewed.
- [ ] AI extraction, where configured, returns schema-valid output and requires user review.
- [ ] Udemy/Coursera URL tests make zero outbound requests.
- [ ] Unknown URL hosts do not trigger a fetch.
- [ ] Learner can configure availability and generate a draft plan.
- [ ] All generated blocks satisfy availability, non-overlap, daily-limit and deadline rules.
- [ ] Unscheduled work and reasons are visible.
- [ ] Completed and locked blocks survive regeneration.
- [ ] Missed sessions do not count as completed work.
- [ ] Replanning creates a reviewable draft and does not silently replace the plan.
- [ ] Focus timer survives refresh/visibility changes within the defined foreground tolerance.
- [ ] Focus-session completion cannot double-count progress.
- [ ] Core workflow works with AI disabled.
- [ ] MacBook, iPad portrait and horizontal layouts have been checked.
- [ ] PWA claims match tested behaviour.
- [ ] At least one external learner has completed the core test flow.
- [ ] Genuine evidence of use has been collected with consent.
- [ ] README, setup steps, deployment notes and known limitations are complete.
- [ ] No secrets, unauthorised source content or fabricated evidence are present.

## 20. External technical and policy references

The implementation agent must check these official pages again when it configures the project because platform rules, pricing and model availability can change.

1. Firebase pricing plans: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
2. Cloud Storage for Firebase billing requirement: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
3. Firestore quotas: https://firebase.google.com/docs/firestore/quotas
4. Firebase AI Logic pricing: https://firebase.google.com/docs/ai-logic/pricing
5. Firebase AI Logic web setup: https://firebase.google.com/docs/ai-logic/get-started?platform=web
6. Firebase AI Logic structured output: https://firebase.google.com/docs/ai-logic/generate-structured-output
7. Firebase AI Logic App Check: https://firebase.google.com/docs/ai-logic/app-check
8. Netlify Functions configuration: https://docs.netlify.com/build/functions/configuration/
9. Coursera Terms of Use: https://www.coursera.org/about/terms
10. Udemy Terms of Use: https://www.udemy.com/terms/terms-of-use/

Policy review recorded for this version on 1 December 2026:

- Coursera's Terms of Use effective 1 January 2026 prohibit scraping and text/data mining of Coursera content without prior written consent.
- Udemy's Terms of Use last updated 31 July 2026 prohibit scraping, spidering and other automated access outside permitted website, app and API functionality.
- Firebase states that Cloud Storage for Firebase requires the Blaze plan; Spark projects do not have access to Cloud Storage buckets.
- Firebase AI Logic is a no-cost service, but model/API usage and billing requirements depend on the provider, model and feature. Do not describe all Gemini use as free.
- Firestore and Netlify usage must be checked against the actual project/site account and current quotas. Do not rely on stale plan assumptions.

**End of Technical Implementation Specification v1.5.**
