package it.devmethodologies.meetingingestor.service.impl;

import java.net.http.HttpClient;
import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import it.devmethodologies.meetingingestor.service.TranscriptionEngine;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
public class RemoteTranscriptionEngineService implements TranscriptionEngine {
    private final RestClient restClient;
    private final String baseUrl;

    @Autowired
    public RemoteTranscriptionEngineService(
            @Value("${transcription.service.url}") String baseUrl,
            @Value("${transcription.service.apiKey}") String apiKey) {
        this.baseUrl = baseUrl;
        this.restClient = buildRestClient(baseUrl, apiKey);
    }

    // used by tests to inject a mocked RestClient
    public RemoteTranscriptionEngineService(RestClient restClient) {
        this.baseUrl = "(injected RestClient)";
        this.restClient = restClient;
    }

    private static RestClient buildRestClient(String baseUrl, String apiKey) {
        HttpClient httpClient = HttpClient.newBuilder()
                // uvicorn only supports HTTP_1_1, HTTP_2 is experimental
                // https://uvicorn.dev/concepts/http2/
                .version(HttpClient.Version.HTTP_1_1)
                .build();

        return RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Transcription-API-Key", apiKey)
                .requestFactory(new JdkClientHttpRequestFactory(httpClient))
                .build();
    }

    @Override
    public String transcribe(Path audioFile, String language) {
        log.info("Sending transcription request: file={}, language={}",
                audioFile.getFileName(), language);

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new FileSystemResource(audioFile));
        if (language != null) {
            body.add("language", language);
        }

        TranscriptionResponse response;
        try {
            response = restClient.post()
                    .uri("/api/v1/transcriptions")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(body)
                    .retrieve()
                    .body(TranscriptionResponse.class);
        } catch (RestClientResponseException e) {
            String diagnosis = switch (e.getStatusCode().value()) {
                case 401, 403 -> "Check that the backend and Python service use the same API key.";
                case 404 -> "Check the transcription service URL and endpoint path.";
                case 413 -> "The Python service rejected the audio file as too large.";
                case 500, 503 -> "Check the Python service logs for a transcription or model error.";
                default -> "Check the Python service logs for details.";
            };
            log.error("TRANSCRIPTION SERVICE HTTP ERROR: status={}, file={}. {}",
                    e.getStatusCode().value(), audioFile.getFileName(), diagnosis);
            log.debug("Error response body: {}", e.getResponseBodyAsString());
            throw e;
        } catch (ResourceAccessException e) {
            log.error(
                    "TRANSCRIPTION SERVICE CONNECTION ERROR: could not reach {}/api/v1/transcriptions for file={}. "
                            + "Check that the Python service is running and transcription.service.url is correct.",
                    baseUrl, audioFile.getFileName(), e);
            throw e;
        } catch (RuntimeException e) {
            log.error("Transcription request failed for file={}",
                    audioFile.getFileName(), e);
            throw e;
        }

        if (response == null || response.text() == null) {
            log.error("TRANSCRIPTION SERVICE RESPONSE ERROR: response is empty or has no 'text' field, file={}",
                    audioFile.getFileName());
            throw new IllegalStateException("Invalid response from transcription service");
        }

        log.info("Transcription received: file={}, chars={}",
                audioFile.getFileName(), response.text().length());
        return response.text();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TranscriptionResponse(String text) {
    }
}
