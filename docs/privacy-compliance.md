# Privacy & GDPR Compliance

## 1. Context
Meeting recordings and their transcripts contain personal data (voices, names, and anything participants discuss). This document covers the three basic safeguards requested in the last review: recording consent, data retention/deletion, and keeping secrets and raw content out of logs.

## 2. Recording consent
Before uploading an audio file (Audio Upload page), the user must check a mandatory consent checkbox confirming that all meeting participants agreed to have the conversation recorded and processed. The Upload button stays disabled until the checkbox is checked (frontend-only check, enforced in `audio-upload-page.ts`).

## 3. Data retention and deletion
- **Temporary audio file**: the uploaded file is written to a temp path only to be sent to the transcription service, and is deleted right after the job finishes (success or failure) — see `TranscriptionService.finish()` (`finally` block, `deleteQuitely`). No raw audio is kept on disk after processing.
- **Right to erasure**: `DELETE /api/transcriptions/{id}` removes a transcript and its linked insights (action points, tasks) from the H2 database, so a user can permanently delete a sensitive recording and its extracted data. Available from the frontend via the "Delete" button on the transcript list (`transcript-list-page`).

## 4. Logs
Server logs must never contain full transcript text or API keys/secrets.
- Removed debug log lines in `ExtractionController` that printed the entire request/response (including the raw transcript).
- `MeetingService` now logs only the meeting id when a Fireflies transcript is received, not the transcript content.
- API key failures (e.g. `KeyPointsService`) are logged as a generic message ("check keypoints.service.apiKey"), never the key value itself.
- Normal logs only reference ids, filenames, char counts, and statuses (see `RemoteTranscriptionEngineService`, `TranscriptionService`).
