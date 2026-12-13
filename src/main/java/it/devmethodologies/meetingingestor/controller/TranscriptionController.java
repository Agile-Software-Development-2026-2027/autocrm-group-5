package it.devmethodologies.meetingingestor.controller;

import it.devmethodologies.meetingingestor.model.JobStatus;
import it.devmethodologies.meetingingestor.model.TranscriptChannel;
import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import it.devmethodologies.meetingingestor.service.impl.InsightsService;
import it.devmethodologies.meetingingestor.service.impl.TranscriptionService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;

@Slf4j
@RestController
@RequestMapping("/api/transcriptions")
@CrossOrigin(origins = "*")
public class TranscriptionController {
    private final TranscriptionService transcriptionService;
    private final InsightsService insightsService;
    private static final Set<String> AUDIO_EXTENSIONS = Set.of("mp3", "wav", "m4a", "ogg", "oga", "opus", "webm", "flac", "aac", "mp4");
    private static final String INVALID_FILE_MESSAGE = "Invalid file format or file size exceeded.";
    private final long maxSizeBytes;

    public TranscriptionController(TranscriptionService transcriptionService, InsightsService insightsService, @Value("${autocrm.upload.max-size-mb:100}") long maxSizeMb) {
        this.transcriptionService = transcriptionService;
        this.insightsService = insightsService;
        this.maxSizeBytes = maxSizeMb * 1024 * 1024;
    }


    @DeleteMapping("/{jobId}")
    public ResponseEntity<?> deleteTranscript(@PathVariable String jobId) {
        log.info("Deleting transcript with id: {}", jobId);
        if (transcriptionService.findJob(jobId).isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Job ID not found."));
        }
        insightsService.deleteTranscript(jobId);
        return ResponseEntity.ok().build();
    }

    //SCRUM-76 : Status of a Job
    @GetMapping("/{jobId}")
    public ResponseEntity<?> status(@PathVariable String jobId) {
        Optional<TranscriptionJob> job = transcriptionService.findJob(jobId);
        if (job.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Job ID not found."));
        }
        return ResponseEntity.ok(StatusResponse.from(job.get(), insightsService.find(jobId)));
    }
    // SCRUM-132: replaces the saved insights of a transcript with the list edited by the user
    @PutMapping("/{jobId}/insights")
    public ResponseEntity<?> updateInsights(@PathVariable String jobId,
                                            @Valid @RequestBody InsightsUpdateRequest request) {
        if (!insightsService.transcriptExists(jobId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Transcript not found."));
        }
        if (hasMissingTitle(request)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Every action point and task needs a title."));
        }
        insightsService.updateInsights(jobId, request.actionPoints(), request.tasks());
        return ResponseEntity.ok().build();
    }

    // An item without a title cannot be stored (title is NOT NULL in the database)
    private static boolean hasMissingTitle(InsightsUpdateRequest request) {
        return request.actionPoints().stream().anyMatch(a -> a == null || a.title() == null || a.title().isBlank())
                || request.tasks().stream().anyMatch(t -> t == null || t.title() == null || t.title().isBlank());
    }

    public record StatusResponse(String jobId, JobStatus status, String transcript,
                                 List<ActionPoint> actionPoints, List<Task> tasks) {
        static StatusResponse from(TranscriptionJob job, ExtractionResponse insights) {
            return new StatusResponse(job.id(), job.status(), job.transcript(),
                    insights.actionPoints(), insights.tasks());
        }
    }
    // SCRUM-132: body of PUT /{jobId}/insights, the list edited by the user
    public record InsightsUpdateRequest(@NotNull List<ActionPoint> actionPoints, @NotNull List<Task> tasks) {
    }

    // SCRUM-90: one item of the transcript list (keeps the domain record out of the API)
    public record TranscriptListItem(String jobId, String title, TranscriptChannel source, JobStatus status,
                                     String transcript, String errorMessage, Instant createdAt, Instant updatedAt) {
        static TranscriptListItem from(TranscriptionJob job) {
            return new TranscriptListItem(job.id(), job.title(), job.source(), job.status(),
                    job.transcript(), job.errorMessage(), job.createdAt(), job.updatedAt());
        }
    }

    // SCRUM-56: receive a recording and start its transcription
    @PostMapping("/upload")
    public ResponseEntity<?> upload(@RequestParam(value = "file", required = false) MultipartFile file) {
        if (!isFileAccepted(file)) {
            return ResponseEntity.badRequest().body(Map.of("error", INVALID_FILE_MESSAGE));
        }
        Path tempFile;
        try {
            tempFile = saveToTempFile(file);
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Could not store the uploaded file."));
        }

        String jobId = transcriptionService.submit(tempFile, null, file.getOriginalFilename());
        return ResponseEntity.accepted().body(Map.of("jobId", jobId, "status", JobStatus.PROCESSING));
    }
    // SCRUM-90: list every stored transcript, newest first
    @GetMapping
    public ResponseEntity<List<TranscriptListItem>> list() {
        return ResponseEntity.ok(transcriptionService.findAllJobs().stream().map(TranscriptListItem::from).toList());
    }
    private boolean isFileAccepted(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return false;
        }
        if (file.getSize() > maxSizeBytes) {
            return false;
        }
        return AUDIO_EXTENSIONS.contains(extensionOfRecording(file.getOriginalFilename()));
    }

    private static Path saveToTempFile(MultipartFile file) throws IOException {
        Path tempFile = Files.createTempFile("recording-", "." + extensionOfRecording(file.getOriginalFilename()));
        try {
            file.transferTo(tempFile);
            return tempFile;
        } catch (IOException e) {
            Files.deleteIfExists(tempFile);
            throw e;
        }
    }

    private static String extensionOfRecording(String filename) {
        if (filename == null) {
            return "";
        }
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) {
            return "";
        }
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    // Files above spring.servlet.multipart.max-file-size: answer with the contract's 400 instead of Spring's default 413.
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, String>> fileTooLarge() {
        return ResponseEntity.badRequest().body(Map.of("error", INVALID_FILE_MESSAGE));
    }
}
