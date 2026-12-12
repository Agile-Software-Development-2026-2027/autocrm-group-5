package it.devmethodologies.meetingingestor.service.impl;

import it.devmethodologies.meetingingestor.entity.TranscriptEntity;
import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.context.annotation.Import;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DataJpaTest
@Import(InsightsService.class)
class InsightsServiceTest {
    @Autowired
    private InsightsService service;
    @Autowired
    private TestEntityManager entityManager;

    @BeforeEach
    void storeParentTranscript() {
        // insights can only be saved for a transcript that exists (foreign key)
        entityManager.persist(TranscriptEntity.from(TranscriptionJob.fromFireflies("t-1", "Weekly call", "text")));
        entityManager.flush();
    }

    // Saving insights persists them and they are read back by transcript id
    @Test
    void savedInsightsAreReadBackByTranscriptId() {
        ExtractionResponse insights = new ExtractionResponse(
                List.of(new ActionPoint("Discount confirmed", "10% on renewal"),
                        new ActionPoint("Interest in reports", null)),
                List.of(new Task("Send contract", "With the discount", "Giulia", "2026-12-11", "HIGH")),
                "en", "gemini-3.5-flash-lite");

        service.save("t-1", insights);
        entityManager.flush();
        entityManager.clear();

        assertEquals(insights, service.find("t-1"));
    }

    // Saving a second time for the same transcript replaces the old items, without duplicates
    @Test
    void savingAgainReplacesOldItemsWithoutDuplicates() {
        service.save("t-1", new ExtractionResponse(
                List.of(new ActionPoint("Old 1", null), new ActionPoint("Old 2", null)),
                List.of(new Task("Old task", null, null, null, null)), "en", "model-a"));
        entityManager.flush();
        entityManager.clear();

        ExtractionResponse second = new ExtractionResponse(
                List.of(new ActionPoint("New 1", null)), List.of(), "it", "model-b");
        service.save("t-1", second);
        entityManager.flush();
        entityManager.clear();

        assertEquals(second, service.find("t-1"));
        assertEquals(1L, countRows("transcript_insights"));
        assertEquals(1L, countRows("transcript_action_points"));
        assertEquals(0L, countRows("transcript_tasks"));
    }

    // A transcript with no saved insights returns empty lists without throwing
    @Test
    void transcriptWithoutInsightsReturnsEmptyLists() {
        ExtractionResponse result = service.find("t-1");

        assertTrue(result.actionPoints().isEmpty());
        assertTrue(result.tasks().isEmpty());
    }

    // SCRUM-132: the edited list replaces the saved items in H2
    @Test
    void updateInsightsReplacesSavedItems() {
        service.save("t-1", new ExtractionResponse(
                List.of(new ActionPoint("AI point 1", null), new ActionPoint("AI point 2", null)),
                List.of(new Task("AI task", null, null, null, null)),
                "en", "gemini-3.5-flash-lite"));
        entityManager.flush();
        entityManager.clear();

        List<ActionPoint> editedPoints = List.of(new ActionPoint("Edited point", "Fixed by the user"));
        List<Task> editedTasks = List.of(
                new Task("Call the client", null, "Giulia", "2026-12-15", "HIGH"),
                new Task("Send the offer", null, null, null, null));
        service.updateInsights("t-1", editedPoints, editedTasks);
        entityManager.flush();
        entityManager.clear();

        ExtractionResponse saved = service.find("t-1");
        assertEquals(editedPoints, saved.actionPoints());
        assertEquals(editedTasks, saved.tasks());
        assertEquals(1L, countRows("transcript_action_points"));
        assertEquals(2L, countRows("transcript_tasks"));
    }

    // The creation time of a stored transcript is returned (used as the meeting date of the extraction)
    @Test
    void transcriptCreatedAtIsReturnedForStoredTranscriptsOnly() {
        assertTrue(service.transcriptCreatedAt("t-1").isPresent());
        assertTrue(service.transcriptCreatedAt("missing").isEmpty());
    }

    private long countRows(String table) {
        return ((Number) entityManager.getEntityManager()
                .createNativeQuery("SELECT COUNT(*) FROM " + table)
                .getSingleResult()).longValue();
    }
}