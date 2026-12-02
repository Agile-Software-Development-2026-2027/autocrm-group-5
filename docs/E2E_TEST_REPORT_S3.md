# Sprint 3 End-to-End Integration Test Report (SCRUM-108 / SCRUM-109)

- **Date:** 2026-12-02
- **Branch:** `main`
- **Environment:** Windows local environment — Angular (`:4200`), Spring Boot (`:8080`), WhisperX FastAPI (`:8000`), H2 file DB (`./data/autocrm`), ngrok HTTPS tunnel.

## 1. Automated CI Checks

All automated pipelines and local test suites passed prior to final E2E verification:
- [x] Backend Maven build & JUnit tests (`./mvnw -B verify`)
- [x] Python microservices test suites (`pytest` / `manage.py test` on `transcription-service` and `keypoints-services`)
- [x] Frontend Vitest unit/component tests (`231` tests passing) & Angular production build (`npm run build`)

## 2. Live Dual-Input E2E Smoke Test (Zero Manual API Calls)

### Step 1 — Automatic Fireflies Ingestion (SCRUM-24, SCRUM-8)

- **Action:** Started a Google Meet session from the shared team account, admitted the Fireflies bot, and ended the call.
- **Result:** Fireflies delivered a signed `meeting.transcribed` webhook via ngrok to `POST /api/webhooks/fireflies` (`200 OK`). Spring Boot fetched the transcript via GraphQL and persisted it in H2 (`source: FIREFLIES`, `status: DONE`).
- **Evidence:** Meeting Title: `svr-utuv-giy`

### Step 2 — Manual Audio Upload & H2 Persistence Verification (`SCRUM-38`, `SCRUM-17`, `SCRUM-88`)

- **Action:** Uploaded a local audio recording via the Angular frontend (`POST /api/transcriptions/upload`), restarted Spring Boot (`:8080`), and inspected the H2 file database (`./data/autocrm.mv.db`) directly through an external SQL client while the backend was stopped.
- **Result:** WhisperX transcribed the audio asynchronously (`source: MANUAL`, `status: DONE`). Both `FIREFLIES` and `MANUAL` records survived the server restart, appeared in the Unified Inbox (`GET /api/transcriptions`), and were confirmed directly inside the `TRANSCRIPTS` table via SQL query.

### Step 3 — Transcript Review & Multi-Transcript HubSpot Deal Sync (SCRUM-98, SCRUM-100)

- **Action:** Opened and edited the transcript text in the Angular review editor, selected both stored transcripts (`FIREFLIES` + `MANUAL`), picked Deal `Testing-test` (`550453671110`) from the HubSpot dropdown (`GET /api/hubspot/deals`), and triggered sync (`POST /api/hubspot/sync`).
- **Result:** Two associated Notes (`associationTypeId: 214`) were created on the target Deal in HubSpot containing the reviewed transcripts.
- **Evidence:** Target Deal ID: `550453671110` | Created Note IDs: `<555259094226>`, `<555139001559>`

### Step 4 — AI Action-Points & Tasks Live Preview (`SCRUM-105`, `SCRUM-111`)

- **Action:** Opened a stored transcript in `TranscriptReviewPage`, edited the text inside the editor, tested blank/whitespace-only input, and temporarily stopped `keypoints-services` (`:8701`).
- **Result:**
  - Opening the transcript displayed the loading spinner and rendered the `Extracted Insights` side panel (`Action Points` and `Tasks`) returned by `POST /api/extractions` (`gemini-3.5-flash-lite`).
  - Modifying the transcript text triggered a single re-extraction request after the `1000ms` debounce and updated the preview panel without losing user edits.
  - Clearing text or typing whitespace only skipped unnecessary extraction calls.
  - Stopping `keypoints-services` displayed the `"Il servizio non è disponibile."` error banner cleanly while preserving the editor content.

## Scope Notes & Deferred Items

- **SCRUM-112 (HubSpot Action Points & Tasks Sync):** Scheduled for Sprint 4; `POST /api/hubspot/sync` gracefully falls back to syncing
transcript Notes without blocking the user.
- **`SCRUM-121` (Frontend Test Cleanup):** Replace the `@lucide/angular` barrel import in `insights-preview.ts` with direct icon imports to speed up Vitest `TestBed` initialization on Windows.

