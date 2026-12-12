package it.devmethodologies.meetingingestor.model.keypoint;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record ExtractionRequest(
        @NotBlank(message = "The transcript cannot be empty.")
        @Size(max = 200_000, message = "The transcript is too long (max 200000 characters).")
        String transcript,

        String language,
        String meetingTitle,
        String meetingDate,
        String transcriptId,
        List<AvailableDeal> availableDeals
) {
        public ExtractionRequest(String transcript, String language, String meetingTitle, String meetingDate,
                                 String transcriptId) {
                this(transcript, language, meetingTitle, meetingDate, transcriptId, null);
        }

        public ExtractionRequest(String transcript, String language, String meetingTitle, String meetingDate) {
                this(transcript, language, meetingTitle, meetingDate, null, null);
        }

        /** Same request with another meeting date (the LLM uses it to resolve dates without a year). */
        public ExtractionRequest withMeetingDate(String date) {
                return new ExtractionRequest(transcript, language, meetingTitle, date, transcriptId, availableDeals);
        }
}
