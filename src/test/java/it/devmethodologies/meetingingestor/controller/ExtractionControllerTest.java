package it.devmethodologies.meetingingestor.controller;

import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionRequest;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import it.devmethodologies.meetingingestor.service.impl.InsightsService;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.ExtractionRateLimitedException;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.ExtractionRejectedException;
import it.devmethodologies.meetingingestor.service.impl.KeyPointsService.KeyPointsUnavailableException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** POST /api/extractions: the public endpoint of docs/api-contract.md (section 5). */
@ExtendWith(MockitoExtension.class)
class ExtractionControllerTest {

    private static final String URL = "/api/extractions";
    // 12 December 2026 in Italy
    private static final Clock TODAY = Clock.fixed(Instant.parse("2026-12-12T10:00:00Z"), ZoneId.of("Europe/Rome"));

    @Mock
    private KeyPointsService keyPointsService;
    @Mock
    private InsightsService insightsService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(new ExtractionController(keyPointsService, insightsService, TODAY))
                .setMessageConverters(new JacksonJsonHttpMessageConverter())
                .build();
    }

    private org.springframework.test.web.servlet.ResultActions send(String json) throws Exception {
        return mockMvc.perform(post(URL).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void returns200WithActionPointsAndTasks() throws Exception {
        when(keyPointsService.extract(any())).thenReturn(new ExtractionResponse(
                List.of(new ActionPoint("Sconto 10% confermato", null)),
                List.of(new Task("Preparare contratto", null, "Laura", "2026-11-28", "HIGH")),
                "it", "gemini-3.5-flash-lite"));

        send("{\"transcript\":\"Marco: confermiamo lo sconto del 10%.\",\"language\":\"it\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actionPoints[0].title").value("Sconto 10% confermato"))
                .andExpect(jsonPath("$.tasks[0].assignee").value("Laura"))
                .andExpect(jsonPath("$.language").value("it"))
                .andExpect(jsonPath("$.model").value("gemini-3.5-flash-lite"));
    }

    // Insights are saved for the transcript when the request carries a transcriptId
    @Test
    void savesInsightsWhenTranscriptIdIsSent() throws Exception {
        when(insightsService.transcriptExists("t-1")).thenReturn(true);
        ExtractionResponse response = new ExtractionResponse(
                List.of(new ActionPoint("10% discount confirmed", null)), List.of(), "en", "gemini-3.5-flash-lite");
        when(keyPointsService.extract(any())).thenReturn(response);

        send("{\"transcript\":\"Marco: we confirm the discount.\",\"transcriptId\":\"t-1\"}")
                .andExpect(status().isOk());

        verify(insightsService).save("t-1", response);
    }

    // Without a transcriptId the extraction works as before and nothing is saved
    @Test
    void doesNotSaveInsightsWithoutTranscriptId() throws Exception {
        when(keyPointsService.extract(any())).thenReturn(
                new ExtractionResponse(List.of(), List.of(), "en", "gemini-3.5-flash-lite"));

        send("{\"transcript\":\"Marco: we confirm the discount.\"}")
                .andExpect(status().isOk());

        verify(insightsService, never()).save(any(), any());
    }
    // An unknown transcriptId returns 404 and the LLM is not called
    @Test
    void unknownTranscriptIdReturns404WithoutCallingTheService() throws Exception {
        when(insightsService.transcriptExists("missing")).thenReturn(false);

        send("{\"transcript\":\"Marco: we confirm the discount.\",\"transcriptId\":\"missing\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("transcript_not_found"))
                .andExpect(jsonPath("$.error").value("Transcript not found."));

        verify(keyPointsService, never()).extract(any());
        verify(insightsService, never()).save(any(), any());
    }

    // If the insights cannot be saved, the client gets 500 instead of a misleading success
    @Test
    void saveFailureReturns500() throws Exception {
        when(insightsService.transcriptExists("t-1")).thenReturn(true);
        ExtractionResponse response = new ExtractionResponse(
                List.of(new ActionPoint("10% discount confirmed", null)), List.of(), "en", "gemini-3.5-flash-lite");
        when(keyPointsService.extract(any())).thenReturn(response);
        doThrow(new IllegalStateException("Database unavailable")).when(insightsService).save("t-1", response);

        send("{\"transcript\":\"Marco: we confirm the discount.\",\"transcriptId\":\"t-1\"}")
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("insights_not_saved"))
                .andExpect(jsonPath("$.error").value("The insights could not be saved."));
    }

    @Test
    void blankTranscriptReturns400WithoutCallingTheService() throws Exception {
        send("{\"transcript\":\"   \"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("invalid_request"))
                .andExpect(jsonPath("$.error").value("The transcript cannot be empty."));

        verify(keyPointsService, never()).extract(any());
    }

    @Test
    void missingTranscriptReturns400() throws Exception {
        send("{}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("invalid_request"));
        verify(keyPointsService, never()).extract(any());
    }

    @Test
    void tooLongTranscriptReturns400() throws Exception {
        send("{\"transcript\":\"" + "a".repeat(200_001) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("invalid_request"));
        verify(keyPointsService, never()).extract(any());
    }

    @Test
    void malformedJsonReturns400() throws Exception {
        send("{not json").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("invalid_request"));
    }

    @Test
    void rejectionFromKeypointsServicePassesTheMessageThrough() throws Exception {
        when(keyPointsService.extract(any())).thenThrow(new ExtractionRejectedException("language: Language must be \"it\" or \"en\"."));

        send("{\"transcript\":\"x\",\"language\":\"fr\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("invalid_request"))
                .andExpect(jsonPath("$.error").value("language: Language must be \"it\" or \"en\"."));
    }

    @Test
    void rateLimitReturns429AndForwardsRetryAfter() throws Exception {
        when(keyPointsService.extract(any())).thenThrow(new ExtractionRateLimitedException("30"));

        send("{\"transcript\":\"x\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "30"))
                .andExpect(jsonPath("$.code").value("rate_limited"));
    }

    @Test
    void rateLimitWithoutRetryAfterHasNoHeader() throws Exception {
        when(keyPointsService.extract(any())).thenThrow(new ExtractionRateLimitedException(null));

        send("{\"transcript\":\"x\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().doesNotExist("Retry-After"));
    }

    @Test
    void unavailableServiceReturns502WithAGenericMessage() throws Exception {
        when(keyPointsService.extract(any()))
                .thenThrow(new KeyPointsUnavailableException("connection refused to 127.0.0.1:8701", new RuntimeException()));

        send("{\"transcript\":\"x\"}")
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("extraction_unavailable"))
                .andExpect(jsonPath("$.error").value("The extraction service is not available."));
    }

    // Without a meeting date, the transcript creation day (Italian calendar) is sent to the LLM
    @Test
    void transcriptCreationDayIsTheMeetingDateWhenNoneIsSent() throws Exception {
        when(insightsService.transcriptExists("t-1")).thenReturn(true);
        // 23:30 UTC on 10 March is already 11 March in Italy
        when(insightsService.transcriptCreatedAt("t-1")).thenReturn(Optional.of(Instant.parse("2026-03-10T23:30:00Z")));
        when(keyPointsService.extract(any())).thenReturn(
                new ExtractionResponse(List.of(), List.of(), "en", "gemini-3.5-flash-lite"));

        send("{\"transcript\":\"Marco: send the contract by Friday.\",\"transcriptId\":\"t-1\"}")
                .andExpect(status().isOk());

        assertMeetingDateSent("2026-03-11");
    }

    // Without a meeting date and a stored transcript, today is sent to the LLM
    @Test
    void todayIsTheMeetingDateWithoutTranscriptId() throws Exception {
        when(keyPointsService.extract(any())).thenReturn(
                new ExtractionResponse(List.of(), List.of(), "en", "gemini-3.5-flash-lite"));

        send("{\"transcript\":\"Marco: send the contract by Friday.\"}")
                .andExpect(status().isOk());

        assertMeetingDateSent("2026-12-12");
    }

    // A meeting date sent by the caller is kept
    @Test
    void meetingDateSentByTheCallerIsKept() throws Exception {
        when(keyPointsService.extract(any())).thenReturn(
                new ExtractionResponse(List.of(), List.of(), "en", "gemini-3.5-flash-lite"));

        send("{\"transcript\":\"Marco: send the contract by Friday.\",\"meetingDate\":\"2026-05-04\"}")
                .andExpect(status().isOk());

        assertMeetingDateSent("2026-05-04");
        verify(insightsService, never()).transcriptCreatedAt(any());
    }

    private void assertMeetingDateSent(String expected) {
        ArgumentCaptor<ExtractionRequest> sent = ArgumentCaptor.forClass(ExtractionRequest.class);
        verify(keyPointsService).extract(sent.capture());
        org.junit.jupiter.api.Assertions.assertEquals(expected, sent.getValue().meetingDate());
    }
}
