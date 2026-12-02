# Sprint 3 End-to-End Integration Test Report (SCRUM-108 / SCRUM-109)

- **Date:** 2026-12-01
- **Environment:** Windows local environment — Angular (`:4200`), Spring Boot (`:8080`), WhisperX FastAPI (`:8000`), H2 file DB (`./data/autocrm`), ngrok HTTPS tunnel.

## 1. Automated CI Checks
All automated pipelines on `main` passed prior to manual E2E verification:
- [x] Backend Maven build & JUnit tests (`./mvnw -B verify`)
- [x] Python microservices tests (`pytest` on `transcription-service` and `keypoints-services`)
- [x] Frontend Vitest suite & Angular production build (`npm run test:ci`, `npm run build`)

## 2. Live Dual-Input E2E Smoke Test (Zero Manual API Calls)

### Step 1 — Automatic Fireflies Ingestion (SCRUM-24, SCRUM-8)
- **Action:** Started a Google Meet session from the shared team account, admitted the Fireflies bot, and ended the call.
- **Result:** Fireflies delivered a signed `meeting.transcribed` webhook via ngrok to `POST /api/webhooks/fireflies` (`200 OK`). Spring Boot fetched the transcript via GraphQL and persisted it in H2 (`source: FIREFLIES`, `status: DONE`).
- **Evidence:** Meeting Title: `<svr-utuv-giy>`

### Step 2 — Manual Audio Upload & Persistence (SCRUM-38, SCRUM-17)
- **Action:** Uploaded `<sprint3_test.m4a>` via the Angular frontend (`POST /api/transcriptions/upload`).
- **Result:** WhisperX transcribed the audio asynchronously; the transcript was saved in H2 (`source: MANUAL`, `status: DONE`). Restarted Spring Boot (`:8080`) and refreshed the browser: both `FIREFLIES` and `MANUAL` transcripts persisted in the Unified Inbox (`GET /api/transcriptions`).
- **Evidence:** Job ID: `<>`

### Step 3 — Transcript Review & Multi-Transcript HubSpot Deal Sync (SCRUM-98, SCRUM-100)
- **Action:** Opened and edited the transcript text in the Angular review editor, selected both stored transcripts (`FIREFLIES` + `MANUAL`), picked Deal `Testing-test` (`550453671110`) from the HubSpot dropdown (`GET /api/hubspot/deals`), and triggered sync (`POST /api/hubspot/sync`).
- **Result:** Two associated Notes (`associationTypeId: 214`) were created on the target Deal in HubSpot containing the reviewed transcripts.
- **Evidence:** Target Deal ID: `550453671110` | Created Note IDs: `<555259094226>`, `<555139001559>`

### Step 4 — AI Action-Points & Tasks Live Preview (`SCRUM-105`, `SCRUM-111`)
- **Action:** Opened a stored transcript in `TranscriptReviewPage` and edited the text inside the editor.
- **Result:** The `InsightsPreview` side panel displayed a loading spinner and rendered the structured `actionPoints` and `tasks` returned by `POST /api/extractions` (`gemini-3.5-flash-lite`). After modifying the transcript text and pausing for 1 second (1000 ms debounce), a single re-extraction request updated the preview panel without losing user edits.

## 3. Scope Notes & Deferred Items

- **SCRUM-112 (HubSpot Action Points & Tasks Sync):** Scheduled for Sprint 4; `POST /api/hubspot/sync` gracefully falls back to syncing
transcript Notes without blocking the user.