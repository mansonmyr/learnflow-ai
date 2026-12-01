# LearnFlow AI

## Product Requirements Document

**Version:** 1.1  
**Prepared:** 1 December 2026  
**Status:** Hackathon MVP product baseline  
**Related technical document:** `SPECIFICATION.md`, version 1.5  
**Primary user:** Independent online learner or working adult  
**Primary devices:** MacBook and iPad  
**Initial delivery:** Responsive web application/PWA  
**Hackathon submission deadline:** 8 December 2026, 12:00 PM Malaysia time

---

## 1. Executive summary

LearnFlow AI is a personal learning workspace for people who take online courses and study independently alongside work or other commitments. It turns authorised course information into an editable course structure and a practical study timetable. It tracks progress, supports focused study sessions and gives learners a controlled way to recover when they miss a planned session.

The product's main value is a connected workflow:

**Course information → confirmed course structure → study plan → focus session → progress update → missed-session recovery.**

The hackathon version will prioritise this workflow. A revision memo library is a secondary feature. Ambient audio, break logging and fridge inventory are outside the P0 release.

## 2. Product vision and proposition

### 2.1 Vision

Make self-directed online learning easier to organise and sustain by reducing the manual work required to turn a course into a realistic study routine.

### 2.2 Product proposition

LearnFlow helps a learner understand a course's workload, decide when to study, track completed work and adapt the plan when life interrupts it.

### 2.3 One-line product description

An AI-assisted learning planner that turns online course information into a practical study schedule and helps learners recover when they miss a session.

### 2.4 Product principles

- The learner reviews and controls all imported or AI-proposed course data.
- The planner uses clear rules and never invents availability or deadlines.
- Missing source information stays missing until the learner supplies it.
- The app remains usable when AI is unavailable.
- The product must demonstrate a complete learning workflow before secondary features are added.
- MacBook is the main planning device; iPad is supported for course review and study sessions.

## 3. Problem statement

A self-directed learner often receives course information as a provider page, PDF syllabus or module list. The learner then has to work out the total workload, estimate how much time to allocate each week, fit study around work and personal commitments, keep track of progress and rebuild the plan after missed sessions.

These tasks are often handled in separate tools. The learner can lose time organising the course before studying, and an unrealistic schedule can become outdated after one missed session.

LearnFlow addresses this problem by connecting course intake, structured workload, study planning, focus sessions and schedule recovery in one personal workspace.

This is a product hypothesis. It must be tested with actual online learners. The hackathon test sample is formative and must not be presented as population-level evidence.

## 4. Target users

### 4.1 Primary user

An independent learner or working adult who:

- takes one or more online courses;
- studies outside work or other fixed commitments;
- uses a MacBook or laptop as the main planning device;
- may use an iPad for reading, reviewing a plan or running a focus session;
- wants to understand the workload before committing to a schedule;
- sometimes misses planned study sessions and needs a practical recovery plan.

### 4.2 Secondary users

- University students taking additional online courses.
- Professionals undertaking continuing education or career development.
- Self-directed learners who use desktop and tablet devices.

### 4.3 One-line target-user statement for the hackathon submission

Working adults and self-directed learners who take online courses outside their usual commitments and need a study plan they can adjust when sessions are missed.

### 4.4 Primary user needs

- Create a course without retyping every module.
- See which course details are known, estimated or missing.
- Correct imported information before it is saved.
- Build a schedule that respects real availability.
- See what remains unscheduled when capacity is insufficient.
- Track course progress and focused study time.
- Recover from missed sessions without losing completed work or manual edits.
- Use the same account on MacBook and iPad.

## 5. Jobs to be done

1. **When I enrol in a course**, I want to turn its syllabus into a usable task list so I can see the work ahead.
2. **When I know my available study times**, I want a schedule that fits those times and respects deadlines.
3. **When I complete a session**, I want my progress to reflect what I actually did.
4. **When I miss a session**, I want a revised proposal that fits my remaining availability and does not erase completed or manually protected work.
5. **When I use a different device**, I want my confirmed courses and plan to be available under the same account.

## 6. Product goals and non-goals

### 6.1 Goals

- G1: Reduce the manual work required to create a structured course record.
- G2: Generate a feasible plan using confirmed availability, task estimates and deadlines.
- G3: Make missed-session recovery understandable and user-controlled.
- G4: Track course progress and focus sessions accurately.
- G5: Provide a usable MacBook and iPad experience.
- G6: Demonstrate real use by at least one learner other than the developer.
- G7: Keep the MVP within the existing Netlify/Firebase setup and avoid mandatory paid services.

### 6.2 Non-goals

The hackathon MVP is not:

- A full institutional learning management system.
- A replacement for Udemy, Coursera or other course providers.
- A service that logs into course accounts or downloads lessons.
- An autonomous tutor or multi-agent learning system.
- A platform for sharing or reselling copyrighted course materials.
- A native macOS/iPadOS application distributed through the App Store.
- A food, household inventory or lifestyle tracker.

## 7. Scope and priority

### 7.1 P0: hackathon MVP

| Feature | User outcome | Acceptance outcome |
|---|---|---|
| Authentication | Learner has a private workspace | Sign-in works; user data is isolated. |
| Course creation | Learner creates a course | Manual, pasted-text and PDF paths work. |
| Course structuring | Learner gets an editable course outline | AI proposal is schema-validated; manual correction works. |
| Source policy | Learner understands URL limitations | Restricted/unknown providers are not fetched. |
| Study availability | Learner defines when they can study | Recurring windows and timezone are saved. |
| Study planner | Learner gets a realistic schedule | No overlap or availability violation; unscheduled work is shown. |
| Plan review | Learner controls the schedule | Draft is approved before replacing the confirmed plan. |
| Missed-session recovery | Learner can rebuild future work | Completed/locked work is preserved and a revised draft is shown. |
| Progress tracking | Learner sees completed work | Progress changes only from user-confirmed updates. |
| Pomodoro | Learner can focus on a planned task | Timestamp-based timer survives refresh and saves a session. |
| Responsive UI | Learner can use MacBook and iPad | Core flow works at desktop and iPad sizes. |
| Real-user validation | Product is used by a real learner | At least one external learner completes the test flow. |

### 7.2 P1: add after P0 works

- Course-linked personal revision memo CRUD and search.
- OCR for scanned PDF pages.
- Simple in-app reminders, after device/browser testing.
- Generated ambient noise, if it does not delay core reliability.

### 7.3 P2: future release

- Manual fridge inventory and consumption logging.
- Break activity and water tracking.
- Prerecorded audio/music.
- Agent framework and multi-step autonomous tutoring.
- Native application, advanced analytics and collaboration.

## 8. Functional requirements

### 8.1 Authentication and personal workspace

- A learner can create an account or sign in using a configured Firebase Authentication provider.
- The dashboard displays the signed-in learner's courses and study activity only.
- Signing out clears private cached data from the active client context.
- A learner can return to the same workspace on another device by signing in with the same account.

### 8.2 Course creation and import

The learner can add a course through:

- Manual entry.
- Pasted course outline/syllabus text that they are permitted to process.
- A user-selected PDF syllabus or course outline that they are permitted to process.
- A URL entered as a source reference.

PDF text is extracted locally in the browser. The MVP does not save the original file to Firebase Storage. Scanned-PDF OCR is optional and may be deferred.

The URL importer checks provider policy before any network request. Udemy and Coursera URLs are not fetched. Unknown providers default to manual fallback. A restricted URL can still be saved as a personal reference, with an explanation that LearnFlow did not retrieve the page.

### 8.3 AI-assisted course structuring

When the learner chooses **Structure with AI**, LearnFlow sends only the selected, authorised text to the configured AI provider after showing a clear disclosure.

AI proposes course title, modules, lessons/tasks, stated durations and stated due dates. It marks missing or uncertain fields. The learner reviews and edits the proposal before saving.

AI must not generate unsupported course requirements from a title alone. If AI is offline, unavailable or over quota, manual course creation remains available.

### 8.4 Adaptive study planner

The learner can:

- Set timezone and recurring weekly availability.
- Add or edit one-off availability exceptions.
- Set study preferences such as preferred block size and daily limit.
- Generate a draft plan for a chosen horizon.
- See which task each study block belongs to.
- See unscheduled tasks and the reason they were not placed.
- Move, resize, lock, complete, miss or cancel a block.
- Regenerate the remaining plan after reviewing the proposed changes.

The scheduler must respect all availability and overlap constraints. It must not use AI to calculate slots. It should be predictable and repeatable.

### 8.5 Missed-session recovery

When a scheduled block has ended without being completed, LearnFlow offers the learner an option to mark it missed. The missed block remains visible in history and does not count as completed progress.

The learner can request a new plan. LearnFlow uses remaining task time and current availability to produce a draft. Completed and locked blocks remain unchanged. The learner approves the revised plan before it is applied.

### 8.6 Progress tracking

The dashboard and course page show:

- Total tasks and completed tasks.
- Task status: not started, in progress or completed.
- Planned study time and actual recorded focus time.
- Outstanding estimated minutes where estimates exist.
- Overdue or unscheduled tasks.

The UI must distinguish lesson/task completion from time spent. A focus timer reaching zero does not automatically mark a lesson complete.

### 8.7 Pomodoro Focus Mode

- Default focus duration: 25 minutes.
- Default short break: 5 minutes.
- Learner can start, pause, resume, skip and reset.
- Learner can associate a focus session with a course/task.
- The timer uses timestamps and recovers after refresh or tab suspension.
- A completed session is saved once, without duplicate progress updates.
- The app does not promise reliable background audio or notifications.

### 8.8 Revision memos (P1)

After P0 is complete, the learner may create, edit, search and delete personal notes linked to a course/module. Notes are private. AI summarisation or question generation is optional, user-triggered and subject to separate consent.

### 8.9 MacBook, iPad and PWA behaviour

- Main planning experience is optimised for MacBook/desktop.
- iPad portrait and horizontal layouts support reading, course review, timetable access and focus sessions.
- Essential actions do not depend on hover.
- The app may be installable as a PWA on supported platforms.
- Offline editing, native push notifications and guaranteed background timer/audio are not promised in the MVP.

## 9. User journeys

### 9.1 First-time learner

1. Open LearnFlow and sign in.
2. See an empty-state prompt to add a course.
3. Choose manual entry, pasted text or PDF.
4. Review the proposed modules/tasks and correct them.
5. Confirm the course.
6. Set timezone and weekly availability.
7. Add estimates to tasks that need them.
8. Generate and review a study plan.
9. Approve the plan and see the next study block.

### 9.2 Learner importing a course outline

1. Select a PDF or paste permitted syllabus text.
2. Read the AI-processing disclosure.
3. Choose AI structuring or manual entry.
4. Review extracted values, page references and missing fields.
5. Edit the course outline and confirm.
6. Return to the course page and see the saved modules/tasks.

### 9.3 Learner entering a restricted course URL

1. Paste a provider URL.
2. LearnFlow checks the domain locally before any network request.
3. If retrieval is restricted or the domain is not approved, no fetch occurs.
4. LearnFlow explains the limitation and offers manual or authorised document input.
5. The URL may be retained as a source reference.

### 9.4 Learner planning a week

1. Open Study Planner.
2. Choose the course(s) and planning horizon.
3. Confirm availability and preferences.
4. Generate a draft.
5. Review allocated and unscheduled work.
6. Move or lock any preferred blocks.
7. Approve the plan.

### 9.5 Learner completing a focus session

1. Open the next study block.
2. Start Focus Mode.
3. Run or pause the timer as needed.
4. Complete or abandon the session.
5. Confirm the amount of work completed.
6. See session history and updated progress.

### 9.6 Learner missing a planned session

1. Open the planner after the missed block's end time.
2. Mark the block missed.
3. Select **Replan missed work**.
4. Review the proposed revised schedule and remaining unscheduled work.
5. Approve or edit the proposal.

## 10. Information architecture

Primary navigation:

- Dashboard.
- My Courses.
- Study Planner.
- Focus Mode.
- Settings/profile.

Add Revision Library only when P1 is implemented. Do not display fridge inventory or break tracking in the hackathon MVP.

## 11. Non-functional requirements

### 11.1 Reliability

- Failed operations must show a real error state; no false success.
- The timer must use timestamps.
- The planner must enforce hard constraints.
- Replanning must preserve completed/locked blocks.
- Import must provide manual fallback.
- Duplicate submissions must not duplicate records or progress.

### 11.2 Performance

- Avoid loading PDF/OCR/AI code before needed.
- Limit PDF size and page count.
- Avoid unnecessary Firestore listeners and writes.
- Do not write timer ticks to Firestore.
- Use pagination for long session history.
- Show progress for longer extraction or plan operations.

### 11.3 Accessibility and usability

- Use readable text contrast and visible focus states.
- Support keyboard navigation on desktop.
- Use touch-friendly targets on iPad.
- Provide field labels and clear validation messages.
- Avoid relying on colour alone to communicate status.
- Preserve form values after recoverable errors.

### 11.4 Privacy and cost

- Keep private data scoped to the authenticated user.
- Explain AI processing before sending text externally.
- Never send course content, notes or files automatically.
- Do not add paid services without approval.
- Keep the MVP compatible with the existing Firebase Spark and Netlify configuration unless the product owner explicitly approves a change.

## 12. Success measures and test method

The hackathon criteria supplied by the product owner assign 40% to working product and 30% to real-world usefulness. Therefore, product reliability and actual learner use receive the largest share of development and testing time.

| Product question | Measurement | Minimum evidence |
|---|---|---|
| Can a learner create a course? | Completed course-setup task | One external learner completes it. |
| Does AI extraction save manual work? | Count correct fields, corrections and missing fields against the source | Record results for each test course; do not report accuracy without a denominator. |
| Does the planner produce feasible schedules? | Automated checks for availability, overlap, daily caps and deadlines | Zero hard-constraint violations in the test suite. |
| Does missed-session recovery help? | Replan task completion, edits and acceptance | Observe a real learner or use a clearly labelled test scenario. |
| Does the timer record useful sessions? | Start/pause/resume/complete tests and persisted session data | Session survives refresh and does not double-count. |
| Is the product useful to a real learner? | Task completion, observed friction and consented feedback | At least one external learner; target three if time permits. |

With one to three testers, findings are formative. Do not claim statistically representative results or prove improved long-term learning outcomes.

### 12.1 Real-user test script

Ask a learner who is not the developer to:

1. Create a course from a real course outline or manual course details.
2. Correct the proposed structure.
3. Enter availability and generate a schedule.
4. Start and complete or simulate a focus session.
5. Mark a block missed and request a revised plan.

Observe without taking over the controls. Record task success/failure, time where practical, errors, corrections and one short feedback statement. Obtain permission before capturing screenshots, recordings, a photo or a quotation. Remove personal information from evidence.

## 13. Hackathon delivery and prioritisation

The release must optimise for a working end-to-end product and credible evidence of real use. Visual polish matters, but it must not displace functional testing.

The submission deadline supplied by the product owner is **8 December 2026 at 12:00 PM Malaysia time**. Recheck the event portal before submission.

Suggested time allocation after implementation starts:

- 50%: course intake, planner, progress and missed-session recovery.
- 25%: testing, bug fixes and deployment reliability.
- 15%: external learner testing and evidence.
- 10%: demo video, presentation and final checks.

This is a project-management allocation, not a claim about measured development effort. Reassess it against actual implementation progress each day.

## 14. Risks and mitigations

| Risk | Effect | Response |
|---|---|---|
| Course provider prohibits automated retrieval | URL import cannot fetch provider page | Local policy gate and manual/authorised input. |
| User lacks rights to submit source text to AI | Content may be processed without permission | Require user confirmation and allow manual entry. |
| AI invents or misreads course details | Wrong schedule input | Schema validation, provenance, review-before-save. |
| Workload estimate is missing | Plan cannot be accurate | Ask learner to enter an estimate; show unscheduled task. |
| Plan ignores availability | Learner loses trust | Deterministic engine and automated constraint tests. |
| Missed session is counted as completed | False progress | Explicit missed state and idempotent progress updates. |
| Timer loses time after suspension | Incorrect session duration | Timestamp-based recovery and tested tolerance. |
| Firebase/Netlify limits or billing change | Unexpected cost or service failure | Verify current account plan; no billing change without approval. |
| Too many secondary features | Core product remains incomplete | P0 gate before P1/P2. |

## 15. Release acceptance

The hackathon MVP is ready when:

- A learner can sign in and access private data.
- A learner can create a course without AI.
- Pasted authorised text and PDF text can be reviewed and saved.
- AI structuring, when configured, produces editable schema-valid output.
- Restricted and unknown URLs trigger no unapproved retrieval.
- A learner can enter availability and generate a study plan.
- The planner has zero hard-constraint violations in automated tests.
- Missed-session recovery creates an editable draft and preserves completed/locked work.
- Focus sessions persist accurately and do not double-count progress.
- The app works on MacBook and iPad layouts.
- The live deployment is functional.
- At least one external learner has used the core workflow and genuine evidence has been collected with consent.
- Setup instructions, known limitations and demo materials are complete.

## 16. Relationship to the technical specification

This PRD defines the product problem, target learner, user outcomes, release scope and validation method. `SPECIFICATION.md` v1.5 defines the technical implementation, data model, source policy, planner algorithm, timer behaviour, security and acceptance tests.

ILMUcode must use both documents together. Do not implement P1/P2 features at the expense of P0. If a technical constraint prevents a product requirement, report the constraint and implement the safest working fallback.

**Version note:** the previous PRD baseline was v1.0. This document is issued as v1.1 to preserve sequential versioning.

**End of Product Requirements Document v1.1.**
