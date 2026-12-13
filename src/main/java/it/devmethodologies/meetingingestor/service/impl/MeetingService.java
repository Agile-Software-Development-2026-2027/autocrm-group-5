package it.devmethodologies.meetingingestor.service.impl;
import java.util.stream.Collectors;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import it.devmethodologies.meetingingestor.model.Transcript;
import it.devmethodologies.meetingingestor.model.TranscriptionJob;
import it.devmethodologies.meetingingestor.repository.JobRepository;
import it.devmethodologies.meetingingestor.service.TranscriptSource;
import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
public class MeetingService {
    private final TranscriptSource transcriptSource;
    private final JobRepository jobRepository;

    public MeetingService(TranscriptSource transcriptSource, JobRepository jobRepository)
    {
        this.transcriptSource = transcriptSource;
        this.jobRepository = jobRepository;
    }

    @Async
    public void processMeetingTranscript(String meetingId) {


        Transcript transcript = transcriptSource.getTranscript(meetingId);
        log.info("Received Fireflies transcript for meeting {}", meetingId);


        String formattedText = transcript.sentences().stream()
                .map(s -> s.speakerName() + ": " + s.text())
                .collect(Collectors.joining("\n"));
        //Store Transcript to H2
        storeTranscript(transcript, formattedText);

    }

    
    private void storeTranscript(Transcript transcript, String formattedText) {
        try {
            if (jobRepository.findById(transcript.id()).isPresent()) {
                log.info("Fireflies meeting {} is already stored, not storing it again", transcript.id());
                return;
            }
            String title = (transcript.title() == null || transcript.title().isBlank())
                    ? "Fireflies meeting " + transcript.id()
                    : transcript.title();
            jobRepository.save(TranscriptionJob.fromFireflies(transcript.id(), title, formattedText));
        } catch (RuntimeException e) {
            log.error("Could not store Fireflies meeting {}", transcript.id(), e);
        }
    }
}