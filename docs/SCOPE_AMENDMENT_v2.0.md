# Scope Amendment v2.0 — Phase 5A
**Project:** LearnFlow AI
**Date:** 2026-12-02
**Baseline:** PRD.md v1.1 + SPECIFICATION.md v1.5 (unchanged)
**Supersedes:** nothing — this is an additive amendment

This amendment records the Phase 5A approved scope expansion. Original P0
requirements in PRD v1.1 and SPECIFICATION v1.5 remain the baseline; nothing
below rewrites them.

## 1. ILMUtime product identity
- The Study Planner experience is named **ILMUtime** with the tagline
  **"Your time for knowledge."**
- Applies to: navigation, planner header, planner wizard, schedule views,
  streak dashboard.
- Routes, repository, Firebase project and Netlify site names are unchanged.
- LearnFlow AI remains the product name; ILMUtime is the study-organisation
  experience within it.

## 2. Firestore pending-write and sync-state behaviour
- Focus-session records are written through a durable local outbox
  (IndexedDB, `learnflow-focus-outbox`).
- States: `local_pending` → `syncing` → `synced` | `sync_failed`
  (retry-capped, record retained locally).
- Stable session ids are generated before first save; retries are idempotent
  (same document id → never a duplicate Firestore record).
- Retry triggers: app load, browser online event, tab re-visible.
- UI rule: locally pending records are always distinguishable from
  cloud-confirmed records.

## 3. Course intake accessibility
- Screenshot Import is available directly on the `/courses/new` intake grid
  (previously only inside the wizard's source stage).
- Scanned-PDF OCR: pages without selectable text are rendered by PDF.js and
  recognised locally by Tesseract.js. Selectable pages are never OCRed.
  Caps: 30 OCR pages/run, 15 MB, 200 pages (v1.5 alignment).
- OCR is fully on-device; no PDF/image uploads. AI structuring of OCR output
  remains behind the existing consent gate.

## 4. Interactive Draft Plan Review
- The compact proposal list is replaced by a four-panel review editor:
  Overview, Calendar Editor (drag-swap, duration adjustment, undo,
  validation against availability/overlap/buffer/daily-caps/protected
  blocks, 15-minute snapping), Unscheduled & Conflicts, Final Review with
  **Final Approve & Save**.
- The deterministic scheduling engine is unchanged; manual adjustments are
  validated against the same constraints and affect draft data only.

## 5. ILMUtime Streaks
- Streaks derive from actual recorded focus minutes (`focusSessions`).
- Setup wizard: daily goal (15/25/30/45/custom), weekly study days with rest
  days (never break the streak), review + confirm; reopenable.
- Goals are dated (`effectiveFrom`); history is not rewritten.
- Dashboard: current/best streak, today's progress, weekly calendar,
  milestones (7/14/30/60/100), per-day session inspection.

## 6. Forage simulation planning
- Manual external job-simulation records ("Add a Forage Simulation").
- Policy: zero automated retrieval of Forage content (no Firecrawl
  search/scrape/crawl/interact, no parsing). The URL is a link reference
  only; tasks are manually entered; completion is tracked in LearnFlow while
  submission stays on Forage.

## 7. Focus soundscapes
- The 4-option noise panel is expanded to 16 procedural soundscapes
  (Balanced/Bright/Dark Noise, Ocean, Rain, Stream, Night, Fire, Babble,
  Steam, Aeroplane, Boat, Bus, Train, Rain on Roof, Quiet Night), grouped by
  category.
- All audio is generated locally via the Web Audio API. No recordings, no
  paid services, no autoplay, full resource cleanup.
