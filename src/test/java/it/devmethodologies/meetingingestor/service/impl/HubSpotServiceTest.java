package it.devmethodologies.meetingingestor.service.impl;

import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("unchecked")
class HubSpotServiceTest {

    private static final String SEARCH_URL = "https://api.hubapi.com/crm/v3/objects/deals/search";
    private static final String NOTES_URL = "https://api.hubapi.com/crm/v3/objects/notes";
    private static final String TASKS_URL = "https://api.hubapi.com/crm/v3/objects/tasks";
    // Fixed "today" (20 November 2026) so the due dates used below are not in the past
    private static final java.time.Clock TODAY =
            java.time.Clock.fixed(java.time.Instant.parse("2026-11-20T10:00:00Z"), java.time.ZoneOffset.UTC);

    @Mock
    private RestTemplate restTemplate;

    @Mock
    private InsightsService insightsService;

    private HubSpotService service;

    @BeforeEach
    void setUp() {
        service = new HubSpotService(restTemplate, "test-token", new HubSpotTaskMapper(TODAY), insightsService);
    }

    // SCRUM-112: saved action points go into the Note (214), saved tasks become Tasks (216), same deal
    @Test
    void savedInsightsCreateNoteWithActionPointsAndTasksOnTheSameDeal() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        stubTaskCreation();
        when(insightsService.find("job-1")).thenReturn(new ExtractionResponse(
                List.of(new ActionPoint("Confirm discount", "Annual renewal")),
                List.of(new Task("Send contract", "Final copy", "Giulia", "2026-11-28", "high")),
                "en", "model"));
        HubSpotService.TranscriptSyncItem item =
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", null, null, null, "job-1");

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(item));

        assertEquals(List.of("note-1"), result.noteIds());
        assertEquals(1, result.tasksCreated());
        assertTrue(result.taskErrors().isEmpty());

        Map<String, Object> note = asMap(captureSingle(NOTES_URL).getBody());
        assertEquals("Reviewed transcript\n\nAction Points:\n- Confirm discount: Annual renewal",
                asMap(note.get("properties")).get("hs_note_body"));
        assertAssociation(note, "deal-42", 214);

        Map<String, Object> task = asMap(captureSingle(TASKS_URL).getBody());
        assertEquals("Send contract", asMap(task.get("properties")).get("hs_task_subject"));
        assertAssociation(task, "deal-42", 216);
    }

    // Action points only: they are written in the Note and no HubSpot Task is created
    @Test
    void actionPointsWithoutTasksCreateOnlyTheNote() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        when(insightsService.find("job-1")).thenReturn(new ExtractionResponse(
                List.of(new ActionPoint("Confirm discount", null)), List.of(), "en", "model"));

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", null, null, null, "job-1")));

        assertEquals(0, result.tasksCreated());
        assertEquals(List.of("Reviewed transcript\n\nAction Points:\n- Confirm discount"), noteBodies());
        verify(restTemplate, never()).exchange(
                eq(TASKS_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    // SCRUM-112: no saved insights -> only the Note, no task call, no error
    @Test
    void emptySavedInsightsCreateOnlyTheNote() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        when(insightsService.find("job-1")).thenReturn(new ExtractionResponse(List.of(), List.of(), null, null));

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", null, null, null, "job-1")));

        assertEquals(List.of("note-1"), result.noteIds());
        assertEquals(0, result.tasksCreated());
        verify(restTemplate, never()).exchange(
                eq(TASKS_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    // SCRUM-112: a failing insights lookup must not block the Note
    @Test
    void insightsLookupFailureStillCreatesTheNote() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        when(insightsService.find("job-1")).thenThrow(new IllegalStateException("database down"));

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", null, null, null, "job-1")));

        assertEquals(List.of("note-1"), result.noteIds());
        assertEquals(0, result.tasksCreated());
    }

    // SCRUM-112: insights sent by the frontend win over the saved ones
    @Test
    void insightsInTheRequestAreUsedInsteadOfTheSavedOnes() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        stubTaskCreation();

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", List.of(),
                        List.of(Map.of("title", "Edited task")), null, "job-1")));

        assertEquals(1, result.tasksCreated());
        verify(insightsService, never()).find(any());
    }

    // SCRUM-112: a HubSpot 4xx on one task is reported, the other tasks and the Note are still created
    @Test
    void taskClientErrorIsReportedAndOtherTasksAreStillCreated() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        AtomicInteger calls = new AtomicInteger();
        doAnswer(invocation -> {
            if (calls.incrementAndGet() == 1) throw new HttpClientErrorException(HttpStatus.FORBIDDEN);
            return ResponseEntity.ok(Map.of("id", "task-2"));
        }).when(restTemplate)
                .exchange(eq(TASKS_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(
                new HubSpotService.TranscriptSyncItem("Reviewed transcript", null,
                        List.of(Map.of("title", "First"), Map.of("title", "Second")))));

        assertEquals(List.of("note-1"), result.noteIds());
        assertEquals(1, result.tasksCreated());
        assertEquals(1, result.taskErrors().size());
        assertTrue(result.taskErrors().get(0).contains("403"));
        assertTrue(result.taskErrors().get(0).contains("scope"));
    }

    @Test
    void unauthorizedNoteErrorExplainsTheToken() {
        doThrow(new HttpClientErrorException(HttpStatus.UNAUTHORIZED))
                .when(restTemplate)
                .exchange(eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));

        IllegalStateException error = assertThrows(
                IllegalStateException.class,
                () -> service.createAndAssociateNote("deal-42", "Approved transcript"));

        assertTrue(error.getMessage().contains("401"));
        assertTrue(error.getMessage().contains("HUBSPOT_API_TOKEN"));
    }

    private static void assertAssociation(Map<String, Object> body, String dealId, int typeId) {
        Map<String, Object> association = asMap(asList(body.get("associations")).get(0));
        assertEquals(dealId, asMap(association.get("to")).get("id"));
        Map<String, Object> type = asMap(asList(association.get("types")).get(0));
        assertEquals(typeId, ((Number) type.get("associationTypeId")).intValue());
    }

    @Test
    void oneDealReturnsItsId() {
        stubSearch(List.of(Map.of("id", "deal-42")));

        String dealId = service.findDealIdByCode("ACME-1");

        assertEquals("deal-42", dealId);

        HttpEntity<?> request = captureSingle(SEARCH_URL);
        assertEquals("Bearer test-token", request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION));
        List<String> searchedProperties = propertyNames(request.getBody());
        assertEquals(List.of("dealname"), searchedProperties);  // non-numeric → dealname only
        assertTrue(request.getBody().toString().contains("ACME-1"));
        verify(restTemplate, never()).exchange(
                eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    @Test
    void noDealReturnsClearErrorAndDoesNotCreateNote() {
        stubSearch(List.of());

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service.publishApprovedTranscript("MISSING", "Approved transcript"));

        assertTrue(error.getMessage().contains("No deal found"));
        assertTrue(error.getMessage().contains("MISSING"));
        verify(restTemplate, never()).exchange(
                eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    @Test
    void severalDealsReturnClearErrorAndDoNotCreateNote() {
        stubSearch(List.of(Map.of("id", "deal-1"), Map.of("id", "deal-2")));

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service.publishApprovedTranscript("AMBIGUOUS", "Approved transcript"));

        assertTrue(error.getMessage().contains("Multiple deals found"));
        assertTrue(error.getMessage().contains("AMBIGUOUS"));
        verify(restTemplate, never()).exchange(
                eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    // SCRUM-99: numeric code must use hs_object_id filter only
    @Test
    void numericDealCodeSearchesByObjectId() {
        stubSearch(List.of(Map.of("id", "538051747060")));

        String dealId = service.findDealIdByCode("538051747060");

        assertEquals("538051747060", dealId);
        List<String> props = propertyNames(captureSingle(SEARCH_URL).getBody());
        assertEquals(List.of("hs_object_id"), props);
    }

    // SCRUM-99: non-numeric code must use dealname filter only
    @Test
    void nonNumericDealCodeSearchesByDealName() {
        stubSearch(List.of(Map.of("id", "deal-99")));

        service.findDealIdByCode("Buying-New-PC-Deal");

        List<String> props = propertyNames(captureSingle(SEARCH_URL).getBody());
        assertEquals(List.of("dealname"), props);
    }

    // SCRUM-99: mixed alphanumeric (contains letters) → dealname, not ID
    @Test
    void mixedAlphanumericCodeSearchesByDealName() {
        stubSearch(List.of(Map.of("id", "deal-7")));

        service.findDealIdByCode("DEAL-123");

        List<String> props = propertyNames(captureSingle(SEARCH_URL).getBody());
        assertEquals(List.of("dealname"), props);
    }

    @Test
    void notePayloadContainsTranscriptTimestampAndDealAssociation() {
        stubNoteCreation();

        String noteId = service.createAndAssociateNote("deal-42", "Approved transcript");

        assertEquals("note-1", noteId);
        Map<String, Object> body = asMap(captureSingle(NOTES_URL).getBody());
        Map<String, Object> properties = asMap(body.get("properties"));
        assertEquals("Approved transcript", properties.get("hs_note_body"));
        assertFalse(properties.get("hs_timestamp").toString().isBlank());
        assertEquals(List.of("hs_note_body", "hs_timestamp"), List.copyOf(properties.keySet()).stream().sorted().toList());

        Map<String, Object> association = asMap(asList(body.get("associations")).get(0));
        assertEquals("deal-42", asMap(association.get("to")).get("id"));
        Map<String, Object> type = asMap(asList(association.get("types")).get(0));
        assertEquals("HUBSPOT_DEFINED", type.get("associationCategory"));
        assertEquals(214, ((Number) type.get("associationTypeId")).intValue());
    }

    @Test
    void textAtMaxLengthCreatesOneNoteAndLongerTextIsSplit() {
        stubNoteCreation();
        String exact = "a".repeat(HubSpotService.MAX_NOTE_BODY_LENGTH);

        service.createAndAssociateNote("deal-42", exact);

        List<String> exactBodies = noteBodies();
        assertEquals(List.of(exact), exactBodies);

        String longer = exact + "trailing";
        service.createAndAssociateNote("deal-42", longer);

        List<String> allBodies = noteBodies();
        List<String> longerBodies = allBodies.subList(1, allBodies.size());
        assertTrue(longerBodies.size() > 1);
        assertEquals(longer, String.join("", longerBodies));
        assertTrue(longerBodies.stream().allMatch(chunk -> chunk.length() <= HubSpotService.MAX_NOTE_BODY_LENGTH));
    }

    @Test
    void hubSpotClientErrorBecomesClearError() {
        doThrow(new HttpClientErrorException(HttpStatus.BAD_REQUEST))
                .when(restTemplate)
                .exchange(eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));

        IllegalStateException error = assertThrows(
                IllegalStateException.class,
                () -> service.createAndAssociateNote("deal-42", "Approved transcript"));

        assertTrue(error.getMessage().contains("HubSpot"));
        assertTrue(error.getMessage().contains("400"));
    }

    @Test
    void hubSpotServerErrorBecomesClearError() {
        doThrow(new HttpServerErrorException(HttpStatus.BAD_GATEWAY))
                .when(restTemplate)
                .exchange(eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));

        IllegalStateException error = assertThrows(
                IllegalStateException.class,
                () -> service.createAndAssociateNote("deal-42", "Approved transcript"));

        assertTrue(error.getMessage().contains("HubSpot"));
        assertTrue(error.getMessage().contains("502"));
    }

    // SCRUM-101: getDeals fetches active deals and caches the result within TTL
    @Test
    void getDealsReturnsDealsListAndCachesResult() {
        String dealsUrl = "https://api.hubapi.com/crm/v3/objects/deals?properties=dealname,dealstage&limit=100";
        Map<String, Object> deal1 = Map.of(
                "id", "deal-101",
                "properties", Map.of("dealname", "ACME Expansion", "dealstage", "presentationscheduled")
        );
        Map<String, Object> deal2 = Map.of(
                "id", "deal-102",
                "properties", Map.of("dealname", "Initech Support", "dealstage", "qualifiedtobuy")
        );
        doReturn(ResponseEntity.ok(Map.of("results", List.of(deal1, deal2))))
                .when(restTemplate)
                .exchange(eq(dealsUrl), eq(HttpMethod.GET), any(HttpEntity.class), any(ParameterizedTypeReference.class));

        List<HubSpotService.HubSpotDeal> firstCall = service.getDeals();
        assertEquals(2, firstCall.size());
        assertEquals("deal-101", firstCall.get(0).dealId());
        assertEquals("ACME Expansion", firstCall.get(0).dealName());
        assertEquals("presentationscheduled", firstCall.get(0).dealStage());
        assertEquals("deal-102", firstCall.get(1).dealId());
        assertEquals("Initech Support", firstCall.get(1).dealName());
        assertEquals("qualifiedtobuy", firstCall.get(1).dealStage());

        // Second call within TTL should return cached result without contacting HubSpot again
        List<HubSpotService.HubSpotDeal> secondCall = service.getDeals();
        assertEquals(firstCall, secondCall);

        verify(restTemplate, org.mockito.Mockito.times(1))
                .exchange(eq(dealsUrl), eq(HttpMethod.GET), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    // SCRUM-101: publishApprovedTranscripts creates associated Note (type 214) for each transcript
    @Test
    void multipleTranscriptsCreateAssociatedNoteForEach() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();

        HubSpotService.TranscriptSyncItem item1 = new HubSpotService.TranscriptSyncItem("First call notes", null, null);
        HubSpotService.TranscriptSyncItem item2 = new HubSpotService.TranscriptSyncItem("Second call notes", null, null);

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(item1, item2));

        assertEquals("deal-42", result.dealId());
        assertEquals(2, result.noteIds().size());
        assertEquals("note-1", result.noteIds().get(0));
        assertEquals("note-2", result.noteIds().get(1));

        List<String> bodies = noteBodies();
        assertEquals(List.of("First call notes", "Second call notes"), bodies);
    }

    @Test
    void actionPointsGoInTheNoteAndTasksBecomeHubSpotTasksWithRequiredProperties() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        stubTaskCreation();
        HubSpotService.TranscriptSyncItem item = new HubSpotService.TranscriptSyncItem(
                "Reviewed transcript",
                List.of(Map.of("title", "Confirm discount", "description", "Annual renewal")),
                List.of(Map.of("title", "Send contract", "description", "Prepare final copy",
                        "assignee", "Giulia", "dueDate", "2026-11-28")),
                "ACME renewal call"
        );

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(item));

        assertEquals(1, result.noteIds().size());
        assertEquals(1, result.tasksCreated());
        assertEquals(List.of("Reviewed transcript\n\nAction Points:\n- Confirm discount: Annual renewal"),
                noteBodies());

        Map<String, Object> taskPayload = asMap(captureSingle(TASKS_URL).getBody());
        Map<String, Object> taskProperties = asMap(taskPayload.get("properties"));
        assertEquals("Send contract", taskProperties.get("hs_task_subject"));
        assertEquals("Prepare final copy\nAssignee: Giulia\nMeeting: ACME renewal call", taskProperties.get("hs_task_body"));
        assertEquals("NOT_STARTED", taskProperties.get("hs_task_status"));
        assertEquals("MEDIUM", taskProperties.get("hs_task_priority"));
        assertEquals("TODO", taskProperties.get("hs_task_type"));
        assertEquals("2026-11-28T00:00:00Z", java.time.Instant.ofEpochMilli(
                Long.parseLong(taskProperties.get("hs_timestamp").toString())).toString());
        assertFalse(taskProperties.containsKey("hubspot_owner_id"));
        Map<String, Object> association = asMap(asList(taskPayload.get("associations")).get(0));
        assertEquals("deal-42", asMap(association.get("to")).get("id"));
        Map<String, Object> type = asMap(asList(association.get("types")).get(0));
        assertEquals("HUBSPOT_DEFINED", type.get("associationCategory"));
        assertEquals(216, ((Number) type.get("associationTypeId")).intValue());
    }

    @Test
    void missingOptionalTaskFieldsUseSafeDefaultsAndSubjectIsLimitedTo255Characters() {
        java.time.Instant fixedNow = java.time.Instant.parse("2026-12-04T10:00:00Z");
        HubSpotTaskMapper mapper = new HubSpotTaskMapper(
                java.time.Clock.fixed(fixedNow, java.time.ZoneOffset.UTC));

        Map<String, Object> payload = mapper.mapToHubSpotTasks(
                List.of(Map.of("title", "x".repeat(300))), "deal-42", null).get(0);

        Map<String, Object> properties = asMap(payload.get("properties"));
        assertEquals(255, properties.get("hs_task_subject").toString().length());
        assertEquals("", properties.get("hs_task_body"));
        assertEquals(fixedNow.plusSeconds(24 * 60 * 60).toEpochMilli(),
                ((Number) properties.get("hs_timestamp")).longValue());
        assertEquals("NOT_STARTED", properties.get("hs_task_status"));
        assertEquals("MEDIUM", properties.get("hs_task_priority"));
        assertEquals("TODO", properties.get("hs_task_type"));
        Map<String, Object> association = asMap(asList(payload.get("associations")).get(0));
        assertEquals("deal-42", asMap(association.get("to")).get("id"));
        Map<String, Object> type = asMap(asList(association.get("types")).get(0));
        assertEquals("HUBSPOT_DEFINED", type.get("associationCategory"));
        assertEquals(216, ((Number) type.get("associationTypeId")).intValue());
    }

    // The extracted due date is sent as it is, even when it is already past (meeting synced days later)
    @Test
    void pastDueDateIsKept() {
        java.time.Instant afterTheDueDate = java.time.Instant.parse("2026-12-12T10:00:00Z");
        HubSpotTaskMapper mapper = new HubSpotTaskMapper(
                java.time.Clock.fixed(afterTheDueDate, java.time.ZoneOffset.UTC));

        Map<String, Object> properties = asMap(mapper.mapToHubSpotTasks(
                List.of(Map.of("title", "Send the quote", "dueDate", "2026-12-09")), "deal-42", null)
                .get(0).get("properties"));

        assertEquals(java.time.Instant.parse("2026-12-09T00:00:00Z").toEpochMilli(),
                ((Number) properties.get("hs_timestamp")).longValue());
    // A due date in the past (e.g. a year guessed by the LLM) is replaced by the default: now + 1 day
    @Test
    void pastDueDateUsesTheDefaultDueDate() {
        HubSpotTaskMapper mapper = new HubSpotTaskMapper(TODAY);

        Map<String, Object> past = asMap(mapper.mapToHubSpotTasks(
                List.of(Map.of("title", "Send contract", "dueDate", "2020-11-28")), "deal-42", null)
                .get(0).get("properties"));
        Map<String, Object> today = asMap(mapper.mapToHubSpotTasks(
                List.of(Map.of("title", "Send contract", "dueDate", "2026-11-20")), "deal-42", null)
                .get(0).get("properties"));

        assertEquals(TODAY.instant().plusSeconds(24 * 60 * 60).toEpochMilli(),
                ((Number) past.get("hs_timestamp")).longValue());
        assertEquals(java.time.Instant.parse("2026-11-20T00:00:00Z").toEpochMilli(),
                ((Number) today.get("hs_timestamp")).longValue());
    }

    @Test
    void taskApiFailureDoesNotPreventTheTranscriptNoteFromBeingCreated() {
        stubSearch(List.of(Map.of("id", "deal-42")));
        stubNoteCreation();
        doThrow(new HttpServerErrorException(HttpStatus.BAD_GATEWAY))
                .when(restTemplate)
                .exchange(eq(TASKS_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
        HubSpotService.TranscriptSyncItem item = new HubSpotService.TranscriptSyncItem(
                "Reviewed transcript", List.of(), List.of(Map.of("title", "Send contract")));

        HubSpotService.MultiSyncResult result = service.publishApprovedTranscripts("ACME-1", List.of(item));

        assertEquals(1, result.noteIds().size());
        assertEquals(0, result.tasksCreated());
        assertTrue(result.taskErrors().get(0).contains("502"));
        verify(restTemplate).exchange(
                eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    // formatTranscriptNoteBody writes the action points in the Note without failing if omitted
    @Test
    void formatTranscriptNoteBodyIncludesActionPointsWhenPresent() {
        String noteBody = HubSpotService.formatTranscriptNoteBody(
                "Transcript text here",
                List.of(Map.of("title", "Agreed on 10% discount", "description", "For annual renewal")));

        assertTrue(noteBody.contains("Transcript text here"));
        assertTrue(noteBody.contains("Action Points:"));
        assertTrue(noteBody.contains("- Agreed on 10% discount: For annual renewal"));
        assertFalse(noteBody.contains("Tasks:"));
    }

    @Test
    void formatTranscriptNoteBodySucceedsWhenActionPointsOmitted() {
        String noteBody = HubSpotService.formatTranscriptNoteBody("Simple transcript", null);

        assertEquals("Simple transcript", noteBody);
        assertFalse(noteBody.contains("Action Points:"));
    }

    @Test
    void emptyTranscriptsListThrowsException() {
        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service.publishApprovedTranscripts("ACME-1", List.of())
        );

        assertTrue(error.getMessage().contains("cannot be empty"));
    }

    private void stubSearch(List<Map<String, Object>> results) {
        doReturn(ResponseEntity.ok(Map.of("results", results)))
                .when(restTemplate)
                .exchange(eq(SEARCH_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    private void stubNoteCreation() {
        AtomicInteger ids = new AtomicInteger();
        doAnswer(invocation -> ResponseEntity.ok(Map.of("id", "note-" + ids.incrementAndGet())))
                .when(restTemplate)
                .exchange(eq(NOTES_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    private void stubTaskCreation() {
        AtomicInteger ids = new AtomicInteger();
        doAnswer(invocation -> ResponseEntity.ok(Map.of("id", "task-" + ids.incrementAndGet())))
                .when(restTemplate)
                .exchange(eq(TASKS_URL), eq(HttpMethod.POST), any(HttpEntity.class), any(ParameterizedTypeReference.class));
    }

    private HttpEntity<?> captureSingle(String url) {
        ArgumentCaptor<HttpEntity<?>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).exchange(
                eq(url), eq(HttpMethod.POST), captor.capture(), any(ParameterizedTypeReference.class));
        return captor.getValue();
    }

    private List<String> noteBodies() {
        ArgumentCaptor<HttpEntity<?>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, org.mockito.Mockito.atLeastOnce()).exchange(
                eq(NOTES_URL), eq(HttpMethod.POST), captor.capture(), any(ParameterizedTypeReference.class));
        List<String> bodies = new ArrayList<>();
        for (HttpEntity<?> entity : captor.getAllValues()) {
            bodies.add(asMap(asMap(entity.getBody()).get("properties")).get("hs_note_body").toString());
        }
        return bodies;
    }

    private static List<String> propertyNames(Object body) {
        List<String> names = new ArrayList<>();
        for (Object group : asList(asMap(body).get("filterGroups"))) {
            for (Object filter : asList(asMap(group).get("filters"))) {
                names.add(asMap(filter).get("propertyName").toString());
            }
        }
        return names;
    }

    private static Map<String, Object> asMap(Object value) {
        return (Map<String, Object>) value;
    }

    private static List<Object> asList(Object value) {
        return (List<Object>) value;
    }
}
