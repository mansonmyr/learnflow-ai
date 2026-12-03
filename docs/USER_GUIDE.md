# LearnFlow AI - User Guide

This guide explains how to use the current LearnFlow web application. Labels may change as the hackathon build is refined. The exact functions available depend on the deployed build and its Firebase/Netlify configuration.

## 1. Sign in or create an account

1. Open the LearnFlow application URL supplied by the project owner.
2. Choose **Create an account** to register with an email address and password, or choose **Continue with Google**.
3. After authentication, LearnFlow opens the Dashboard.
4. Use **Sign out** in the navigation panel when finished on a shared device.

Course, planning and focus data are private to the signed-in account under the Firestore rules. Do not share your account with another tester.

## 2. Dashboard

The Dashboard gives you a quick view of your study workspace.

- Check the clock, which uses the timezone saved in Settings.
- Review any in-app reminders and use **Open** to navigate to the related course or plan.
- Check **Next study block** for the next planned session.
- Use **Focus Mode** to begin a timer.
- Use **My Courses** to see your saved learning records.

A new account with no saved courses shows an empty-state prompt. Select **Add a course** to begin.

## 3. Create a course in My Courses

Open **My Courses**, then choose the add-course action. Select the intake method that matches the material you have.

### A. Manual entry

1. Choose **Manual entry**.
2. Enter the course title and provider/institution.
3. Add the description, language, dates and any known workload details.
4. Continue to the module and task stage.
5. Add modules and tasks. Enter a duration where you know it.
6. Review the course summary, correct any mistakes and confirm/save.

Manual entry works without AI or a page-reading service. Use it when a provider page is blocked or does not expose a syllabus.

### B. Paste syllabus text

1. Choose **Paste syllabus text**.
2. Paste a syllabus or course outline that you are authorised to process.
3. Select **Continue to review**.
4. Check the parsed course details and task structure.
5. Correct titles, module ordering and estimates before confirming.

The local parser looks for common module, week, lesson, chapter, topic and assessment patterns. It may not recognise every syllabus format. Treat its output as a draft.

### C. Import a PDF

1. Choose **Import a PDF**.
2. Select the course syllabus or outline PDF.
3. Wait for the page extraction progress to finish.
4. If some pages are scanned images, the OCR recovery workflow renders those pages locally and recognises their text with Tesseract.js.
5. Review the extracted text and any page warnings in the wizard.
6. Correct the structure before saving.

The PDF text/OCR workflow runs in the browser. The source file is not uploaded as part of OCR. The extraction engine declares a 15 MB file limit and a 200-page limit. Scanned-page OCR is limited to 30 pages per run; if a PDF contains more scanned pages, review the skipped-page information and add the missing content manually or in another permitted way. Selectable-text pages are not OCRed again.

### D. Import screenshots

1. Choose **Upload screenshots**.
2. Add one or more screenshots showing course modules or syllabus information.
3. Check image previews. Remove images that are irrelevant or duplicated.
4. Reorder or rotate screenshots where required.
5. Start text recognition and wait for the progress indicator.
6. Continue to the course wizard.
7. Review the recognised text and fix OCR errors before confirming.

Screenshot OCR uses Tesseract.js in the browser. The selected images are not uploaded by the OCR workflow. Small text, low resolution, unusual fonts or overlapping elements may reduce recognition quality. Keep the original course page available while checking the extracted outline.

### E. Course Link

1. Choose **Other Import**, then **Course Link**.
2. Paste a public HTTPS course page URL.
3. Start retrieval and read the result status.
4. Where page metadata or a syllabus outline is returned, inspect the proposed title, description, provider, module and lesson headings.
5. Use the outline import action only after checking that the extracted headings match the course.
6. If the page cannot be read or the data-use permission is unavailable, save the URL as a reference and enter your own course details or paste an authorised outline.

The reader does not log in to your learning-platform account and does not retrieve full lesson videos or paywalled content. A public page being reachable does not automatically mean its provider permits automated retrieval or AI processing. Do not submit content to AI unless you have the right to do so. The provider-specific support table and policy warning are in the top-level README.

### F. Import from a public GitHub repository

1. Choose **Other Import**, then **Import from GitHub**.
2. Enter the URL of a public GitHub repository.
3. Select a branch if the importer offers a branch choice.
4. Wait while LearnFlow reads the public repository metadata and learning outline.
5. Check the README-derived module/lesson outline, source references, branch, commit and licence information.
6. Edit the result in the course wizard and confirm it.

Private repository access is not supported. The importer reads repository material to form an outline; it does not execute the repository's code.

### G. Add a Forage simulation

1. Choose **Other Import**, then **Add a Forage Simulation**.
2. Enter the simulation name and the URL as a reference.
3. Add a description and target date if known.
4. Enter each task, estimated duration and task priority.
5. Save the record.

Forage is intentionally manual. LearnFlow does not fetch or scrape Forage tasks. Open the simulation on the Forage website to complete its activities; use LearnFlow to organise your own task list and study time.

## 4. Review and confirm the course

Imported material is a draft until you confirm it.

1. Check the course title, provider, description, language and learning format.
2. Review start/completion dates and any deadlines. Do not treat a date as a study estimate.
3. Check the module and task names. Add missing modules or tasks and remove irrelevant headings.
4. Reorder modules or tasks where needed.
5. Enter duration estimates for tasks you expect to schedule.
6. Inspect the provenance labels:
   - **You entered**: supplied by you.
   - **From source**: extracted from the source.
   - **Calculated**: derived by LearnFlow.
   - **AI proposed**: suggested by the structuring model.
   - **Unspecified**: no value is available yet.
7. Confirm/save only after the information is acceptable.

AI structuring is optional and depends on Firebase AI Logic availability, quota, configuration and permission to process the source. If it is unavailable, use the deterministic parser and edit the draft manually. Do not interpret an AI error or quota message as a saved/verified AI result.

## 5. View and maintain a course

1. Open **My Courses**.
2. Select a course to view its modules, tasks and progress.
3. Use **Edit course** to update its title, metadata, modules, tasks or estimates.
4. Use **Plan in Study Planner** to open ILMUtime.
5. Use the delete action only when you are sure. Confirming deletion removes the course and its linked modules, tasks, study blocks and focus records according to the repository's deletion workflow.

A source URL may be retained as a reference even when LearnFlow did not retrieve the page.

## 6. Configure availability in Settings

Before generating a useful plan, enter your study preferences.

1. Open **Settings**.
2. Choose the correct IANA timezone, for example Asia/Kuala_Lumpur.
3. Set the planning horizon.
4. Set preferred, minimum and maximum study-block lengths.
5. Set your daily study cap and the buffer between sessions.
6. Set the default Focus Mode duration.
7. Under **Weekly Study Availability**, choose a weekday and start/end times, then select **Add weekly window**. Repeat for each period when you can study.
8. Pause or remove a window when it no longer applies.
9. Under **Date-Specific Exceptions & Blocked Dates**, add a blocked date when you cannot study, or a custom window when one day differs from your normal schedule.
10. Save your scheduling preferences.

Use actual available times. If you leave availability empty, the planner may have no valid time window in which to place work.

## 7. Generate a plan in ILMUtime

### Prepare the workload

Open **ILMUtime** from the navigation.

- Check that each course has the tasks you intend to study.
- Add missing task-duration estimates. Tasks with unknown duration remain unscheduled.
- Check target dates and priority before generating a draft.

### Generate a draft

1. Select **Generate Draft Plan**.
2. Choose which courses to include.
3. Set course priorities where needed.
4. Review or add weekly availability windows in the wizard.
5. Review daily caps and session-length preferences.
6. Generate the draft.

The scheduling engine is deterministic. It uses your saved course tasks, durations, priorities, deadlines, timezone and availability. It does not use Gemini to calculate the time slots.

### Review the proposed timetable

The review process has four panels:

1. **Plan Overview**: check the proposed workload, scheduled time, planning horizon and unscheduled task count.
2. **Calendar Editor**: move or resize draft blocks. Use undo if you need to reverse a change. Each edit is validated against the schedule rules.
3. **Unscheduled & Conflicts**: inspect work that could not be placed and any scheduling issues. Add missing estimates or revise your availability when appropriate.
4. **Final Review**: review the edited draft before choosing **Final Approve & Save**.

Rejecting the draft discards the proposal. Approving it saves the schedule.

### Maintain study blocks

In the schedule view, use the available actions to:

- Mark a block completed and record actual study minutes.
- Mark a block missed.
- Cancel a block.
- Move or resize a block manually.
- Lock a block to protect it from automatic changes.

A manual adjustment is saved as a protected block. Check its time against your calendar before saving.

### Recover after a missed session

1. Mark a missed block as missed, or use the overdue work shown by ILMUtime.
2. Select **Replan Missed Work**.
3. Review the recovery proposal and any actual minutes you entered.
4. Check the remaining available windows and the unscheduled work.
5. Choose **Approve Recovery Plan** only when the revised proposal is acceptable.

The recovery proposal preserves completed and protected/locked work. It remains a draft until you approve it.

### Study streaks

Complete the first-use streak setup when prompted. Choose a daily focus-minute goal and the days you intend to study. ILMUtime displays current/best streak information, daily progress, a weekly view and milestones based on recorded focus sessions. A streak should be interpreted using actual focus-session records, not simply planned calendar time.

### Export your timetable

1. Choose **Export Calendar**.
2. Choose the date range and any course filter.
3. Decide whether completed blocks should be included.
4. Download the .ics file.
5. Import that file into Apple Calendar, Outlook or Google Calendar using the calendar application's import function.

The .ics export is a one-off file. Changes made later in LearnFlow do not automatically update an already imported calendar.

## 8. Use Focus Mode

1. Open **Focus Mode**.
2. Optionally select a course and a lesson/task. You can also run a session without a course.
3. Choose a preset:
   - Classic Pomodoro: 25 minutes focus / 5 minutes break.
   - Extended Focus: 50 minutes focus / 10 minutes break.
   - Custom: set focus and break durations.
4. Select **Start focus**.
5. Use **Pause** and **Resume** when needed.
6. Use **Skip break** to move past a break, or **End session** to stop the current session.
7. Review the session history and sync state when available.

The timer is timestamp-based and is designed to remain accurate after refresh. It can link a session to a course/task, but does not automatically mark that task complete. Use ILMUtime to update task progress.

### Background sound

1. Select a soundscape.
2. Press Play to start locally generated audio.
3. Adjust volume or choose Mute.
4. Set an optional auto-stop duration and start its countdown.
5. Press Pause to stop the sound when you no longer need it.

Sound is generated by the Web Audio API in your browser. It is not streamed from a music provider. Browser autoplay policies may require you to press Play yourself.

### Offline/pending focus records

When a focus record cannot be confirmed by Firestore, LearnFlow retains it in a local IndexedDB outbox for retry. A pending local record is not the same as a confirmed cloud record. Reconnect to the internet and reopen/activate the app so the retry flow can run. Do not clear browser site data while records are still pending.

## 9. Troubleshooting

| Situation | What to check |
|---|---|
| Cannot sign in | Check email/password, Google sign-in availability and the configured Firebase authorised domain. |
| Course page does not auto-fill | The page may require sign-in, block automated requests, expose no syllabus headings or be unavailable to the reader. Save the URL as a reference and enter details manually. |
| AI structuring is unavailable | Check consent, source permissions, Firebase AI Logic/App Check configuration and model quota. Continue with manual parsing/editing. |
| PDF text is missing | Check whether it is scanned, password-protected, damaged, oversized or beyond page/OCR limits. Scanned pages need OCR and can contain recognition errors. |
| Screenshot text is inaccurate | Use clearer images, rotate/reorder them and correct the recognised text manually. |
| Tasks do not appear in the timetable | Enter a positive duration estimate, select the course and ensure availability exists within the planning horizon. |
| Some tasks remain unscheduled | Review estimates, deadlines, daily cap, session-length settings and available hours. Do not force a schedule that does not fit your real calendar. |
| Recovery plan cannot place all work | Reduce remaining workload, add real availability, adjust estimates or leave work unscheduled. Review the draft before approval. |
| Focus session does not sync | Reconnect, reopen the app and check whether the record remains pending. Do not assume a pending record is cloud-confirmed. |
| Calendar does not update after export | Export and import a new .ics file. The existing import is not a live sync. |

## 10. Suggested real-user evaluation

For a useful test, ask a learner who is not the developer to complete the following without being coached through every click:

1. Navigate from Dashboard to My Courses and create a course.
2. Review and correct its modules/tasks.
3. Set weekly availability and a timezone in Settings.
4. Generate and review an ILMUtime draft.
5. Capture a screenshot of the ILMUtime schedule after saving.
6. Start and end a Focus Mode session.
7. Mark a planned block missed and review a recovery proposal.
8. Complete the one-page feedback survey.

Ask permission before capturing a screenshot or quotation. Hide the learner's email, personal calendar information and confidential course details. The screenshot should demonstrate the ILMUtime schedule, not reveal private account data.

## 11. Known limitations

- The page-reader provider permissions and the written URL policy in docs/SPECIFICATION.md v1.5 need a formal reconciliation before public release.
- A successful live Gemini request in the release environment has not been verified. AI may be unavailable due to setup or quota.
- Microsoft Learn official API access needs Entra application credentials.
- Coursera catalogue data-use permissions remain unverified and AI processing is gated.
- The page reader does not retrieve restricted or sign-in-only lesson content.
- The PWA does not provide native-app capabilities or guaranteed background execution.
- Calendar export is one-way.
- OCR results need human review, especially on low-resolution or dense pages.

For the product rationale, platform comparison and technical stack, see the repository README.
