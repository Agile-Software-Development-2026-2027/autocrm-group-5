package it.devmethodologies.meetingingestor.service.impl;

import it.devmethodologies.meetingingestor.entity.TranscriptEntity;
import it.devmethodologies.meetingingestor.entity.TranscriptInsightsEntity;
import it.devmethodologies.meetingingestor.model.keypoint.ActionPoint;
import it.devmethodologies.meetingingestor.model.keypoint.Task;
import it.devmethodologies.meetingingestor.model.keypoint.ExtractionResponse;
import it.devmethodologies.meetingingestor.repository.TranscriptInsightsRepository;
import it.devmethodologies.meetingingestor.repository.TranscriptRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Service
public class InsightsService {

    private static final Logger log = LoggerFactory.getLogger(InsightsService.class);

    // Returned when a transcript has no saved insights yet
    private static final ExtractionResponse NO_INSIGHTS = new ExtractionResponse(List.of(), List.of(), null, null);

    private final TranscriptInsightsRepository insights;
    private final TranscriptRepository transcripts;

    public InsightsService(TranscriptInsightsRepository insights, TranscriptRepository transcripts) {
        this.insights = insights;
        this.transcripts = transcripts;
    }

    // Saves the extraction result for a transcript; a second save replaces the old items.
    @Transactional
    public void save(String transcriptId, ExtractionResponse response) {
        if (!transcripts.existsById(transcriptId)) {
            log.warn("Transcript {} not found, insights not saved", transcriptId);
            return;
        }
        TranscriptInsightsEntity entity = insights.findById(transcriptId)
                .orElseGet(() -> new TranscriptInsightsEntity(transcriptId));
        entity.replaceWith(response, Instant.now());
        insights.save(entity);
    }

    // SCRUM-132: replaces the saved items with the list edited by the user.
    // language and model are kept: they describe the extraction, which the user did not change.
    @Transactional
    public void updateInsights(String transcriptId, List<ActionPoint> actionPoints, List<Task> tasks) {
        TranscriptInsightsEntity entity = insights.findById(transcriptId)
                .orElseGet(() -> new TranscriptInsightsEntity(transcriptId));
        entity.replaceWith(new ExtractionResponse(actionPoints, tasks, entity.getLanguage(), entity.getModel()),
                Instant.now());
        insights.save(entity);
    }

    // Returns the saved insights, or empty lists if there are none yet.
    @Transactional(readOnly = true)
    public ExtractionResponse find(String transcriptId) {
        return insights.findById(transcriptId)
                .map(TranscriptInsightsEntity::toResponse)
                .orElse(NO_INSIGHTS);
    }
    // True if a transcript with this id is stored (insights can only be saved for stored transcripts).
    @Transactional(readOnly = true)
    public boolean transcriptExists(String transcriptId) {
        return transcripts.existsById(transcriptId);
    }

    // When the transcript was created, if it is stored: used as the meeting date for the extraction.
    @Transactional(readOnly = true)
    public Optional<Instant> transcriptCreatedAt(String transcriptId) {
        return transcripts.findById(transcriptId).map(TranscriptEntity::getCreatedAt);
    }

    @Transactional
    public void deleteTranscript(String transcriptId) {
        insights.deleteById(transcriptId);
        log.info("Deleted insights for transcript with id: {}", transcriptId);
        transcripts.deleteById(transcriptId);
        log.info("Deleted transcript with id: {}", transcriptId);
    }
}