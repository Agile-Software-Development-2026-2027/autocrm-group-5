package it.devmethodologies.meetingingestor.service.impl;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

/** Converts extracted action points and tasks into HubSpot CRM Task create payloads. */
@Component
public class HubSpotTaskMapper {

    static final int TASK_TO_DEAL_ASSOCIATION_TYPE_ID = 216;
    private static final int MAX_SUBJECT_LENGTH = 255;

    private final Clock clock;

    public HubSpotTaskMapper() {
        this(Clock.systemUTC());
    }

    HubSpotTaskMapper(Clock clock) {
        this.clock = clock;
    }

    /**
     * Each task becomes a HubSpot TODO; items without a usable title are skipped.
     * Action points are not mapped here: they are written in the transcript Note.
     */
    public List<Map<String, Object>> mapToHubSpotTasks(
            List<Map<String, Object>> tasks,
            String dealId,
            String meetingTitle) {
        List<Map<String, Object>> payloads = new ArrayList<>();
        appendPayloads(payloads, tasks, dealId, meetingTitle);
        return payloads;
    }

    private void appendPayloads(List<Map<String, Object>> payloads,
                                List<Map<String, Object>> items,
                                String dealId,
                                String meetingTitle) {
        if (items == null) return;
        for (Map<String, Object> item : items) {
            if (item == null) continue;
            String title = text(item.get("title"));
            // HubSpot requires a subject. Do not invent a misleading task when the source has no title.
            if (title.isBlank()) continue;

            String description = text(item.get("description"));
            String assignee = text(item.get("assignee"));
            List<String> bodyLines = new ArrayList<>();
            if (!description.isBlank()) bodyLines.add(description);
            if (!assignee.isBlank()) bodyLines.add("Assignee: " + assignee);
            if (meetingTitle != null && !meetingTitle.isBlank()) bodyLines.add("Meeting: " + meetingTitle.trim());

            Map<String, Object> properties = new LinkedHashMap<>();
            properties.put("hs_task_subject", title.length() > MAX_SUBJECT_LENGTH
                    ? title.substring(0, MAX_SUBJECT_LENGTH) : title);
            properties.put("hs_task_body", String.join("\n", bodyLines));
            properties.put("hs_timestamp", timestampMillis(item.get("dueDate")));
            properties.put("hs_task_status", "NOT_STARTED");
            properties.put("hs_task_priority", "MEDIUM");
            properties.put("hs_task_type", "TODO");

            payloads.add(Map.of(
                    "properties", properties,
                    "associations", List.of(Map.of(
                            "to", Map.of("id", dealId),
                            "types", List.of(Map.of(
                                    "associationCategory", "HUBSPOT_DEFINED",
                                    "associationTypeId", TASK_TO_DEAL_ASSOCIATION_TYPE_ID
                            ))
                    ))
            ));
        }
    }

    private long timestampMillis(Object dueDate) {
        if (dueDate != null && !dueDate.toString().isBlank()) {
            try {
                LocalDate date = LocalDate.parse(dueDate.toString());
                // A date before today is a wrong extraction (e.g. a guessed year): use the default.
                if (!date.isBefore(LocalDate.now(clock.withZone(ZoneOffset.UTC)))) {
                    return date.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli();
                }
            } catch (DateTimeParseException ignored) {
                // Invalid or absent due dates use the same safe default.
            }
        }
        return Instant.now(clock).plus(Duration.ofDays(1)).toEpochMilli(); 
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
