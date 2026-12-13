package it.devmethodologies.meetingingestor.controller;

import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import it.devmethodologies.meetingingestor.service.impl.InsightsService;
import it.devmethodologies.meetingingestor.service.impl.TranscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class TranscriptionControllerTest {
    @Mock
    private TranscriptionService transcriptionService;
    @Mock
    private InsightsService insightsService;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        // default: no saved insights (each test can override it)
        lenient().when(insightsService.find(any()))
                .thenReturn(new ExtractionResponse(List.of(), List.of(), null, null));
        mockMvc = MockMvcBuilders.standaloneSetup(new TranscriptionController(transcriptionService, insightsService, 1))
                .setMessageConverters(new JacksonJsonHttpMessageConverter())
                .build();
    }

    // SCRUM-56: a valid audio file is saved to a temp file, passed to the service, and answered with 202 and the job id
    @Test
    void validAudioFileReturnsJobId() throws Exception {
        when(transcriptionService.submit(any(Path.class), isNull(), eq("recording-123.mp3"))).thenReturn("job-123");
        MockMultipartFile file = new MockMultipartFile("file", "recording-123.mp3", "audio/mpeg", new byte[]{1, 2, 3});
        mockMvc.perform(multipart("/api/transcriptions/upload").file(file))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.jobId").value("job-123"))
                .andExpect(jsonPath("$.status").value("processing"));
        ArgumentCaptor<Path> savedFile = ArgumentCaptor.forClass(Path.class);
        verify(transcriptionService).submit(savedFile.capture(), isNull(), eq("recording-123.mp3"));
        assertTrue(Files.exists(savedFile.getValue()));
        Files.deleteIfExists(savedFile.getValue());
    }

    // GDPR right-to-erasure: deleting an existing transcript returns 200 and removes insights + the transcript
    @Test
    void deleteTranscriptReturns200AndDeletesEverything() throws Exception {
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(TranscriptionJob.processing("job-123")));

        mockMvc.perform(delete("/api/transcriptions/job-123"))
                .andExpect(status().isOk());

        verify(insightsService).deleteTranscript("job-123");
    }

    // GDPR right-to-erasure: deleting an unknown job id returns 404 and nothing is deleted
    @Test
    void deleteTranscriptReturns404ForUnknownJob() throws Exception {
        when(transcriptionService.findJob("unknown-id")).thenReturn(Optional.empty());

        mockMvc.perform(delete("/api/transcriptions/unknown-id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Job ID not found."));

        verify(insightsService, never()).deleteTranscript(any());
    }

    // SCRUM-56: a non-audio file is rejected with 400 and no job is started
    @Test
    void nonAudioFileReturns400() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "notes.txt", "text/plain", "hello".getBytes());
        mockMvc.perform(multipart("/api/transcriptions/upload").file(file))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid file format or file size exceeded."));
        verify(transcriptionService, never()).submit(any(), any(), any());
    }

    // SCRUM-56: a file over the size limit is rejected with 400, and no job is started
    @Test
    void fileOverSizeLimitReturns400() throws Exception {
        byte[] tooBig = new byte[1024 * 1024 + 1];
        MockMultipartFile file = new MockMultipartFile("file", "large-recording.mp3", "audio/mpeg", tooBig);
        mockMvc.perform(multipart("/api/transcriptions/upload").file(file))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid file format or file size exceeded."));
        verify(transcriptionService, never()).submit(any(), any(), any());
    }

    // SCRUM-56: a request without a file is rejected with 400, and no job is started
    @Test
    void missingFileReturns400() throws Exception {
        mockMvc.perform(multipart("/api/transcriptions/upload"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid file format or file size exceeded."));
        verify(transcriptionService, never()).submit(any(), any(), any());
    }

    // SCRUM-76: a job still processing returns 200 with status "processing" and a null transcript
    @Test
    void processingJobReturnsProcessingStatus() throws Exception {
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(TranscriptionJob.processing("job-123")));
        mockMvc.perform(get("/api/transcriptions/job-123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value("job-123"))
                .andExpect(jsonPath("$.status").value("processing"))
                .andExpect(jsonPath("$.transcript").isEmpty());
        verify(transcriptionService).findJob("job-123");

    }

    // SCRUM-76: a finished job returns 200 with status "done" and the transcript text
    @Test
    void doneJobReturnsTranscript() throws Exception {
        TranscriptionJob jobDone = TranscriptionJob.processing("job-123").done("Hello guys this is from Monday meeting!!");
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(jobDone));
        mockMvc.perform(get("/api/transcriptions/job-123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value("job-123"))
                .andExpect(jsonPath("$.status").value("done"))
                .andExpect(jsonPath("$.transcript").value("Hello guys this is from Monday meeting!!"));
        verify(transcriptionService).findJob("job-123");

    }

    // SCRUM-76: a failed job returns 200 with status "failed" and a null transcript
    @Test
    void failedJobReturnsFailedStatus() throws Exception {
        TranscriptionJob failedJob = TranscriptionJob.processing("job-123").failed("Transcription timed out");
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(failedJob));

        mockMvc.perform(get("/api/transcriptions/job-123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value("job-123"))
                .andExpect(jsonPath("$.status").value("failed"))
                .andExpect(jsonPath("$.transcript").isEmpty());

        verify(transcriptionService).findJob("job-123");
    }

    // The transcript is returned together with its saved action points and tasks
    //added on SCRUM -123
    @Test
    void statusReturnsSavedInsights() throws Exception {
        TranscriptionJob jobDone = TranscriptionJob.processing("job-123").done("We confirm the discount.");
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(jobDone));
        when(insightsService.find("job-123")).thenReturn(new ExtractionResponse(
                List.of(new ActionPoint("10% discount confirmed", null)),
                List.of(new Task("Send contract", null, "Giulia", "2026-12-11", "HIGH")),
                "en", "gemini-3.5-flash-lite"));

        mockMvc.perform(get("/api/transcriptions/job-123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transcript").value("We confirm the discount."))
                .andExpect(jsonPath("$.actionPoints[0].title").value("10% discount confirmed"))
                .andExpect(jsonPath("$.tasks[0].assignee").value("Giulia"));
    }

    // A transcript with no saved insights returns empty arrays, not an error
    @Test
    void statusReturnsEmptyInsightsWhenNoneSaved() throws Exception {
        TranscriptionJob jobDone = TranscriptionJob.processing("job-123").done("We confirm the discount.");
        when(transcriptionService.findJob("job-123")).thenReturn(Optional.of(jobDone));

        mockMvc.perform(get("/api/transcriptions/job-123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actionPoints").isEmpty())
                .andExpect(jsonPath("$.tasks").isEmpty());
    }
    // SCRUM-76: an unknown job id returns 404 with the contract message
    @Test
    void unknownJobIdReturns404() throws Exception {
        when(transcriptionService.findJob("unknown-id")).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/transcriptions/unknown-id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Job ID not found."));

        verify(transcriptionService).findJob("unknown-id");
    }

    // SCRUM-90: the list endpoint returns 200 with the stored transcripts as a JSON array, in the service's order
    @Test
    void listReturnsStoredTranscriptsAsArray() throws Exception {
        TranscriptionJob newest = TranscriptionJob.processing("job-2", "meeting2.wav").done("Second meeting");
        TranscriptionJob oldest = TranscriptionJob.processing("job-1", "meeting.wav");
        when(transcriptionService.findAllJobs()).thenReturn(List.of(newest, oldest));

        mockMvc.perform(get("/api/transcriptions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].jobId").value("job-2"))
                .andExpect(jsonPath("$[0].title").value("meeting2.wav"))
                .andExpect(jsonPath("$[0].source").value("MANUAL"))
                .andExpect(jsonPath("$[0].status").value("done"))
                .andExpect(jsonPath("$[0].transcript").value("Second meeting"))
                .andExpect(jsonPath("$[1].jobId").value("job-1"));
    }
    // SCRUM-90: with no transcripts stored, the list endpoint returns 200 with an empty array
    @Test
    void listReturnsEmptyArrayWhenNoTranscripts() throws Exception {
        //the List.of() is empty list
        when(transcriptionService.findAllJobs()).thenReturn(List.of());

        mockMvc.perform(get("/api/transcriptions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$").isEmpty());
    }

    // SCRUM-132: the edited list is passed to the service and the answer is 200
    @Test
    void updateInsightsSavesEditedListAndReturns200() throws Exception {
        when(insightsService.transcriptExists("job-123")).thenReturn(true);

        mockMvc.perform(put("/api/transcriptions/job-123/insights")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"actionPoints": [{"title": "Edited point"}],
                                 "tasks": [{"title": "Call the client", "assignee": "Giulia"}]}
                                """))
                .andExpect(status().isOk());

        verify(insightsService).updateInsights("job-123",
                List.of(new ActionPoint("Edited point", null)),
                List.of(new Task("Call the client", null, "Giulia", null, null)));
    }

    // SCRUM-132: an unknown transcript gives 404 and nothing is saved
    @Test
    void updateInsightsReturns404ForUnknownTranscript() throws Exception {
        when(insightsService.transcriptExists("missing")).thenReturn(false);

        mockMvc.perform(put("/api/transcriptions/missing/insights")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"actionPoints\": [], \"tasks\": []}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Transcript not found."));

        verify(insightsService, never()).updateInsights(any(), any(), any());
    }

    // SCRUM-132: an item without a title is rejected with 400 and nothing is saved
    @Test
    void updateInsightsRejectsItemWithoutTitle() throws Exception {
        when(insightsService.transcriptExists("job-123")).thenReturn(true);

        mockMvc.perform(put("/api/transcriptions/job-123/insights")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"actionPoints\": [{\"title\": \"  \"}], \"tasks\": []}"))
                .andExpect(status().isBadRequest());

        verify(insightsService, never()).updateInsights(any(), any(), any());
    }
}