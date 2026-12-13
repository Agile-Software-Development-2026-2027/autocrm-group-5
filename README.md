# AutoCRM

AutoCRM turns sales conversations into reviewed HubSpot CRM activity. It combines Fireflies transcript ingestion, manual audio transcription, transcript review, AI assisted action point and task extraction, and HubSpot synchronization.

## Current capabilities

- Receive Fireflies `meeting.transcribed` webhooks and retrieve the transcript from Fireflies.
- Upload an audio recording for transcription. Supported extensions are MP3, WAV, M4A, OGG/OGA, OPUS, WEBM, FLAC, AAC, and MP4; the default upload limit is 100 MB. The upload screen requires confirmation that all meeting participants consented to recording and processing.
- Review and edit transcripts in the web application and browse saved transcripts in the Unified Inbox.
- Use the real-time AI agent to extract and refresh action points and tasks as the transcript is edited (debounced); review, add, edit, and save insights, including task due dates.
- In the active transcript review flow, receive an AI-suggested HubSpot Deal. **Applica** selects it in the Deal dropdown and Deal Code field without syncing; manual Deal selection remains available. Stale suggestions are discarded after transcript edits or switches.
- Select a HubSpot Deal and sync the reviewed transcript. AutoCRM creates an associated Note (association type `214`), appends action points to that Note, and creates native HubSpot Tasks (association type `216`) for task items.
- Keep backend transcripts and insights in persistent Docker volumes across container restarts.
- Delete a saved transcript from the Unified Inbox; its stored insights are deleted with it. Temporary uploaded audio is removed after transcription processing.

The suggested Deal is guidance only: applying it changes the selected destination but never starts synchronization. Participant consent is a required frontend check; see [Privacy & GDPR Compliance](docs/privacy-compliance.md) for consent, deletion, temporary-audio retention, and logging safeguards. See [the Sprint 4 E2E report](docs/E2E_TEST_REPORT_S4.md) for the recorded demo evidence and remaining verification items.

## Start the Docker application

### One-time setup

1. Install and start Docker Desktop with the Compose plugin.
2. Create a local `.env` file from the template and add credentials for the integrations you plan to use:

   ```powershell
   Copy-Item .env.example .env
   ```

   Configure the variables listed in `.env.example`. Keep `.env` private; it is ignored by Git. Fireflies ingestion also needs a reachable HTTPS webhook URL configured in Fireflies (for local development, see [the Fireflies and ngrok guide](docs/fireflieswebhook-and-ngrok-config.md)).

### Start all services

From the repository root, run:

```powershell
docker compose up --build
```

Compose builds and starts the frontend, Spring Boot backend, transcription service, and keypoints service. Open **http://localhost:4200** when the frontend is ready. The backend API is at **http://localhost:8080**; the transcription and keypoints services use ports **8000** and **8701**.

Use `Ctrl+C` in the Compose terminal to stop the stack. The named data volumes are retained when containers stop or are recreated. Removing volumes (for example with `docker compose down --volumes`) deletes persisted application data.

## Use the application

1. **Receive or upload a conversation.** Fireflies meetings arrive through the configured webhook. For a manual recording, open **Audio Upload**, choose an audio file, confirm participant consent, and start transcription.
2. **Review the transcript.** The app opens Transcript Review after transcription completes. Correct the text and review the extracted action points and tasks in the side panel. Edit, add, or remove insight items as needed; the edits are stored against the transcript.
3. **Sync to HubSpot.** Choose the intended Deal in the review actions and submit the transcript. Verify the resulting Note and Tasks in the Deal activity timeline. Action points are included in the Note body; task items become native HubSpot Tasks. AutoCRM does not update the Deal stage.
4. **Find, sync, or delete previous transcripts.** The Unified Inbox lists saved Fireflies and manual transcripts. Select completed transcripts to sync them to a Deal, or use Delete to remove a transcript and its saved insights.

Live HubSpot synchronization writes to the configured account. Use an agreed demo Deal and review the content before submitting.

## Services and ports

| Service | Purpose | Local port |
| --- | --- | ---: |
| `frontend` | Angular single-page application served by Nginx | 4200 |
| `backend` | Spring Boot API, transcript persistence, Fireflies integration, and HubSpot integration | 8080 |
| `transcription` | Python audio transcription service | 8000 |
| `keypoints` | Django service for AI action point/task extraction | 8701 |

The Compose file uses named volumes for backend transcript data, keypoints data, and downloaded transcription models. See [ARCHITECTURE.md](ARCHITECTURE.md) for the service flow and persistence details.

## Configuration

Copy `.env.example` to `.env` and set credentials locally. Common settings include:

- `HUBSPOT_API_TOKEN` for Deal lookup, Notes, and Tasks.
- `FIREFLIES_API_KEY` and `FIREFLIES_WEBHOOK_SIGNING_SECRET` for Fireflies API access and webhook verification.
- `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL` for extraction.
- Service API keys shared by the backend and Python services.

Do not commit real credentials, transcript recordings, or personal data. `.env.example` contains placeholders only.

## Development and CI

GitHub Actions define separate backend/Python tests, frontend tests and build, and Docker Compose configuration/image-build workflows under `.github/workflows/`. Their presence does not indicate the latest run status; check the repository's Actions page for current results. Follow the workflow guide in [docs](docs/) and the repository's pull request process when contributing.

## Project documentation

- [Architecture and system design](ARCHITECTURE.md)
- [Docker Compose E2E report and remaining live checks](docs/E2E_TEST_REPORT_S4.md)
- [API contract](docs/api-contract.md)
- [Database decision](docs/database-decision.md)
- [Fireflies webhook and ngrok setup](docs/fireflieswebhook-and-ngrok-config.md)
- [Privacy and GDPR safeguards](docs/privacy-compliance.md)
- [Frontend setup](docs/frontend-setup.md)
