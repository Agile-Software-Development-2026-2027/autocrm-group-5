package it.devmethodologies.meetingingestor.controller;

import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.Mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import it.devmethodologies.meetingingestor.service.impl.MeetingService;
import tools.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
class FirefliesWebhookControllerTest {

    private static final String SIGNING_SECRET = "test-signing-secret";

    @Mock
    private MeetingService meetingService;

    private FirefliesWebhookController controller;

    @BeforeEach
    void setUp() {
        controller = new FirefliesWebhookController(meetingService, new ObjectMapper(), SIGNING_SECRET);
    }

    @Test
    void testEndpointStartsProcessingAndReturnsAccepted() {
        ResponseEntity<String> response = controller.test("meeting-123");

        assertEquals(202, response.getStatusCode().value());
        assertEquals("Elaborazione avviata per il meeting meeting-123", response.getBody());
        verify(meetingService).processMeetingTranscript("meeting-123");
    }

    @Test
    void validSignatureProcessesMeetingAndReturnsOk() throws Exception {
        byte[] body = "{\"meeting_id\":\"meeting-123\"}".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(body, signatureFor(body));

        assertEquals(200, response.getStatusCode().value());
        verify(meetingService).processMeetingTranscript("meeting-123");
    }

    @Test
    void validSignatureWithSha256PrefixAndUppercaseHexIsAccepted() throws Exception {
        byte[] body = "{\"meeting_id\":\"meeting-456\"}".getBytes(StandardCharsets.UTF_8);
        String signature = "SHA256=" + signatureFor(body).toUpperCase();

        ResponseEntity<Void> response = controller.receive(body, signature);

        assertEquals(200, response.getStatusCode().value());
        verify(meetingService).processMeetingTranscript("meeting-456");
    }

    @Test
    void emptyBodyReturnsBadRequest() {
        ResponseEntity<Void> response = controller.receive(new byte[0], "not-a-signature");

        assertEquals(400, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    @Test
    void missingSignatureReturnsUnauthorized() {
        byte[] body = "{\"meeting_id\":\"meeting-123\"}".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(body, null);

        assertEquals(401, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    @Test
    void invalidSignatureReturnsUnauthorized() {
        byte[] body = "{\"meeting_id\":\"meeting-123\"}".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(body, "sha256=invalid");

        assertEquals(401, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    @Test
    void signatureForDifferentBodyReturnsUnauthorized() throws Exception {
        byte[] originalBody = "{\"meeting_id\":\"meeting-123\"}".getBytes(StandardCharsets.UTF_8);
        byte[] modifiedBody = "{\"meeting_id\":\"meeting-456\"}".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(modifiedBody, signatureFor(originalBody));

        assertEquals(401, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    @Test
    void correctlySignedMalformedJsonReturnsBadRequest() throws Exception {
        byte[] body = "{not-json".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(body, signatureFor(body));

        assertEquals(400, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    @Test
    void missingMeetingIdReturnsBadRequest() throws Exception {
        assertBadRequestWithoutProcessing("{}");
    }

    @Test
    void blankMeetingIdReturnsBadRequest() throws Exception {
        assertBadRequestWithoutProcessing("{\"meeting_id\":\"   \"}");
    }

    @Test
    void nonTextMeetingIdReturnsBadRequest() throws Exception {
        assertBadRequestWithoutProcessing("{\"meeting_id\":123}");
    }

    @Test
    void blankSigningSecretIsRejected() {
        assertThrows(IllegalStateException.class,
                () -> new FirefliesWebhookController(meetingService, new ObjectMapper(), "  "));
    }

    private void assertBadRequestWithoutProcessing(String json) throws Exception {
        byte[] body = json.getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive(body, signatureFor(body));

        assertEquals(400, response.getStatusCode().value());
        verify(meetingService, never()).processMeetingTranscript(anyString());
    }

    private String signatureFor(byte[] body) throws Exception {
        Mac hmac = Mac.getInstance("HmacSHA256");
        hmac.init(new SecretKeySpec(SIGNING_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(hmac.doFinal(body));
    }
}
