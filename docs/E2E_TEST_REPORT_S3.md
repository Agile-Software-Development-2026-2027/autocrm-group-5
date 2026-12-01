# Sprint 3 End-to-End Integration Test Report (SCRUM-108 / SCRUM-109)

- **Date:** 2026-12-01
- **Environment:** Windows local environment — Angular (`:4200`), Spring Boot (`:8080`), WhisperX FastAPI (`:8000`), H2 file DB (`./data/autocrm`), ngrok

## 1. Automated CI Checks
All automated pipelines on `main` passed prior to manual E2E verification:
- [x] Backend Maven build & JUnit tests (`./mvnw -B verify`)
- [x] Python microservices tests (`pytest` on `transcription-service` and `keypoints-services`)
- [x] Frontend Vitest suite & Angular production build (`npm run test:ci`, `npm run build`)

## 2. Live Dual-Input E2E Smoke Test (Zero Manual API Calls)

### Step 1 — Automatic Fireflies Ingestion (SCRUM-24, SCRUM-8)


### Step 2 — Manual Audio Upload & Persistence (SCRUM-38, SCRUM-17)

### Step 3 — Transcript Review & Multi-Transcript HubSpot Deal Sync (SCRUM-98, SCRUM-100)

## 3. Scope Notes & Deferred Items

- **SCRUM-112 (HubSpot Action Points & Tasks Sync):** Scheduled for Sprint 4; `POST /api/hubspot/sync` gracefully falls back to syncing
transcript Notes without blocking the user.