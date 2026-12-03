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
| Paste syllabus text | Parses text supplied by the learner into a draft | Submit the course information you want to use to create your learning plan. |
| PDF outline | Uses PDF.js to extract selectable text in the browser | The source PDF is not uploaded by this extraction path. |
| Screenshot import | Uses Tesseract.js OCR locally on uploaded screenshots | Images are processed on the device, not sent to the server by the OCR workflow. |
| Course Link | Uses the server-side page reader and provider adapter where enabled | Public page reading is best-effort and depending on page availability and deployment configuration. |
| GitHub repository | Reads a public repository through the GitHub REST API | Private repository authentication is not implemented. |
| Forage simulation | Records a job simulation and learner-entered tasks | The URL is a reference only. Forage content is never scraped. |

The multi-step course wizard lets the learner review the title, provider, description, language, dates, workload and learning format. Modules and tasks can be added, edited, removed and reordered. Duration and date values are editable. The source/provenance labels distinguish values entered by the learner, stated in a source, calculated, proposed by AI or left unspecified.

When AI structuring is available, Firebase AI Logic with Gemini can propose a structured course draft. The result is schema-validated and remains editable. AI is optional: the deterministic text parser and manual workflow provide a fallback when model access, quota or configuration is unavailable. A successful live Gemini request has not yet been confirmed for the release environment, so AI availability must be checked at runtime.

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

LearnFlow supports several course sources through different integration methods. Some sources provide structured catalogue data through an API, while others are read from publicly accessible course pages. The resulting information is used to prefill a course draft that the learner can review and edit.

| Platform/source | Integration method | Information used for course auto-fill |
|---|---|---|
| Microsoft Learn | Microsoft Learn Platform API v1 | Learning path and module titles, summaries, URLs, durations, language, level and unit titles |
| Coursera | Catalogue metadata adapter and course-page reader | Course title, description, language, estimated hours, institution/partner, instructor details and available outline headings |
| FutureLearn | Firecrawl page extraction | Course title, description, page metadata and available syllabus/module headings |
| Udemy | Firecrawl page extraction | Course title, description, page metadata and available syllabus/module headings |
| edX | Firecrawl page extraction | Course title, description, institution details and available syllabus/module headings |
| MIT OpenCourseWare | General HTML/JSON-LD extraction and syllabus parsing | Course title, description, page metadata and course-outline headings |
| Public GitHub repositories | GitHub REST API | Repository name and description, README headings and lists, suggested modules/tasks, source links, branch, commit and licence metadata |
| Forage simulations | Manual simulation entry | Learner-entered simulation title, URL reference, task list, duration estimates and target dates |

### How course-page auto-fill works

LearnFlow uses a layered extraction pipeline:

1. **Provider-specific adapters** identify known platforms and retrieve structured catalogue information when an API is available.
2. **Firecrawl v2** reads supported course pages and returns page content, metadata and links for course-outline extraction.
3. **LLM Scraper** is an optional schema-based extraction method for supported page-reading workflows.
4. **LearnFlow's built-in HTML and JSON-LD parser** extracts titles, descriptions, metadata and syllabus headings as a deterministic fallback.
5. **The learner reviews the draft** and can correct the course title, modules, tasks, descriptions and estimated workload before saving.

The integrations have different levels of structure. Microsoft Learn and GitHub use dedicated API-based adapters. Coursera uses a catalogue metadata adapter alongside page reading. FutureLearn, Udemy and edX use page extraction. MIT OpenCourseWare uses the general page parser. Forage is deliberately entered manually.

### What makes LearnFlow different

Many course planners begin with a blank task list. LearnFlow starts with course information and helps convert it into a structured workload. The learner then reviews that workload before ILMUtime schedules it. The schedule itself is produced by deterministic TypeScript logic, so available hours, deadlines, daily limits, buffers and session lengths are handled by explicit rules. Gemini is used only for optional course structuring, not for deciding the timetable.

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
- Auto-fill depends on the information exposed by the source page and the availability of the relevant integration.
- Coursera catalogue information is used to prefill course metadata. Microsoft Learn's API supplies catalogue information and links.
- Some pages may not expose a complete syllabus. Review and complete the course outline before saving.
- The Gemini integration is implemented, but a successful live inference in the release environment has not been verified. Model availability, App Check and quota must be checked at runtime. Manual entry and deterministic parsing remain available.
- The planner is a rules-based scheduling aid. It does not guarantee course completion or learning outcomes.
- The calendar export is a one-off .ics file, not a live calendar connection.
- PWA support does not mean native app distribution or guaranteed background execution.
- PDF extraction declares a 15 MB file limit and a 200-page engine limit; scanned-page OCR is capped at 30 pages per run. Some intake copy may display a different page count and should be aligned before release.

## 9. Project documentation

- [User guide](docs/USER_GUIDE.md): step-by-step instructions for using LearnFlow.
- [Product requirements](https://github.com/mansonmyr/learnflow-ai/blob/docs/hackathon-readme-user-guide/docs/PRD.md): target users, product goals and acceptance criteria.
- [Technical specification](https://github.com/mansonmyr/learnflow-ai/blob/docs/hackathon-readme-user-guide/docs/SPECIFICATION.md): application architecture and implementation requirements.
- [Scope amendment](https://github.com/mansonmyr/learnflow-ai/blob/docs/hackathon-readme-user-guide/docs/SCOPE_AMENDMENT_v2.0.md): approved additions to the original product scope.

The supporting product and technical documents are maintained on the documentation branch.

## 10. Third-party acknowledgements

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

