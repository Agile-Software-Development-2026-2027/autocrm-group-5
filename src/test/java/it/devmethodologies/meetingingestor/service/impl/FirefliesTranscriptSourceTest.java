package it.devmethodologies.meetingingestor.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import it.devmethodologies.meetingingestor.model.Transcript;

class FirefliesTranscriptSourceTest {

    private static final String API_URL = "https://api.fireflies.ai/graphql";
    private static final String API_KEY = "test-fireflies-key";

    private MockRestServiceServer server;
    private RestClient restClient;
    private FirefliesTranscriptSource source;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        restClient = builder.build();
        source = new FirefliesTranscriptSource(restClient, API_KEY);
    }

    @Test
    void getTranscriptSendsAuthenticatedGraphQlRequestAndMapsTheTranscript() {
        String responseBody = """
                {
                  "data": {
                    "transcript": {
                      "id": "meeting-123",
                      "title": "Product planning",
                      "date": 1730000000000,
                      "sentences": [
                        {"speaker_name": "Anna", "text": "We approve the plan."},
                        {"speaker_name": "Luca", "text": "I will send the notes."}
                      ]
                    }
                  }
                }
                """;

        server.expect(requestTo(API_URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer " + API_KEY))
                .andExpect(content().string(containsString("query Transcript")))
                .andExpect(content().string(containsString("\"transcriptId\":\"meeting-123\"")))
                .andRespond(withSuccess(responseBody, MediaType.APPLICATION_JSON));

        Transcript transcript = source.getTranscript("meeting-123");

        assertThat(transcript.id()).isEqualTo("meeting-123");
        assertThat(transcript.title()).isEqualTo("Product planning");
        assertThat(transcript.date()).isEqualTo(1730000000000L);
        assertThat(transcript.sentences()).hasSize(2);
        assertThat(transcript.sentences().get(0).speakerName()).isEqualTo("Anna");
        assertThat(transcript.sentences().get(0).text()).isEqualTo("We approve the plan.");
        assertThat(transcript.sentences().get(1).speakerName()).isEqualTo("Luca");
        server.verify();
    }

    @Test
    void nullMeetingIdIsRejectedBeforeSendingARequest() {
        assertThatThrownBy(() -> source.getTranscript(null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ID del meeting Fireflies");
    }

    @Test
    void blankMeetingIdIsRejectedBeforeSendingARequest() {
        assertThatThrownBy(() -> source.getTranscript("   "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ID del meeting Fireflies");
    }

    @Test
    void missingApiKeyIsRejectedBeforeSendingARequest() {
        FirefliesTranscriptSource sourceWithoutKey = new FirefliesTranscriptSource(
                restClient, "  ");

        assertThatThrownBy(() -> sourceWithoutKey.getTranscript("meeting-123"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("FIREFLIES_API_KEY");
    }

    @Test
    void emptyResponseBodyIsReported() {
        server.expect(requestTo(API_URL))
                .andRespond(withSuccess("", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> source.getTranscript("meeting-123"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("risposta vuota per il meeting meeting-123");
        server.verify();
    }

    @Test
    void graphQlErrorsAreReportedWithTheirMessages() {
        server.expect(requestTo(API_URL))
                .andRespond(withSuccess("""
                        {"data": null, "errors": [{"message": "Transcript not found"}]}
                        """, MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> source.getTranscript("missing-meeting"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Errore Fireflies per il meeting missing-meeting: [Transcript not found]");
        server.verify();
    }

    @Test
    void absentTranscriptIsReported() {
        server.expect(requestTo(API_URL))
                .andRespond(withSuccess("{\"data\":{\"transcript\":null}}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> source.getTranscript("missing-meeting"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Fireflies non ha trovato la trascrizione per il meeting missing-meeting");
        server.verify();
    }

    @Test
    void nullDataIsReportedAsTranscriptNotFound() {
        server.expect(requestTo(API_URL))
                .andRespond(withSuccess("{\"data\":null,\"errors\":[]}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> source.getTranscript("missing-meeting"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Fireflies non ha trovato la trascrizione per il meeting missing-meeting");
        server.verify();
    }

    @Test
    void httpClientErrorsArePropagated() {
        server.expect(requestTo(API_URL))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThatThrownBy(() -> source.getTranscript("meeting-123"))
                .isInstanceOf(HttpClientErrorException.Unauthorized.class);
        server.verify();
    }
}
