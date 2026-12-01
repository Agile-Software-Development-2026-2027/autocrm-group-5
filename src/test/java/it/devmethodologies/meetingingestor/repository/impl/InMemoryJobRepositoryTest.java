package it.devmethodologies.meetingingestor.repository.impl;

import it.devmethodologies.meetingingestor.model.JobStatus;
import it.devmethodologies.meetingingestor.model.TranscriptChannel;
import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class InMemoryJobRepositoryTest {
    private InMemoryJobRepository repository = new InMemoryJobRepository();
    @Test
    void savedJobCanBeFoundById(){
        TranscriptionJob job = TranscriptionJob.processing("job-1");
        repository.save(job);
        assertEquals(Optional.of(job), repository.findById("job-1"));
    }
    @Test
    void savingJobWithSameIdReplacesIt(){
        TranscriptionJob processing = TranscriptionJob.processing("job-1");
        repository.save(processing);

        TranscriptionJob done = processing.done("Hello from the meeeting");
        repository.save(done);

        assertEquals(Optional.of(done), repository.findById("job-1"));

    }
    @Test
    void unUnknownIdReturnsEmpty(){
        assertTrue(repository.findById("does-not-exist").isEmpty());
    }
    @Test
    void nullIdRetunsEmpty(){
        assertTrue(repository.findById(null).isEmpty());
    }

    // SCRUM-90: findAllNewestFirst sorts by createdAt, newest first
    @Test
    void findAllNewestFirstSortsByCreatedAtDescending() {
        Instant older = Instant.parse("2026-11-30T10:00:00Z");
        Instant newer = Instant.parse("2026-11-30T11:00:00Z");
        repository.save(new TranscriptionJob("old", "Old meeting", TranscriptChannel.MANUAL,
                JobStatus.DONE, "text", null, older, older));
        repository.save(new TranscriptionJob("new", "New meeting", TranscriptChannel.FIREFLIES,
                JobStatus.DONE, "text", null, newer, newer));

        assertEquals(List.of("new", "old"),
                repository.findAllNewestFirst().stream().map(TranscriptionJob::id).toList());
    }
}