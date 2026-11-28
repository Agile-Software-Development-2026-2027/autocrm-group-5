package it.devmethodologies.meetingingestor.service.impl;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.Mock;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;

import it.devmethodologies.meetingingestor.model.JobStatus;
import it.devmethodologies.meetingingestor.model.Sentence;
import it.devmethodologies.meetingingestor.model.Transcript;
import it.devmethodologies.meetingingestor.model.TranscriptChannel;
import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import it.devmethodologies.meetingingestor.repository.JobRepository;
import it.devmethodologies.meetingingestor.service.TranscriptSource;

@ExtendWith(MockitoExtension.class)
class MeetingServiceTest {

    @Mock
    private TranscriptSource transcriptSource;

    @Mock
    private JobRepository jobRepository;

    private MeetingService meetingService;

    @BeforeEach
    void setUp() {
        meetingService = new MeetingService(transcriptSource, jobRepository, "test-hubspot-token");
    }

    @Test
    void processMeetingTranscriptFetchesFormatsAndSavesTheTranscript() {
        Transcript transcript = new Transcript("meeting-123", "Product planning", 1730000000000L, List.of(
                new Sentence("Anna", "We approve the plan."),
                new Sentence("Luca", "I will send the notes.")));
        when(transcriptSource.getTranscript("meeting-123")).thenReturn(transcript);
        when(jobRepository.findById("meeting-123")).thenReturn(Optional.empty());

        meetingService.processMeetingTranscript("meeting-123");

        verify(transcriptSource).getTranscript("meeting-123");
        verify(jobRepository).findById("meeting-123");
        ArgumentCaptor<TranscriptionJob> jobCaptor = ArgumentCaptor.forClass(TranscriptionJob.class);
        verify(jobRepository).save(jobCaptor.capture());

        TranscriptionJob savedJob = jobCaptor.getValue();
        assertThat(savedJob.id()).isEqualTo("meeting-123");
        assertThat(savedJob.title()).isEqualTo("Product planning");
        assertThat(savedJob.source()).isEqualTo(TranscriptChannel.FIREFLIES);
        assertThat(savedJob.status()).isEqualTo(JobStatus.DONE);
        assertThat(savedJob.transcript()).isEqualTo("Anna: We approve the plan.\nLuca: I will send the notes.");
        assertThat(savedJob.createdAt()).isNotNull();
        assertThat(savedJob.updatedAt()).isNotNull();
    }

    @Test
    void processMeetingTranscriptUsesFallbackTitleWhenTranscriptTitleIsBlank() {
        Transcript transcript = new Transcript("meeting-456", "  ", null,
                List.of(new Sentence("Anna", "Hello.")));
        when(transcriptSource.getTranscript("meeting-456")).thenReturn(transcript);
        when(jobRepository.findById("meeting-456")).thenReturn(Optional.empty());

        meetingService.processMeetingTranscript("meeting-456");

        ArgumentCaptor<TranscriptionJob> jobCaptor = ArgumentCaptor.forClass(TranscriptionJob.class);
        verify(jobRepository).save(jobCaptor.capture());
        assertThat(jobCaptor.getValue().title()).isEqualTo("Fireflies meeting meeting-456");
    }

    @Test
    void processMeetingTranscriptUsesFallbackTitleWhenTranscriptTitleIsNull() {
        Transcript transcript = new Transcript("meeting-789", null, null, List.of());
        when(transcriptSource.getTranscript("meeting-789")).thenReturn(transcript);
        when(jobRepository.findById("meeting-789")).thenReturn(Optional.empty());

        meetingService.processMeetingTranscript("meeting-789");

        ArgumentCaptor<TranscriptionJob> jobCaptor = ArgumentCaptor.forClass(TranscriptionJob.class);
        verify(jobRepository).save(jobCaptor.capture());
        assertThat(jobCaptor.getValue().title()).isEqualTo("Fireflies meeting meeting-789");
    }

    @Test
    void processMeetingTranscriptDoesNotSaveAnAlreadyStoredMeeting() {
        Transcript transcript = new Transcript("meeting-123", "Product planning", null, List.of());
        when(transcriptSource.getTranscript("meeting-123")).thenReturn(transcript);
        when(jobRepository.findById("meeting-123"))
                .thenReturn(Optional.of(TranscriptionJob.fromFireflies("meeting-123", "Product planning", "Existing")));

        meetingService.processMeetingTranscript("meeting-123");

        verify(jobRepository).findById("meeting-123");
        verify(jobRepository, never()).save(any(TranscriptionJob.class));
    }

    @Test
    void processMeetingTranscriptPropagatesTranscriptSourceFailures() {
        IllegalStateException sourceFailure = new IllegalStateException("Fireflies unavailable");
        when(transcriptSource.getTranscript("meeting-123")).thenThrow(sourceFailure);

        assertThatThrownBy(() -> meetingService.processMeetingTranscript("meeting-123"))
                .isSameAs(sourceFailure);

        verify(jobRepository, never()).findById(anyString());
        verify(jobRepository, never()).save(any(TranscriptionJob.class));
    }

    @Test
    void processMeetingTranscriptContinuesWhenRepositoryLookupFails() {
        when(transcriptSource.getTranscript("meeting-123"))
                .thenReturn(new Transcript("meeting-123", "Product planning", null, List.of()));
        when(jobRepository.findById("meeting-123")).thenThrow(new IllegalStateException("Database unavailable"));

        assertThatCode(() -> meetingService.processMeetingTranscript("meeting-123"))
                .doesNotThrowAnyException();

        verify(jobRepository, never()).save(any(TranscriptionJob.class));
    }

    @Test
    void processMeetingTranscriptContinuesWhenSavingFails() {
        when(transcriptSource.getTranscript("meeting-123"))
                .thenReturn(new Transcript("meeting-123", "Product planning", null, List.of()));
        when(jobRepository.findById("meeting-123")).thenReturn(Optional.empty());
        doThrow(new IllegalStateException("Database unavailable"))
                .when(jobRepository).save(any(TranscriptionJob.class));

        assertThatCode(() -> meetingService.processMeetingTranscript("meeting-123"))
                .doesNotThrowAnyException();

        verify(jobRepository).save(any(TranscriptionJob.class));
    }
}
