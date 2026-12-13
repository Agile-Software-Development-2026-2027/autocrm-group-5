package it.devmethodologies.meetingingestor.controller;

import it.devmethodologies.meetingingestor.model.keypoint.ExtractionRequest;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.service.impl.InsightsService;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.ExtractionRateLimitedException;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.ExtractionRejectedException;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.KeyPointsUnavailableException;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.Optional;

/**
 * Public extraction endpoint (docs/api-contract.md, section 5): the frontend calls it, the backend validates,
 * forwards to keypoints-services with the internal API key and maps its answers.
 * Every error body is {"error": "...", "code": "..."}.
 */
@RestController
@RequestMapping("/api/extractions")
@CrossOrigin(origins = "*")
public class ExtractionController {

    private static final Logger log = LoggerFactory.getLogger(ExtractionController.class);

    // The team works in Italy: the meeting day is the Italian calendar day.
    private static final ZoneId MEETING_ZONE = ZoneId.of("Europe/Rome");

    private final KeyPointsService keyPointsService;
    private final InsightsService insightsService;
    private final Clock clock;

    @Autowired
    public ExtractionController(KeyPointsService keyPointsService, InsightsService insightsService) {
        this(keyPointsService, insightsService, Clock.system(MEETING_ZONE));
    }

    ExtractionController(KeyPointsService keyPointsService, InsightsService insightsService, Clock clock) {
        this.keyPointsService = keyPointsService;
        this.insightsService = insightsService;
        this.clock = clock;
    }

    @PostMapping
    public ExtractionResponse extract(@Valid @RequestBody ExtractionRequest request) {

        log.info("Extracting insights for transcript {} (meeting date: {})", request.transcriptId(), request.meetingDate());

        String transcriptId = request.transcriptId();
        boolean saveRequested = transcriptId != null && !transcriptId.isBlank();

        // Check before calling the LLM, so an unknown id costs no Gemini quota
        // insights -> action points + tasks
        if (saveRequested && !insightsService.transcriptExists(transcriptId)) {
            throw new TranscriptNotFoundException();
        }

        ExtractionResponse response = keyPointsService.extract(withMeetingDate(request, saveRequested));
        if (saveRequested) {
            saveInsights(transcriptId, response);
        }
        return response;
    }

    /*
     The LLM resolves dates such as "by Friday" or "on 28 November" from the meeting date.
     Without it, it guesses the year (e.g. 2020) and the task gets a due date in the past.
     When the caller sends no meeting date: the day the transcript was created, otherwise today.
     */
    private ExtractionRequest withMeetingDate(ExtractionRequest request, boolean hasTranscript) {
        if (request.meetingDate() != null && !request.meetingDate().isBlank()) {
            return request;
        }
        Optional<Instant> createdAt = hasTranscript
                ? insightsService.transcriptCreatedAt(request.transcriptId())
                : Optional.empty();
        LocalDate meetingDay = createdAt
                .map(instant -> LocalDate.ofInstant(instant, MEETING_ZONE))
                .orElseGet(() -> LocalDate.now(clock));
        return request.withMeetingDate(meetingDay.toString());
    }

    // A storage failure is reported to the client (500), so it never believes lost insights were saved.
    private void saveInsights(String transcriptId, ExtractionResponse response) {
        try {
            insightsService.save(transcriptId, response);
        } catch (RuntimeException e) {
            log.error("Could not save insights for transcript {}", transcriptId, e);
            throw new InsightsNotSavedException();
        }
    }




//    ######## JUST TO HANDLE EXCEPTIONS AND RETURN JSON ERRORS ########

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> invalid(MethodArgumentNotValidException e) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getDefaultMessage()).findFirst().orElse("The request is not valid.");
        return error(HttpStatus.BAD_REQUEST, message, "invalid_request");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> unreadable() {
        return error(HttpStatus.BAD_REQUEST, "The request body is not valid JSON.", "invalid_request");
    }

    @ExceptionHandler(TranscriptNotFoundException.class)
    public ResponseEntity<Map<String, String>> transcriptNotFound() {
        return error(HttpStatus.NOT_FOUND, "Transcript not found.", "transcript_not_found");
    }

    @ExceptionHandler(InsightsNotSavedException.class)
    public ResponseEntity<Map<String, String>> insightsNotSaved() {
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "The insights could not be saved.", "insights_not_saved");
    }

    @ExceptionHandler(ExtractionRejectedException.class)
    public ResponseEntity<Map<String, String>> rejected(ExtractionRejectedException e) {
        return error(HttpStatus.BAD_REQUEST, e.getMessage(), "invalid_request");
    }

    @ExceptionHandler(ExtractionRateLimitedException.class)
    public ResponseEntity<Map<String, String>> rateLimited(ExtractionRateLimitedException e) {
        ResponseEntity.BodyBuilder response = ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS);
        if (e.getRetryAfter() != null) {
            response.header(HttpHeaders.RETRY_AFTER, e.getRetryAfter());
        }
        return response.body(Map.of("error", "Too many extractions, try again later.", "code", "rate_limited"));
    }

    @ExceptionHandler(KeyPointsUnavailableException.class)
    public ResponseEntity<Map<String, String>> unavailable(KeyPointsUnavailableException e) {
        // Details only in the logs; the caller gets a generic message.
        log.error("keypoints-services unavailable", e);
        return error(HttpStatus.BAD_GATEWAY, "The extraction service is not available.", "extraction_unavailable");
    }


    static class TranscriptNotFoundException extends RuntimeException {
    }

    static class InsightsNotSavedException extends RuntimeException {
    }

    private static ResponseEntity<Map<String, String>> error(HttpStatus status, String message, String code) {
        return ResponseEntity.status(status).body(Map.of("error", message, "code", code));
    }
}
