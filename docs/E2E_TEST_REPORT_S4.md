# SCRUM-127 Sprint 4 E2E report

- **Prepared:** 2026-12-13
- **Branch:** `SCRUM-127-Final-E2E`
- **Target Deal:** `Progetto Corso di Informatica`
- **HubSpot Deal ID:** `554343231687`
- **Evidence source:** screenshots supplied by the user in this chat and the user's report that the scenarios and features work successfully. Screenshot observations are identified separately from user-reported checks.

## E2E outcome

The supplied screenshots show parts of the demo flow across Fireflies/manual transcript intake, review, Suggested Deal selection, HubSpot Note creation, and native HubSpot Task activity. The user confirms that the scenarios and features work, including applying the Suggested Deal and the end-to-end Docker flow. The upload screenshot shows the participant-consent checkbox selected. Some details were not captured in screenshots or IDs: the exact `docker compose up --build` startup command, transcript/job IDs, Task IDs, and the before/after state around a container restart. Current GitHub Actions results also need a separate check.

The screenshot files arrived embedded in the chat and are not available as local image files in this checkout. The report records their visible evidence; any images you choose to include can be added later under `docs/evidence/s4/` for reviewers.

## Scenarios and visible evidence

| Scenario | Visible evidence | Result and limits |
| --- | --- | --- |
| Fireflies transcript | Unified Inbox screenshot shows `Sprint 3 Review`, source `Fireflies`, status `Completata`. The HubSpot timeline screenshot shows a note containing speaker-labelled meeting text. | Transcript intake and completed Inbox entry are visually confirmed. Transcript/job ID and this note's HubSpot ID are not visible. |
| Manual audio upload with consent | Audio Upload screenshot shows `call_01_primo_incontro.wav` selected and the participant-consent checkbox checked. | Consent UI and the selected-file state are visually confirmed. The screenshot does not show the upload response or job ID. |
| Transcript review, insights, and Suggested Deal | Review screenshot shows an editable transcript, one action point, two tasks with due dates, the `Deal suggerito` card for `Progetto Corso di Informatica`, and the same Deal selected in the HubSpot dropdown and Deal Code (`554343231687`). | Review/insight state and selected destination are visually confirmed. The user confirms **Applica** was tested successfully. The screenshot itself does not show the click or a Network panel; the earlier frontend test output includes a test applying the suggestion without syncing. |
| HubSpot synchronization | Review success message shows Note ID `559942253778`. The HubSpot Deal activity screenshot shows a Note and native Task entries, including `Selezionare tre registrazioni e inviare i relativi deal di HubSpot` (due `17/12/2026`) and `Preparare l'ambiente di prova e inviare una breve guida introduttiva` (due `18/12/2026`). | Deal Note and Task activity are visually confirmed on the target Deal. Task IDs and association type IDs are not visible in the screenshots. The Note ID is recorded from the review success panel. |
| Additional manual rehearsal files | Unified Inbox screenshot shows completed manual entries including `autocrm-demo-call.wav`, `call_01_primo_incontro.wav`, and `file_example_MP3_700KB.mp3`. | Multiple completed manual transcript rows are visible. Filenames alone do not prove separate real-world meetings; generated/synthetic audio should be labeled as rehearsal data. |

## Screenshots referenced

These are labels for the screenshots supplied in chat; image files have not yet been added to the repository. They illustrate the flow but do not need to cover every interaction the user tested.

1. **Upload consent:** `call_01_primo_incontro.wav` selected; participant consent checked.
2. **Transcript review and sync result:** transcript, action point/task panel, target Deal, and Note ID `559942253778`.
3. **HubSpot Deal activity:** target Deal and Note/Task timeline entries.
4. **Suggested Deal:** suggested Deal card and Deal selection fields populated with the target Deal.
5. **Unified Inbox:** completed Fireflies and manual transcript rows.
6. **Compose logs:** backend logs displayed with `docker compose logs -f backend`; the image shows transcript deletion log entries, not a before/after container restart comparison.

If useful for reviewers, add the available images under `docs/evidence/s4/` and link them here. The report can record user-tested behavior without a screenshot for every action. Redact participant names or other personal data if images will be published.

## Persistence, deletion, and privacy

- The user reports that the end-to-end flow works, including transcript persistence. The screenshots do not show the same transcript IDs before and after a container restart, so that detail is user-reported rather than independently visible in this report.
- The terminal image shows transcript/insight deletion log entries. It does not show which UI action initiated deletion or prove that a particular record is absent afterward.
- The upload screenshot visually confirms that the consent checkbox was checked for the shown manual upload.
- The application provides transcript deletion from the Inbox, removal of linked insights, temporary audio cleanup after processing, and safeguards against logging transcript bodies or API secrets. See [Privacy & GDPR Compliance](privacy-compliance.md).

## Functionality included in the current branch

- Docker Compose runs the Angular frontend, Spring Boot backend, transcription service, and keypoints service.
- Fireflies webhook ingestion and manual audio upload both feed transcripts into the Unified Inbox.
- Manual audio upload requires participant-consent confirmation in the UI.
- Transcript edits trigger debounced AI insight extraction. Action points and tasks can be added, edited, and saved; task due dates are displayed.
- The active review flow can show an AI-suggested HubSpot Deal. **Applica** fills the Deal dropdown and Deal Code without synchronizing; manual selection remains available. Stale suggestions are discarded after transcript edits or transcript switches.
- HubSpot sync creates a Deal Note (`214`) containing the transcript and action points, and native HubSpot Tasks (`216`) for task items. The screenshots show the Note/Task activity but do not expose association type IDs or Task IDs.
- Users can delete saved transcripts and their insights from the Unified Inbox. Temporary uploaded audio is removed after processing.
- The real-time insight agent flow sends the current transcript to the keypoints service after edits and refreshes the action point/task preview for review.

## Automated checks reported

The user supplied a local frontend run with:

- `npm ci`
- `npm run test:ci`: **285 tests passed across 18 files**.
- `npm run build`: production build completed successfully.

The run output also reported one moderate npm audit vulnerability and install-script approval warnings. The frontend results were not rerun by this report after merging the newest main changes. Maven/JUnit, Python pytest/Django, Docker image build validation, and current GitHub Actions status are not evidenced here and must be checked before claiming all CI acceptance criteria are green.

## Remaining evidence to complete acceptance

1. Add the supplied screenshots to `docs/evidence/s4/` and link them in this report.
2. Record Fireflies/manual transcript IDs and Task IDs; capture the HubSpot association details if acceptance requires proving types `214` and `216` directly.
3. Capture the initial `docker compose up --build` startup and verify transcript IDs remain after stopping/restarting the stack without deleting volumes.
4. Check the latest backend/Python, frontend, and Docker GitHub Actions runs and link the green results.
5. Confirm whether the Suggested Deal card is required when opening a saved transcript from the Unified Inbox. The current route enables the suggestion flow in active transcript review, while the stored-transcript route does not enable HubSpot review actions.
6. Confirm the acceptance wording for action points: current behavior adds them to the Deal Note; only task items become native HubSpot Tasks.

## Recent report context

`docs/E2E_TEST_REPORT_S3.md` records an earlier Sprint 3 run against a different Deal. This Sprint 4 report uses the newer target Deal and records the user-supplied screenshots without treating the screenshots as proof of restart persistence or green CI.
