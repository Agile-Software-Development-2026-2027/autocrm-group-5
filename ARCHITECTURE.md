# AutoCRM architecture

## Purpose

AutoCRM helps a sales team move meeting content into HubSpot with less manual data entry. The application ingests Fireflies transcripts or transcribes uploaded audio, stores transcripts for review, extracts editable action points and tasks, and lets a user sync the reviewed content to a selected HubSpot Deal.

This document describes the runtime architecture and demo flow represented by the current `SCRUM-127-Final-E2E` branch, including recent consent, transcript deletion, real-time insight, and Suggested Deal work. It distinguishes implemented behavior from live-account checks that still need evidence.

## Runtime topology

`docker-compose.yaml` builds and runs four services:

| Service | Implementation | Responsibility | Port |
| --- | --- | --- | ---: |
| `frontend` | Angular, served by Nginx | Upload/review UI, Unified Inbox, API proxy | 4200 |
| `backend` | Spring Boot / Java | REST API, Fireflies webhook and transcript retrieval, H2 transcript store, insight orchestration, HubSpot calls | 8080 |
| `transcription` | Python service | Audio-to-text processing | 8000 |
| `keypoints` | Django / Python | LLM-assisted action point and task extraction | 8701 |

The frontend depends on the backend. The backend calls the transcription and keypoints services using their Compose service names. The backend also calls Fireflies and HubSpot over HTTPS. Fireflies webhook delivery requires an externally reachable HTTPS endpoint; local development can provide one with a tunnel such as ngrok.

```mermaid
flowchart LR
    User[User] --> UI[Angular UI / Nginx :4200]
    UI --> API[Spring Boot API :8080]
    FAI[Fireflies.ai] -->|signed meeting.transcribed webhook| API
    API -->|GraphQL transcript lookup| FAI
    API --> DB[(H2 file DB<br/>backend-data volume)]
    API -->|manual audio upload| TS[Transcription service :8000]
    API -->|transcript + available Deals| KP[Keypoints Django :8701]
    KP --> LLM[Configured LLM API]
    UI -->|review and save edits| API
    API -->|Deal lookup, Note and Task create| HS[HubSpot CRM]
    TS --> TM[(Whisper model cache<br/>whisper-models volume)]
    KP --> KDB[(Keypoints data<br/>keypoints-data volume)]
```

## Data flows

### Fireflies transcript

1. Fireflies posts a `meeting.transcribed` event to the Spring Boot webhook endpoint.
2. The backend validates the configured webhook signature and fetches transcript details from the Fireflies GraphQL API.
3. The backend saves the transcript and meeting metadata in its H2 database and makes it available in the Unified Inbox.
4. The user can open the transcript for review or select completed transcripts in the Inbox and sync them to a HubSpot Deal.

### Manual audio upload

1. The user selects an accepted audio file in the Angular Audio Upload screen.
2. The user confirms that all participants consented to recording and processing. The frontend disables submission until a file is selected and this checkbox is checked; this is a frontend gate.
3. The frontend posts the file to the backend. The backend checks the extension and size and submits it to the transcription service.
4. The transcription service processes the audio; the frontend waits for the result and opens Transcript Review.
5. The transcript is stored by the backend and appears in the Unified Inbox.

The consent control records the user's confirmation in the upload flow; the backend does not independently verify each participant's consent. The temporary uploaded audio file is deleted after processing, whether the job succeeds or fails. The transcript remains in the persistent application database until deleted by the user.

### Insight extraction and review

1. The real-time insight agent sends transcript text and available Deal context to the keypoints service.
2. The keypoints service calls the configured LLM provider and validates the returned action points, tasks, and optional suggested Deal against the available Deal list.
3. The backend persists extracted insight data. In active review, transcript edits trigger a debounced re-extraction; the frontend refreshes the action point/task preview and saves edited insight lists against the transcript.
4. The active review flow shares one HubSpot Deal catalog across the review controls and sends available Deals to extraction. It only displays a suggestion whose Deal ID matches the catalog. When saved insights already exist, a suggestion-only request omits the transcript ID so it cannot replace the saved insights.

The Insights panel displays a **Deal suggerito** card below the action points and tasks when extraction finds a matching Deal. **Applica** sets that Deal in both the selector and Deal Code field; it does not call the sync endpoint. Manual selection remains available. Editing the transcript or switching transcripts invalidates the prior suggestion so a delayed result cannot be applied to a different draft.

In the current routes, the suggested Deal flow is enabled for the active transcript review after upload. The stored-transcript review route does not enable HubSpot review actions, so the suggestion flow is not requested there unless that route is changed.

### HubSpot sync

1. The user selects a Deal and submits the reviewed transcript from the review actions.
2. The backend resolves a Deal by exact name or numeric ID.
3. It creates a HubSpot Note associated with that Deal using association type `214`. The Note contains the transcript text and, when present, the action points.
4. It creates one native HubSpot Task per reviewed task item, associated with the Deal using association type `216`. Task failures are reported separately and do not roll back an already-created Note.

In the current implementation, action points are written into the Note; they are **not** turned into HubSpot Tasks. Only items in the Tasks list become native Tasks. HubSpot writes have been verified in code and mocked/unit tests in the repository, but require a live account run to establish actual Deal, Note, and Task IDs.

## Persistence

| Data | Store | Compose volume |
| --- | --- | --- |
| Transcript jobs and transcript text | H2 file database at `./data/autocrm` inside the backend container | `backend-data` mounted at `/app/data` |
| Extracted and edited insights | Keypoints service database at `/app/data/db.sqlite3` | `keypoints-data` mounted at `/app/data` |
| Downloaded transcription models | Model directory `/models` | `whisper-models` mounted at `/models` |

Container replacement preserves these named volumes. Removing the Compose volumes deletes the corresponding persisted data. Uploaded audio is staged for processing; the persistent transcript and insight records are separate from that temporary upload file.

## Deletion and privacy safeguards

- The Unified Inbox Delete action calls `DELETE /api/transcriptions/{id}`. The backend removes the transcript and its linked action points/tasks from the application database.
- The uploaded audio file is temporary and is deleted after the transcription job finishes.
- Backend logging avoids writing raw transcript content or API secrets. Normal operational messages use identifiers, filenames, counts, and statuses.
- The recording-consent checkbox is enforced in the frontend before manual upload. The confirmation does not replace obtaining consent from every participant.

See [docs/privacy-compliance.md](docs/privacy-compliance.md) for the documented safeguards and implementation references.

## Configuration and trust boundaries

- `.env.example` lists local settings and placeholder values. Create `.env` for real credentials; do not commit it.
- The backend uses `HUBSPOT_API_TOKEN` for Deal lookup, Notes, and Tasks.
- Fireflies ingestion uses `FIREFLIES_API_KEY` and `FIREFLIES_WEBHOOK_SIGNING_SECRET`.
- Insight extraction uses the configured LLM endpoint/model and shared service API keys.
- The transcription service and keypoints service are internal Compose dependencies. Their API keys should be configured consistently with the backend.
- Transcripts and uploaded recordings may contain personal data. Use recordings only with the appropriate authorization and keep credentials and demo evidence out of source control.

## Starting the system

After creating and configuring `.env`, build and start the complete stack from the repository root:

```sh
docker compose up --build
```

The web app is available at [http://localhost:4200](http://localhost:4200). The complete setup walkthrough and user flow are in [README.md](README.md); the webhook tunnel setup is in [docs/fireflieswebhook-and-ngrok-config.md](docs/fireflieswebhook-and-ngrok-config.md).

## CI workflows

The repository defines three GitHub Actions workflows:

- `ci.yml`: Maven verification, transcription-service pytest, and keypoints Django tests.
- `frontend-ci.yml`: Angular Vitest/HTTP-mock tests and production build.
- `docker-ci.yml`: Compose configuration validation and image builds.

Workflow definitions show what CI runs; consult GitHub Actions for the latest run result. A successful local source review is not a substitute for a green run or live end-to-end HubSpot verification.

## SCRUM-127 live verification still needed

- Run the complete stack using the requested Compose command and record the actual output/environment.
- Exercise Fireflies and manual audio scenarios; verify the consent checkbox is checked for manual upload and both source types appear in the Unified Inbox.
- Verify transcript and insight persistence after restarting containers, then verify Delete removes the selected transcript and its insights.
- In Docker, verify the Suggested Deal card appears in active review, that **Applica** updates both Deal fields without syncing, and that manual selection still works. Confirm whether suggestions must also appear when opening saved transcripts from the Unified Inbox.
- Confirm whether action points should remain in the Note (current behavior) or also become native HubSpot Tasks (literal Jira acceptance wording).
- On the agreed shared-account Deal, verify the Note body, task contents, associations, and returned IDs in HubSpot; attach screenshots and IDs to [the E2E report](docs/E2E_TEST_REPORT_S4.md).
