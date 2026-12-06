package it.devmethodologies.meetingingestor.entity;

import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "transcript_insights")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TranscriptInsightsEntity {
    @Id
    @Column(name = "transcript_id")
    private String transcriptId;

    private String language;

    private String model;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @ElementCollection
    @CollectionTable(name = "transcript_action_points", joinColumns = @JoinColumn(name = "transcript_id"))
    @OrderColumn(name = "position")
    private List<ActionPointItem> actionPoints = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "transcript_tasks", joinColumns = @JoinColumn(name = "transcript_id"))
    @OrderColumn(name = "position")
    private List<TaskItem> tasks = new ArrayList<>();

    public TranscriptInsightsEntity(String transcriptId) {
        this.transcriptId = transcriptId;
    }

    // Replaces everything with a new extraction result: old items are removed, so nothing is duplicated.
    public void replaceWith(ExtractionResponse response, Instant now) {
        this.language = response.language();
        this.model = response.model();
        this.updatedAt = now;
        actionPoints.clear();
        response.actionPoints().forEach(a -> actionPoints.add(new ActionPointItem(a.title(), a.description())));
        tasks.clear();
        response.tasks().forEach(t -> tasks.add(
                new TaskItem(t.title(), t.description(), t.assignee(), t.dueDate(), t.priority())));
    }

    // Converts the stored rows back to the API record.
    public ExtractionResponse toResponse() {
        return new ExtractionResponse(
                actionPoints.stream().map(a -> new ActionPoint(a.getTitle(), a.getDescription())).toList(),
                tasks.stream().map(t -> new Task(t.getTitle(), t.getDescription(), t.getAssignee(),
                        t.getDueDate(), t.getPriority())).toList(),
                language,
                model);
    }

    // One row of transcript_action_points
    @Embeddable
    @Getter
    @NoArgsConstructor(access = AccessLevel.PROTECTED)
    @AllArgsConstructor
    public static class ActionPointItem {
        @Column(nullable = false)
        private String title;
        private String description;
    }

    // One row of transcript_tasks
    @Embeddable
    @Getter
    @NoArgsConstructor(access = AccessLevel.PROTECTED)
    @AllArgsConstructor
    public static class TaskItem {
        @Column(nullable = false)
        private String title;
        private String description;
        private String assignee;
        @Column(name = "due_date")
        private String dueDate;
        private String priority;
    }
}
