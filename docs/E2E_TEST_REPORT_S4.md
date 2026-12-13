# SCRUM-127 Sprint 4 E2E report

- **Prepared:** 2026-12-13
- **Branch:** `SCRUM-127-Final-E2E`
- **Target Deal:** `Progetto Corso di Informatica` (requested; Deal ID not yet recorded)
- **Purpose:** Track the requested Docker Compose and HubSpot end-to-end demonstration without presenting unobserved results as passes.

## Result at preparation time

**Not yet accepted as a completed live E2E run.** The user reports that Docker works and that one use case has been run on another computer. The run details, screenshots, transcript IDs, HubSpot Deal ID, Note IDs, Task IDs, and current CI run links were not available in this checkout. No real transcript, audio file, HubSpot record, screenshot, or ID is fabricated in this report.

The repository code implements the main transcript-to-HubSpot path. The current SCRUM-127 branch still has the following checklist gaps or integration work to resolve:

1. The manual Audio Upload page has no GDPR consent checkbox or consent gate.
2. The Suggested Deal feature is implemented on the active SCRUM-135 feature branch but is not yet included in this SCRUM-127 branch. It appears in the active review flow; the stored-transcript route does not enable HubSpot review actions and therefore does not request the suggestion.
3. HubSpot sync puts action points into the associated Note and creates native HubSpot Tasks only for items in the Tasks list. Confirm whether the acceptance wording expects action points to become Tasks too.

The feature branch's frontend run was reported as 285/285 tests passing across 18 files, with a successful production build; the PR description also reports a manual Docker/HubSpot check. These results have not been independently run on this SCRUM-127 branch. See [ARCHITECTURE.md](../ARCHITECTURE.md) for the feature behavior and route scope.

## Run status

| Check | Status | Evidence / next step |
| --- | --- | --- |
| `docker compose up --build` starts the full stack | User reports Docker is working; not run in this session | Capture the command and successful service startup on the demo machine. |
| Fireflies transcript appears in Unified Inbox | Pending evidence | Record meeting title, transcript/job ID, and screenshot. |
| Manual audio upload with GDPR consent checked | Blocked by missing UI control | Implement and verify the consent control, then record file name and transcript/job ID. Do not claim consent was checked in the current build. |
| Both transcripts survive container restart | Pending | Record the two transcript IDs before and after restart and capture the Inbox. |
| Suggested Deal and edited insights in active review | Implemented on SCRUM-135 feature branch; integration and SCRUM-127 Docker verification pending | After integrating the feature, record transcript ID, suggested Deal, applied selector/code values, no-sync result, and saved insight values. |
| Note and native Task records visible on target HubSpot Deal | Pending live HubSpot verification | Record Deal, Note, and Task IDs; verify the Note includes the full reviewed text and association type `214`, and each reviewed task has association type `216`. |
| Screenshot evidence | Not supplied in this checkout | Save redacted screenshots under `docs/evidence/s4/` and link them below. |
| GitHub Actions pipelines green | Not checked | Link the current backend/Python, frontend, and Docker workflow runs after they complete. Workflow definitions alone do not prove a green result. |

## Scenario plan and evidence

The request asks for two or three realistic use cases. The user currently has one use case on another computer and may capture evidence there later. The table below is intentionally a run sheet until the live runs and evidence are supplied.

| Scenario | Input | Steps | Status / evidence |
| --- | --- | --- | --- |
| A — Fireflies call | A real authorized Fireflies meeting transcript | Start the full stack with `docker compose up --build`; confirm ingestion in Unified Inbox; open it; review/edit action points or tasks; sync to `Progetto Corso di Informatica`; inspect the Deal timeline. Restart containers and check the transcript remains. | Pending. Meeting title, transcript ID, Deal ID, Note ID, Task IDs, and screenshots: **not recorded**. |
| B — Manual recording | A real authorized audio recording | Upload through Audio Upload after the required consent UI is available; confirm the transcript appears in Unified Inbox; edit and save insights; sync and inspect the same Deal; restart containers and re-check persistence. | Pending and blocked at consent step in the current UI. File/transcript and HubSpot IDs: **not recorded**. |
| C — Optional second Fireflies call | A second real authorized meeting, if available | Repeat Scenario A with a distinct meeting and confirm the second transcript and CRM objects are independently associated with the target Deal. | Optional; not run. |

Synthetic transcripts can be used for a clearly labeled local rehearsal, but they do not count as real Fireflies or manual-audio acceptance evidence. Do not substitute invented IDs or screenshots for the live run.

## Live walkthrough to complete

1. Confirm `.env` has the integration credentials on the demo machine; do not copy credentials into this report.
2. From the repository root, start the stack using only:

   ```sh
   docker compose up --build
   ```

3. Open `http://localhost:4200` and verify all Compose services are ready.
4. Ingest a real Fireflies transcript and upload a real audio recording with the consent control checked (after it is implemented). Record both transcript IDs and capture the Unified Inbox.
5. After the Suggested Deal feature is integrated into this branch, open a transcript in the active review flow. Verify the card shows the matching Deal, click **Applica**, confirm the dropdown and Deal Code change without a sync request, and confirm manual Deal selection still works. Edit at least one action point or task, save, and reload to verify the saved value. The current stored-transcript route does not enable this suggestion flow; confirm whether that route is in scope.
6. Select the `Progetto Corso di Informatica` Deal and sync. In HubSpot, inspect the Deal timeline: confirm the Note contains the full reviewed transcript and action points, and each reviewed task appears as a native Task linked to that Deal.
7. Record the Deal ID, Note IDs, Task IDs, transcript IDs, and redacted screenshots. Restart the containers without deleting volumes, reopen the Inbox, and verify both transcripts remain.
8. Link the latest passing GitHub Actions runs for backend/Python, frontend, and Docker Compose validation.

## Evidence to add after the live run

| Artifact | Value |
| --- | --- |
| Fireflies meeting title and transcript ID | Pending |
| Manual audio file name and transcript ID | Pending |
| Target Deal name and HubSpot Deal ID | `Progetto Corso di Informatica` / pending |
| HubSpot Note ID(s), association type, and verification screenshot | Pending |
| HubSpot Task ID(s), association type, and verification screenshot | Pending |
| Transcript IDs before and after container restart | Pending |
| Screenshots | Pending under `docs/evidence/s4/` |
| CI run URLs and results | Pending |

## Functionality implemented in the current build

The current application includes these capabilities relevant to the demo:

- Docker Compose starts the Angular frontend, Spring Boot backend, transcription service, and keypoints service together.
- Fireflies transcripts and manually uploaded audio are supported as transcript sources. Saved transcripts are listed in the Unified Inbox and persisted in application data volumes.
- The review flow supports transcript editing and extracting, adding, editing, or removing action points and tasks. Edited insight data is saved against its transcript; task due dates are supported.
- The active review flow can show an AI-suggested HubSpot Deal. The **Applica** button selects it in the Deal dropdown and Deal Code without syncing; manual Deal selection remains available. Suggestions use the available Deal catalog, and stale responses are discarded after transcript edits or switches. This feature is on the SCRUM-135 branch and awaits integration into this SCRUM-127 branch; suggestions are not requested in the stored-transcript route.
- HubSpot sync associates a Note containing the transcript and action points with the selected Deal (`214`) and creates native HubSpot Tasks for task items (`216`). Action points currently remain in the Note rather than becoming Tasks themselves.

These are capabilities found in the repository code; the pending live run and evidence above are still needed to confirm the full Docker and shared-account workflow. The report focuses on implemented functionality rather than listing individual pull requests.

## Automated test and CI status

No automated suite or Docker build was run while preparing this report. The repository defines these workflows:

- `.github/workflows/ci.yml`: Maven verification, transcription-service pytest, and keypoints Django tests.
- `.github/workflows/frontend-ci.yml`: Vitest/HTTP mock tests and Angular production build.
- `.github/workflows/docker-ci.yml`: `docker compose config --quiet` and Compose image builds.

The current green/red state must be read from GitHub Actions. A local workflow file or the previous Sprint 3 report is not evidence that these current pipelines passed.

## Prior report context

`docs/E2E_TEST_REPORT_S3.md` records a December 2, 2026 Sprint 3 run against a different Deal and predates some functionality summarized above. It is useful historical context but does not establish SCRUM-127 Sprint 4 acceptance.
