# LearnFlow AI

**Jom Bina Hackathon project | Product overview, features and technology**

LearnFlow AI is a personal learning workspace for independent online learners and working adults. It helps turn course information into an editable workload, fit that workload around a learner's actual availability, track focused study time, and revise a plan after a missed session.

**Product line:** Turn your course into a study plan you can actually keep.

## 1. Hackathon aim and rationale

Self-directed learners often receive course information in several formats: a course page, a PDF syllabus, screenshots, a module list, or notes they have collected themselves. Before studying, they must identify the lessons, estimate the time required, decide when to work, and keep track of what has been completed. These tasks are usually spread across a learning platform, a calendar, a timer and a personal task list.

A plan can become unusable after one missed session. The learner then has to decide which work to move, find new available time and avoid disturbing work already completed or deliberately protected.

LearnFlow addresses this coordination problem with one connected learning workflow:

**Course information → reviewed course structure → feasible study plan → focus session → progress record → missed-session recovery.**

The aim is to reduce the administrative effort around self-directed learning while keeping decisions under the learner's control. LearnFlow does not replace course providers, deliver course lessons, or claim that a generated timetable improves educational outcomes. The product hypothesis is tested through real learner use and feedback.

### Target users

The primary users are independent learners and working adults who study outside fixed work or personal commitments. University students and professionals taking supplementary online courses are also within scope.

The interface is designed for a MacBook or laptop as the main planning device, with responsive support for iPad-sized screens. LearnFlow is a web application with PWA support, not a native macOS or iPadOS application.

### Why this approach differs from a basic study planner

- **Course intake before scheduling.** LearnFlow can start with course material and help convert it into modules and tasks, rather than requiring the learner to build every task from scratch.
- **Visible source and confidence context.** Imported, calculated, AI-proposed and user-entered values are distinguished. Missing information remains missing until the learner supplies it.
- **A deterministic scheduling engine.** A language model does not decide time slots. The TypeScript planner applies the learner's availability, dates, daily limits, session lengths, buffers and timezone.
- **Human approval at each step.** The learner reviews course details and the draft timetable before saving them.
- **Recovery that protects work.** Missed-session recovery proposes a revised plan while preserving completed and locked/manual blocks.
- **A connected focus record.** Focus sessions can be associated with a course or task. The timer does not silently mark a lesson as complete; progress remains an explicit learner action.

## 2. Main application areas

### Dashboard

The Dashboard is the starting point after sign-in. It displays the local-time clock, in-app study reminders, the next scheduled study block, active courses and a shortcut to Focus Mode. Empty-state guidance directs a new user to course creation.

### My Courses

My Courses lists the learner's saved courses and indicates whether a course is a draft or confirmed. A course detail page displays its modules and tasks, progress count, estimated study time, course dates and source references. Learners can edit or delete a course. Deleting a course also removes its linked modules, tasks and associated planning/focus records through the repository deletion workflow.

### Course intake and course review

LearnFlow supports several ways to start a course record:

| Intake route | What it does | Important distinction |
|---|---|---|
| Manual entry | Opens an editable course form | No external retrieval or AI is required. |
| Paste syllabus text | Parses text supplied by the learner into a draft | Only submit content the learner is authorised to process. |
| PDF outline | Uses PDF.js to extract selectable text in the browser | The source PDF is not uploaded by this extraction path. |
| Screenshot import | Uses Tesseract.js OCR locally on uploaded screenshots | Images are processed on the device, not sent to the server by the OCR workflow. |
| Course Link | Uses the server-side page reader and provider adapter where enabled | Public page reading is best-effort and subject to provider, permission and deployment limits. |
| GitHub repository | Reads a public repository through the GitHub REST API | Private repository authentication is not implemented. |
| Forage simulation | Records a job simulation and learner-entered tasks | The URL is a reference only. Forage content is never scraped. |

The multi-step course wizard lets the learner review the title, provider, description, language, dates, workload and learning format. Modules and tasks can be added, edited, removed and reordered. Duration and date values are editable. The source/provenance labels distinguish values entered by the learner, stated in a source, calculated, proposed by AI or left unspecified.

When AI structuring is available and permitted for the source, Firebase AI Logic with Gemini can propose a structured course draft. The result is schema-validated and remains editable. AI is optional: the deterministic text parser and manual workflow provide a fallback when model access, quota or configuration is unavailable. A successful live Gemini request has not yet been confirmed for the release environment, so AI availability must be checked at runtime.

### ILMUtime

ILMUtime is LearnFlow's study-planning area. Its tagline is **Your time for knowledge.**

The planner is deterministic TypeScript logic. It uses:

- Weekly study availability windows.
- Date-specific blocked dates or custom study hours.
- IANA timezone settings and daylight-saving-time handling.
- Task estimates, due dates and course priorities.
- A planning horizon, preferred/minimum/maximum session lengths and daily study cap.
- Buffers between sessions.

The planner does not invent study availability. Tasks without a usable duration remain visible as unscheduled until the learner supplies an estimate or enough capacity is available.

A generated timetable starts as a draft. The four-panel review contains Plan Overview, Calendar Editor, Unscheduled & Conflicts, and Final Review. The learner can move or resize draft blocks, undo changes and inspect unscheduled tasks. Edits are checked against availability, overlaps, buffers, daily caps and protected blocks. Only the final approval step saves the proposed timetable.

The schedule view supports completion with actual study minutes, missed or cancelled status, manual time changes, and locking a block against automatic changes. Replanning missed work produces a proposal for review; it does not overwrite the plan without approval.

ILMUtime also includes study streak settings and a dashboard based on recorded focus minutes. Calendar export downloads an iCalendar (.ics) file for one-off import into Apple Calendar, Outlook or Google Calendar. This is not continuous two-way calendar synchronisation.

### Focus Mode

Focus Mode provides a timestamp-based Pomodoro timer. A session can be linked to a course and task, or run without a course association.

Available timer choices include Classic Pomodoro (25/5), Extended Focus (50/10), and custom focus/break durations. The user can start, pause, resume, skip an active break, and end a session. Timer state is designed to remain accurate across a page refresh.

Locally generated background soundscapes use the browser Web Audio API. The user can select a sound, play or pause it, mute it, adjust volume and set an auto-stop countdown. No prerecorded music library or streaming service is used.

Focus-session records use a durable IndexedDB outbox before Firestore confirmation. Pending records can be retried after the app becomes online or active again. The timer itself never marks a course task complete. To update course progress, the learner uses ILMUtime.

### Settings

Settings contains account information, timezone, planning horizon, preferred/minimum/maximum study block lengths, daily study cap, between-session buffer, default focus duration, weekly availability windows and date-specific exceptions.

## 3. E-learning platforms and course-source support

“Supported” has different meanings in this project. An official API, a public-page reader, a generic parser and a manual reference flow are not equivalent. Auto-fill is best-effort and depends on what the source exposes, the required server credentials, page accessibility and applicable permissions.

| Platform/source | Implementation in this repository | Typical fields or structure available | Status and limits |
|---|---|---|---|
| Microsoft Learn | Dedicated Microsoft Learn Platform API v1 adapter | Learning path/module title, summary, URL, duration, locale, level and verified unit titles | Official API route. Requires Microsoft Entra app-only credentials in server environment variables. The API supplies catalogue metadata and links, not full lesson content. |
| Coursera | Public catalogue endpoint adapter plus page-reader route | Course name, description, language, planned hours, partner/institution and instructor metadata; page headings may provide additional outline hints | The public catalogue endpoints respond technically, but formal Developer Program authorisation and data-use rights are not confirmed in this repository. AI processing of API-derived Coursera content is gated. |
| FutureLearn | Firecrawl-backed page reader | Best-effort title/description metadata and publicly exposed syllabus headings | No public third-party catalogue API adapter is implemented. Current code enables page reading by a product-owner decision; this must not be represented as FutureLearn authorisation. |
| Udemy | Firecrawl-backed page reader | Best-effort public course-page metadata and headings | No verified consumer-marketplace API adapter is integrated. The legacy Affiliate API v2 is documented in the code as discontinued. Current page-reader enablement is a product-owner decision, not proof of provider permission. |
| edX | Firecrawl-backed page reader | Best-effort public page metadata, partner/institution hints and outline headings | This is not an edX partner catalogue API. Partner API access requires credentials. Current page-reader enablement is a product-owner decision, not proof of provider permission. |
| MIT OpenCourseWare | Generic public-page extraction and syllabus parsing | Best-effort title, description, headings and course-outline structure | No dedicated MIT API adapter. MIT OCW regression/benchmark fixtures exist in the test suite. |
| Public GitHub learning repositories | Dedicated public GitHub REST API importer | Repository name/description, README headings and list items, proposed outline, source links, branch, commit SHA and licence metadata | Official public REST API route. Public repositories only; private repositories are not supported. |
| Forage job simulations | Manual simulation wizard | Simulation name, URL reference, description, target date, task names, estimates and priorities entered by the learner | Manual-only by design. LearnFlow does not fetch, scrape, crawl or parse Forage content. |
| Other public websites | Generic reader/parser may recognise page metadata | Only fields exposed through accessible HTML, JSON-LD or extraction results | Unknown providers are marked unverified and require review. Do not assume that a public page is authorised for automated use or AI processing. |

### What the page-reading pipeline does

The current server-side extraction code combines several distinct methods:

1. **Firecrawl v2 is the primary external page-extraction adapter** when configured. It can return Markdown/HTML, metadata and links, including content that may not be present in a simple static HTML response. LearnFlow uses bounded page and targeted syllabus discovery logic; it is not intended to crawl an entire learning platform.
2. **LLM Scraper is an optional schema-based extraction adapter** for cases where deterministic parsing cannot recover a usable outline. It requires its own server-side API key and an explicit source-processing permission gate.
3. **LearnFlow's built-in HTML/JSON-LD parser is the deterministic fallback.** It extracts page titles, metadata and structured course information where available, and examines headings for module/lesson signals.
4. **The GitHub importer is separate.** It uses GitHub's public REST API for repository content rather than Firecrawl.
5. **Ultimate Web Scraper was evaluated and dropped.** It is a PHP library and is not integrated into this TypeScript/Node application.

A page reader succeeding technically does not establish that the source provider authorises automated retrieval, storage, redistribution or AI processing. These permission questions are tracked separately in the provider adapter model. Do not submit restricted course material to AI unless the learner has the right to do so.

### Provider policy item requiring release resolution

The written baseline in docs/SPECIFICATION.md v1.5 describes a stricter URL policy, including no outbound retrieval for Udemy and Coursera and manual fallback for unknown domains. The current provider adapter and Netlify reader contain later owner-decision comments enabling page reading for several providers. The additive docs/SCOPE_AMENDMENT_v2.0.md does not formally amend that URL policy.

This is a documentation and policy discrepancy. Before public release, the project owner should either issue a written amendment that accurately records the approved retrieval behaviour and its permission limits, or restore enforcement of the v1.5 restriction. A product-owner decision is not a substitute for a provider's terms or written authorisation.

## 4. Technology stack

| Area | Technology | Use in LearnFlow |
|---|---|---|
| Frontend | React, TypeScript, Vite | Responsive application and typed domain logic. |
| Navigation | React Router | Sign-in, Dashboard, My Courses, ILMUtime, Focus Mode and Settings routes. |
| Authentication | Firebase Authentication | Email/password and Google sign-in. |
| Data persistence | Cloud Firestore | User-scoped courses, modules, tasks, availability, study blocks and focus history. |
| Access protection | Firebase Security Rules and Firebase App Check | User data isolation and attestation checks for protected server requests. |
| AI-assisted structuring | Firebase AI Logic with Gemini | Optional extraction of authorised source text into a schema-validated course draft. |
| Hosting and server endpoints | Netlify and Netlify Functions | Static web delivery and the authenticated course-reading function. |
| Page extraction | Firecrawl v2; optional LLM Scraper; built-in HTML/JSON-LD parser | Metadata and outline recovery from accessible course pages. |
| PDF processing | PDF.js | Browser-side selectable-text extraction and page rendering for scanned-page OCR. |
| OCR | Tesseract.js with English trained data | Local OCR for scanned PDF pages and screenshots. |
| Public repository import | GitHub REST API | Public repository and README outline extraction. |
| Validation | Zod | Course draft schema and validation at data boundaries. |
| Timer and offline queue | Web Audio API and IndexedDB | Procedural sound generation and durable focus-session pending writes. |
| Testing and linting | Vitest, Firebase Rules Unit Testing, oxlint | Unit/regression tests, security-rule tests and lint checks. |

## 5. Architecture and data handling

The frontend is a React/Vite/TypeScript application. Firebase Authentication identifies the learner. Firestore records are stored under user-scoped paths protected by Security Rules. Course drafts are validated before they are saved as confirmed records.

The deterministic planner is isolated in TypeScript domain logic. It receives tasks, preferences, availability and existing protected blocks, then returns proposed study blocks and unscheduled work. The AI service does not create schedule times.

The Netlify course-reader function verifies a Firebase ID token and an App Check token before processing a request. It applies server-side destination validation and SSRF protections. Page reading is bounded by redirect, response-size and time limits. Server secrets belong in Netlify environment variables, never in the browser bundle or source control.

PDF text extraction and screenshot OCR are browser-side workflows. The selected PDF/image is not uploaded as part of OCR. Focus-session writes are staged in IndexedDB until Firestore confirms them.

The PWA service worker is intentionally conservative and caches the app shell. LearnFlow is not advertised as a fully offline learning platform. Browser support for background behaviour varies by device and operating system.

## 6. Run locally

### Requirements

- Node.js compatible with the versions in the repository.
- npm.
- Access to a Firebase project configured for Authentication and Firestore.
- Firebase web-app configuration for the local environment.

### Setup

    git clone https://github.com/mansonmyr/learnflow-ai.git
    cd learnflow-ai/app
    npm ci
    cp .env.example .env
    npm run dev

Fill in the required VITE_FIREBASE_* values in app/.env using the Firebase web app configuration. Do not commit this file. The repository's .env.example contains key names and placeholders only.

### Useful commands

    npm run dev       # Start the Vite development server
    npm test          # Run the unit and regression test suite
    npm run lint      # Run oxlint
    npm run build     # Type-check and create the production build
    npm run preview   # Preview the production build locally

Firestore emulator rule tests are available through the configured test and emulator scripts. Some live integration tests call third-party endpoints and should only be run intentionally; they are not required for routine local development.

## 7. Netlify deployment configuration

The repository's netlify.toml sets the application base directory to app, uses npm run build, publishes app/dist and points Functions at netlify/functions. The build copies the Tesseract worker, core and English language assets into the public deployment output.

Configure Firebase web-app values as Netlify build environment variables. For the server-side reader, configure the Firebase service-account fields:

- FIREBASE_SERVICE_ACCOUNT_PROJECT_ID
- FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL
- FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY

For page extraction, FIRECRAWL_API_KEY or FIRECRAWL_API_URL may be configured. LLM_SCRAPER_API_KEY is optional and should only be enabled for sources whose content may be processed by that service. Microsoft Learn API retrieval requires MSLEARN_TENANT_ID, MSLEARN_CLIENT_ID and MSLEARN_CLIENT_SECRET.

Keep all server credentials in Netlify's server-side environment. Never use a VITE_ prefix for secrets. Production App Check requires the production provider/site-key configuration for the deployed domain. Test the deployed OCR assets and protected Netlify Function from the actual deployment before claiming deployment acceptance.

A production deployment URL is intentionally not hard-coded here. Add it only after the live site has been deployed and tested.

## 8. Privacy, safety and limitations

- Course and learner records are account-scoped in Firestore. Do not share login credentials or upload real learner information into test evidence.
- Local PDF and screenshot OCR does not upload the source file. A learner may separately choose to submit extracted text to the optional AI structuring step; that action must be consented to and the learner must have rights to process the material.
- The reader does not sign in to a provider account, bypass a paywall, or download full course lessons.
- Publicly reachable content is not automatically authorised for extraction or AI processing. Review each provider's current terms and permissions.
- Coursera-derived API content is marked unverified for data-use permissions in the connector and is blocked from AI structuring pending permission. Microsoft Learn's official API returns catalogue metadata, not copyrighted lesson bodies.
- The current page-reader configuration and written v1.5 URL restrictions are not fully aligned; resolve the policy discrepancy described above before public release.
- The Gemini integration is implemented, but a successful live inference in the release environment has not been verified. Model availability, App Check and quota must be checked at runtime. Manual entry and deterministic parsing remain available.
- The planner is a rules-based scheduling aid. It does not guarantee course completion or learning outcomes.
- The calendar export is a one-off .ics file, not a live calendar connection.
- PWA support does not mean native app distribution or guaranteed background execution.
- PDF extraction declares a 15 MB file limit and a 200-page engine limit; scanned-page OCR is capped at 30 pages per run. Some intake copy may display a different page count and should be aligned before release.

## 9. Hackathon validation

The PRD requires at least one learner other than the developer to complete the main workflow. The learner should create a course, review its structure, enter study availability, generate and review an ILMUtime plan, run a focus session, and test missed-session recovery. Record task success, friction points and feedback. Obtain consent before collecting screenshots or quotations, and remove account or course information that the learner does not wish to share.

The one-page real-user feedback form is intended to record navigation, the Dashboard, My Courses, ILMUtime, Focus Mode, an ILMUtime screenshot proof reference, comments and requested features. Survey feedback is formative and must not be presented as statistically representative research.

## 10. Project documents

- Product requirements: docs/PRD.md
- Technical specification: docs/SPECIFICATION.md
- Additive feature amendment: docs/SCOPE_AMENDMENT_v2.0.md
- Implementation audit: IMPLEMENTATION_AUDIT.md
- Known limitations: KNOWN_LIMITATIONS.md
- User tutorial: docs/USER_GUIDE.md

## 11. Third-party acknowledgements

LearnFlow uses and acknowledges the work and services of the following projects and providers:

- **Google Firebase**: Firebase Authentication, Cloud Firestore, Firebase App Check and Firebase AI Logic.
- **Google Gemini**: optional model provider used through Firebase AI Logic for course structuring.
- **Netlify**: static hosting and serverless Functions platform.
- **Firecrawl**: external page extraction adapter. API use requires a configured service endpoint or key and is subject to its own service terms and usage limits.
- **LLM Scraper**: optional schema-based web extraction adapter; not a mandatory part of the application.
- **Microsoft Learn Platform API**: official catalogue metadata source for Microsoft Learn where Entra credentials are configured.
- **GitHub REST API**: public repository metadata and README import.
- **React, Vite, TypeScript and React Router**: frontend application stack.
- **PDF.js and Tesseract.js**: local PDF text extraction and OCR.
- **Zod, Vitest and oxlint**: schema validation, testing and linting.

Each third-party name and logo remains the property of its respective owner. LearnFlow is an independent hackathon project and is not endorsed by the listed providers. Refer to the relevant upstream project licences, attribution requirements and service terms. The repository includes its own GPL-3.0 licence.

## 12. Hackathon scope boundaries

The submission focuses on course intake, a learner-reviewed course structure, deterministic planning, missed-session recovery, focus sessions and a real-user evaluation. It is not a full learning management system, tutor chatbot, course marketplace, social learning network or native App Store application. Features that are not present in the current code should not be described as implemented.

**Hackathon deadline recorded in the project requirements:** 8 December 2026, 12:00 PM Malaysia time. Verify the event portal before submitting.
