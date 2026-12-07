package it.devmethodologies.meetingingestor.service.impl;

// SCRUM 68 AND 69
import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;

import lombok.extern.slf4j.Slf4j;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

@Service
@Slf4j
public class HubSpotService {

    /**
     * HubSpot rejects {@code hs_note_body} values longer than 65,536 characters.
     */
    static final int MAX_NOTE_BODY_LENGTH = 65_536;

    /** Cache TTL: how long (in seconds) the deals list is reused before fetching again from HubSpot. */
    static final long DEALS_CACHE_TTL_SECONDS = 60;

    private static final String HUBSPOT_BASE_URL = "https://api.hubapi.com/crm/v3/objects";
    private static final int NOTE_TO_DEAL_ASSOCIATION_TYPE_ID = 214;
    private static final String TASKS_URL = HUBSPOT_BASE_URL + "/tasks";
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
            new ParameterizedTypeReference<>() {};

    private final RestTemplate restTemplate;
    private final String hubspotToken;
    private final HubSpotTaskMapper taskMapper;
    private final InsightsService insightsService;

    // SCRUM-101: in-memory cache for the deals list
    private volatile List<HubSpotDeal> cachedDeals = null;
    private volatile Instant cacheExpiresAt = Instant.EPOCH;

    @Autowired
    public HubSpotService(
            @Value("${hubspot.service.key:${hubspot.api.token:}}") String hubspotToken,
            HubSpotTaskMapper taskMapper,
            InsightsService insightsService) {
        this(new RestTemplate(), hubspotToken, taskMapper, insightsService);
    }

    HubSpotService(RestTemplate restTemplate, String hubspotToken, HubSpotTaskMapper taskMapper,
                   InsightsService insightsService) {
        this.restTemplate = restTemplate;
        this.hubspotToken = hubspotToken;
        this.taskMapper = taskMapper;
        this.insightsService = insightsService;
    }

    public record ApprovedNote(String dealId, String noteId) {}

    /** SCRUM-101: A single HubSpot deal with the fields needed for the dropdown selector. */
    public record HubSpotDeal(String dealId, String dealName, String dealStage) {}

    /**
     * SCRUM-101: A transcript payload with optional LLM-extracted action points and tasks.
     * SCRUM-112: when {@code transcriptId} is set and the payload carries no action points/tasks,
     * the insights saved in H2 for that transcript become the HubSpot Tasks.
     */
    public record TranscriptSyncItem(
            String text,
            List<Map<String, Object>> actionPoints,
            List<Map<String, Object>> tasks,
            String meetingTitle,
            String transcriptId
    ) {
        public TranscriptSyncItem(String text, List<Map<String, Object>> actionPoints,
                                  List<Map<String, Object>> tasks, String meetingTitle) {
            this(text, actionPoints, tasks, meetingTitle, null);
        }

        public TranscriptSyncItem(String text, List<Map<String, Object>> actionPoints, List<Map<String, Object>> tasks) {
            this(text, actionPoints, tasks, null, null);
        }
    }

    /**
     * SCRUM-101: Result of syncing one or multiple transcripts to a target deal.
     * SCRUM-112: also reports how many HubSpot Tasks were created and why any task failed.
     */
    public record MultiSyncResult(String dealId, List<String> noteIds, int tasksCreated, List<String> taskErrors) {
        public MultiSyncResult(String dealId, List<String> noteIds) {
            this(dealId, noteIds, 0, List.of());
        }
    }

    /**
     * SCRUM-101: Returns all active HubSpot Deals (dealId, dealName, dealStage).
     * Results are cached for {@link #DEALS_CACHE_TTL_SECONDS} seconds to respect API rate limits.
     */
    @SuppressWarnings("unchecked")
    public synchronized List<HubSpotDeal> getDeals() {
        Instant now = Instant.now();
        if (cachedDeals != null && now.isBefore(cacheExpiresAt)) {
            return cachedDeals;
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(hubspotToken);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                HUBSPOT_BASE_URL + "/deals?properties=dealname,dealstage&limit=100",
                HttpMethod.GET,
                new HttpEntity<>(headers),
                MAP_TYPE
        );

        List<HubSpotDeal> deals = new ArrayList<>();
        if (response.getBody() != null) {
            List<Map<String, Object>> results =
                    (List<Map<String, Object>>) response.getBody().get("results");
            if (results != null) {
                for (Map<String, Object> item : results) {
                    String id = item.get("id") != null ? item.get("id").toString() : null;
                    Map<String, Object> props = (Map<String, Object>) item.get("properties");
                    String name = props != null && props.get("dealname") != null
                            ? props.get("dealname").toString() : null;
                    String stage = props != null && props.get("dealstage") != null
                            ? props.get("dealstage").toString() : null;
                    if (id != null) {
                        deals.add(new HubSpotDeal(id, name, stage));
                    }
                }
            }
        }

        cachedDeals = List.copyOf(deals);
        cacheExpiresAt = now.plus(Duration.ofSeconds(DEALS_CACHE_TTL_SECONDS));
        return cachedDeals;
    }

    /**
     * Looks up the deal and creates the associated note.
     * A failed lookup throws before any note is created.
     */
    public ApprovedNote publishApprovedTranscript(String dealCode, String transcriptText) {
        MultiSyncResult result = publishApprovedTranscripts(
                dealCode,
                List.of(new TranscriptSyncItem(transcriptText, null, null))
        );
        return new ApprovedNote(result.dealId(), result.noteIds().get(0));
    }

    /**
     * SCRUM-101: Looks up the target deal and creates an associated Note (associationTypeId: 214)
     * for each transcript in the list.
     * SCRUM-112: then creates one HubSpot Task (associationTypeId: 216) on the same deal for every
     * action point and task of the transcript. Task failures never block or undo the Note.
     */
    public MultiSyncResult publishApprovedTranscripts(String dealCode, List<TranscriptSyncItem> items) {
        if (items == null || items.isEmpty()) {
            throw new IllegalArgumentException("The transcript text cannot be empty.");
        }
        String dealId = findDealIdByCode(dealCode);
        List<String> noteIds = new ArrayList<>();
        List<String> taskErrors = new ArrayList<>();
        int tasksCreated = 0;
        for (TranscriptSyncItem item : items) {
            String noteBody = formatTranscriptNoteBody(item);
            if (noteBody.isBlank()) {
                throw new IllegalArgumentException("The transcript text cannot be empty.");
            }
            String noteId = createAndAssociateNote(dealId, noteBody);
            noteIds.add(noteId);
            // Notes are the primary record. A failed task must not undo the Note or stop later items.
            tasksCreated += createTasksBestEffort(dealId, item, taskErrors);
        }
        return new MultiSyncResult(dealId, noteIds, tasksCreated, List.copyOf(taskErrors));
    }

    /** Creates the HubSpot Tasks of one transcript and returns how many were created. */
    private int createTasksBestEffort(String dealId, TranscriptSyncItem item, List<String> errors) {
        if (item == null) return 0;
        Insights insights = resolveInsights(item);
        int created = 0;
        for (Map<String, Object> taskPayload : taskMapper.mapToHubSpotTasks(
                insights.actionPoints(), insights.tasks(), dealId, item.meetingTitle())) {
            try {
                ResponseEntity<Map<String, Object>> response = post(TASKS_URL, taskPayload, "creating a task");
                if (response.getBody() == null || response.getBody().get("id") == null) {
                    throw new IllegalStateException("HubSpot did not return an id for the created task.");
                }
                created++;
            } catch (RuntimeException e) {
                log.warn("Could not create a HubSpot task for deal {}; the transcript Note was created: {}",
                        dealId, e.getMessage());
                errors.add(e.getMessage());
            }
        }
        return created;
    }

    private record Insights(List<Map<String, Object>> actionPoints, List<Map<String, Object>> tasks) {}

    /**
     * SCRUM-112: action points/tasks sent in the request win (they are what the user reviewed).
     * Otherwise the insights saved in H2 for the transcript are used. A failed lookup means no tasks.
     */
    private Insights resolveInsights(TranscriptSyncItem item) {
        boolean sentInRequest = item.actionPoints() != null || item.tasks() != null;
        if (sentInRequest || item.transcriptId() == null || item.transcriptId().isBlank() || insightsService == null) {
            return new Insights(item.actionPoints(), item.tasks());
        }
        try {
            ExtractionResponse saved = insightsService.find(item.transcriptId());
            if (saved == null) {
                return new Insights(null, null);
            }
            return new Insights(toMaps(saved.actionPoints(), HubSpotService::actionPointMap),
                    toMaps(saved.tasks(), HubSpotService::taskMap));
        } catch (RuntimeException e) {
            log.warn("Could not load saved insights for transcript {}; only the Note is created: {}",
                    item.transcriptId(), e.getMessage());
            return new Insights(null, null);
        }
    }

    private static <T> List<Map<String, Object>> toMaps(List<T> items, Function<T, Map<String, Object>> mapper) {
        return items == null ? List.of() : items.stream().filter(Objects::nonNull).map(mapper).toList();
    }

    private static Map<String, Object> actionPointMap(ActionPoint ap) {
        Map<String, Object> map = new HashMap<>();
        map.put("title", ap.title());
        map.put("description", ap.description());
        return map;
    }

    private static Map<String, Object> taskMap(Task task) {
        Map<String, Object> map = new HashMap<>();
        map.put("title", task.title());
        map.put("description", task.description());
        map.put("assignee", task.assignee());
        map.put("dueDate", task.dueDate());
        return map;
    }

    /**
     * Formats a transcript and its optional action points and tasks into a note body.
     */
    public static String formatTranscriptNoteBody(TranscriptSyncItem item) {
        if (item == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        if (item.text() != null && !item.text().isBlank()) {
            sb.append(item.text().trim());
        }
        if (item.actionPoints() != null && !item.actionPoints().isEmpty()) {
            sb.append("\n\nAction Points:\n");
            for (Map<String, Object> ap : item.actionPoints()) {
                Object title = ap.get("title");
                Object desc = ap.get("description");
                if (title != null && !title.toString().isBlank()) {
                    sb.append("- ").append(title);
                    if (desc != null && !desc.toString().isBlank()) {
                        sb.append(": ").append(desc);
                    }
                    sb.append("\n");
                }
            }
        }
        if (item.tasks() != null && !item.tasks().isEmpty()) {
            sb.append("\nTasks:\n");
            for (Map<String, Object> t : item.tasks()) {
                Object title = t.get("title");
                Object assignee = t.get("assignee");
                Object dueDate = t.get("dueDate");
                if (title != null && !title.toString().isBlank()) {
                    sb.append("- ").append(title);
                    if (assignee != null && !assignee.toString().isBlank()) {
                        sb.append(" (Assignee: ").append(assignee).append(")");
                    }
                    if (dueDate != null && !dueDate.toString().isBlank()) {
                        sb.append(" [Due: ").append(dueDate).append("]");
                    }
                    sb.append("\n");
                }
            }
        }
        return sb.toString().trim();
    }

    /*
     SCRUM-99: Find the Deal by deal code (deal name or deal id) through the CRM search API.
     If the code is all digits it is treated as a numeric Deal ID and matched against
     hs_object_id; otherwise it is matched against dealname.
     A single filterGroup is used to avoid the duplicate-result bug caused by HubSpot's
     OR-across-filterGroups behaviour.
     */
    @SuppressWarnings("unchecked")
    public String findDealIdByCode(String dealCode) {
        boolean isNumericId = dealCode != null && dealCode.matches("\\d+");
        String filterProperty = isNumericId ? "hs_object_id" : "dealname";

        Map<String, Object> searchBody = Map.of(
                "filterGroups", List.of(
                        filterGroup(filterProperty, dealCode)
                )
        );

        ResponseEntity<Map<String, Object>> response = post(
                HUBSPOT_BASE_URL + "/deals/search",
                searchBody,
                "searching for the deal"
        );

        if (response.getBody() == null) {
            throw new IllegalArgumentException("No response received from HubSpot search API.");
        }

        List<Map<String, Object>> results =
                (List<Map<String, Object>>) response.getBody().get("results");

        if (results == null || results.isEmpty()) {
            throw new IllegalArgumentException("No deal found with code: " + dealCode);
        }
        if (results.size() > 1) {
            throw new IllegalArgumentException(
                    "Multiple deals found with code: " + dealCode + ". No note was created.");
        }

        Object id = results.get(0).get("id");
        if (id == null || id.toString().isBlank()) {
            throw new IllegalArgumentException("HubSpot returned a deal without an id for code: " + dealCode);
        }
        return id.toString();
    }

    /**
     * SCRUM 69: Create one or more notes with the approved transcript and associate each
     * with the deal (note to deal, association type id 214). Returns the first note id.
     * Deal properties are not modified.
     */
    public String createAndAssociateNote(String dealId, String transcriptText) {
        String firstNoteId = null;
        for (String chunk : split(transcriptText, MAX_NOTE_BODY_LENGTH)) {
            String noteId = postNote(dealId, chunk);
            if (firstNoteId == null) {
                firstNoteId = noteId;
            }
        }
        if (firstNoteId == null) {
            throw new IllegalArgumentException("The transcript text cannot be empty.");
        }
        return firstNoteId;
    }

    private String postNote(String dealId, String text) {
        Map<String, Object> noteBody = Map.of(
                "properties", Map.of(
                        "hs_note_body", text,
                        "hs_timestamp", String.valueOf(Instant.now().toEpochMilli())
                ),
                "associations", List.of(Map.of(
                        "to", Map.of("id", dealId),
                        "types", List.of(Map.of(
                                "associationCategory", "HUBSPOT_DEFINED",
                                "associationTypeId", NOTE_TO_DEAL_ASSOCIATION_TYPE_ID
                        ))
                ))
        );

        ResponseEntity<Map<String, Object>> response = post(
                HUBSPOT_BASE_URL + "/notes",
                noteBody,
                "creating the note"
        );

        if (response.getBody() == null || response.getBody().get("id") == null) {
            throw new IllegalStateException("Failed to create note on HubSpot.");
        }
        return response.getBody().get("id").toString();
    }

    private ResponseEntity<Map<String, Object>> post(String url, Map<String, Object> body, String action) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(hubspotToken);
        headers.setContentType(MediaType.APPLICATION_JSON);

        try {
            return restTemplate.exchange(url, HttpMethod.POST, new HttpEntity<>(body, headers), MAP_TYPE);
        } catch (HttpStatusCodeException ex) {
            int status = ex.getStatusCode().value();
            throw new IllegalStateException(
                    "HubSpot returned an error (" + status + ") while " + action + "." + hint(status),
                    ex
            );
        }
    }

    /** SCRUM-112: a short, readable explanation of the most common HubSpot error codes. */
    private static String hint(int status) {
        if (status == 401) return " Check that HUBSPOT_API_TOKEN is valid.";
        if (status == 403) return " The HubSpot token is missing a required scope.";
        if (status == 429) return " HubSpot rate limit reached, try again in a few seconds.";
        if (status >= 500) return " HubSpot is temporarily unavailable, try again later.";
        return "";
    }

    private static Map<String, Object> filterGroup(String propertyName, String value) {
        return Map.of(
                "filters", List.of(Map.of(
                        "propertyName", propertyName,
                        "operator", "EQ",
                        "value", value
                ))
        );
    }

    private static List<String> split(String text, int maxLength) {
        List<String> chunks = new ArrayList<>();
        for (int start = 0; start < text.length(); start += maxLength) {
            chunks.add(text.substring(start, Math.min(text.length(), start + maxLength)));
        }
        return chunks;
    }
}
