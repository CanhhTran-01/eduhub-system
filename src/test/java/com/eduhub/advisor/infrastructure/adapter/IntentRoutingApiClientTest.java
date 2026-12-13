package com.eduhub.advisor.infrastructure.adapter;

import static org.assertj.core.api.Assertions.*;

import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ModelUsage;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.shared.exception.ErrorCode;
import java.time.Duration;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.reactive.MockClientHttpRequest;
import org.springframework.web.reactive.function.client.ClientRequest;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.ExchangeStrategies;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class IntentRoutingApiClientTest {
    private static final Duration TEST_TIMEOUT = Duration.ofSeconds(3);
    private static final String SYSTEM_PROMPT = "Chọn nhánh xử lý học vụ.";
    private static final String QUESTION_CONTEXT = "{\"question\":\"Hỏi về GPA\"}";
    private static final int OUTPUT_TOKENS = 512;

    private final JsonMapper mapper = JsonMapper.builder().build();
    private final AiAdvisorProperties properties = new AiAdvisorProperties();
    private final AtomicReference<ClientRequest> capturedRequest = new AtomicReference<>();
    private final AtomicReference<JsonNode> capturedBody = new AtomicReference<>();

    @Test
    void deepSeekSendsTheRoutingKeyAsBearerAndStreamsOnlyVisibleOutput() {
        properties.setRoutingApiKey("deepseek-test");
        var client = clientRespondingWith(
                responseWithEvents(
                        """
                {"type":"response.output_text.delta","delta":"{\\"action\\":"}
                """,
                        """
                {"type":"response.reasoning_text.delta","delta":"Nội dung nội bộ"}
                """,
                        """
                {"type":"response.output_text.delta","delta":"\\"OUT_OF_SCOPE\\"}"}
                """,
                        """
                {"type":"response.completed","response":{"usage":{"input_tokens":21,"output_tokens":9}}}
                """));

        var chunks = client.stream(
                        client.requireRoutingModel(), SYSTEM_PROMPT, QUESTION_CONTEXT, schema(), OUTPUT_TOKENS)
                .collectList()
                .block(TEST_TIMEOUT);

        assertThat(capturedRequest.get().url()).hasToString("https://api.deepseek.com/responses");
        assertThat(capturedRequest.get().headers().getFirst(HttpHeaders.AUTHORIZATION))
                .isEqualTo("Bearer deepseek-test");
        assertThat(capturedRequest.get().headers().getFirst("x-goog-api-key")).isNull();
        var request = capturedBody.get();
        assertThat(request.path("model").asString()).isEqualTo("deepseek-flash");
        assertThat(request.path("instructions").asString()).isEqualTo(SYSTEM_PROMPT);
        assertThat(request.path("input").asString()).isEqualTo(QUESTION_CONTEXT);
        assertThat(request.at("/reasoning/effort").asString()).isEqualTo("none");
        assertThat(request.at("/text/format/type").asString()).isEqualTo("json_schema");
        assertThat(request.at("/text/format/schema")).isEqualTo(schema());
        assertThat(request.path("max_output_tokens").asInt()).isEqualTo(OUTPUT_TOKENS);
        assertThat(chunks)
                .containsExactly(
                        new IntentRoutingApiClient.RoutingChunk("{\"action\":", null, false),
                        new IntentRoutingApiClient.RoutingChunk("\"OUT_OF_SCOPE\"}", null, false),
                        new IntentRoutingApiClient.RoutingChunk("", new ModelUsage(21, 9, null, null), true));
    }

    @Test
    void geminiSendsTheRoutingKeyInItsHeaderAndReturnsTextAndUsage() {
        properties.setRoutingModel("gemini/gemini-2.5-flash-lite");
        properties.setRoutingApiKey("gemini-test");
        var client = clientRespondingWith(
                responseWithEvents(
                        """
                {"candidates":[{"content":{"parts":[{"text":"Nội dung nội bộ","thought":true},{"text":"{\\"action\\":"}]}}]}
                """,
                        """
                {"candidates":[{"content":{"parts":[{"text":"\\"OUT_OF_SCOPE\\"}"}]},"finishReason":"STOP"}],
                 "usageMetadata":{"promptTokenCount":31,"candidatesTokenCount":8,"thoughtsTokenCount":2}}
                """));
        var originalSchema = schema();

        var chunks = client.stream(
                        client.requireRoutingModel(), SYSTEM_PROMPT, QUESTION_CONTEXT, originalSchema, OUTPUT_TOKENS)
                .collectList()
                .block(TEST_TIMEOUT);

        assertThat(capturedRequest.get().url())
                .hasToString(
                        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:streamGenerateContent?alt=sse");
        assertThat(capturedRequest.get().headers().getFirst("x-goog-api-key")).isEqualTo("gemini-test");
        assertThat(capturedRequest.get().headers().getFirst(HttpHeaders.AUTHORIZATION))
                .isNull();
        var request = capturedBody.get();
        assertThat(request.at("/systemInstruction/parts/0/text").asString()).isEqualTo(SYSTEM_PROMPT);
        assertThat(request.at("/contents/0/parts/0/text").asString()).isEqualTo(QUESTION_CONTEXT);
        assertThat(request.at("/generationConfig/maxOutputTokens").asInt()).isEqualTo(OUTPUT_TOKENS);
        var sentSchema = request.at("/generationConfig/responseJsonSchema");
        assertThat(sentSchema.path("propertyOrdering")).isEqualTo(originalSchema.path("required"));
        assertThat(sentSchema
                        .at("/properties/routing/anyOf/0/properties/action/enum/0")
                        .asString())
                .isEqualTo("OUT_OF_SCOPE");
        assertThat(sentSchema.at("/properties/routing/anyOf/0/propertyOrdering"))
                .isEqualTo(originalSchema.at("/properties/routing/oneOf/0/required"));
        assertThat(sentSchema.at("/properties/openingMessage/maxLength").isMissingNode())
                .isTrue();
        assertThat(originalSchema.at("/properties/openingMessage/maxLength").asInt())
                .isEqualTo(160);
        assertThat(chunks)
                .containsExactly(
                        new IntentRoutingApiClient.RoutingChunk("{\"action\":", null, false),
                        new IntentRoutingApiClient.RoutingChunk(
                                "\"OUT_OF_SCOPE\"}", new ModelUsage(31, 10, null, null), true));
    }

    @Test
    void rejectsAMissingKeyForTheSelectedProviderBeforeCallingTheApi() {
        properties.setRoutingModel("gemini/gemini-2.5-flash-lite");
        var client = clientRespondingWith(responseWithEvents());

        assertThatThrownBy(() -> client.stream(
                        client.requireRoutingModel(), SYSTEM_PROMPT, QUESTION_CONTEXT, schema(), OUTPUT_TOKENS))
                .isInstanceOf(AiAssistantConfigurationException.class)
                .hasMessageContaining("AI_ROUTING_API_KEY");
        assertThat(capturedRequest.get()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"lfm3:1.7b", "ollama/lfm3", "gemini/", "gemini/model/other"})
    void rejectsRoutingModelSelectorsOutsideTheSupportedFormat(String configuredModel) {
        properties.setRoutingModel(configuredModel);
        var client = clientRespondingWith(responseWithEvents());

        assertThatThrownBy(client::requireRoutingModel)
                .isInstanceOf(AiAssistantConfigurationException.class)
                .hasMessageContaining("AI_ROUTING_MODEL");
        assertThat(capturedRequest.get()).isNull();
    }

    @Test
    void mapsProviderHttpErrorsWithoutReturningTheProviderBody() {
        properties.setRoutingApiKey("deepseek-test");
        var client = clientRespondingWith(ClientResponse.create(HttpStatus.TOO_MANY_REQUESTS)
                .body("TEST_PROVIDER_BODY")
                .build());

        assertThatThrownBy(() -> client.stream(
                                client.requireRoutingModel(), SYSTEM_PROMPT, QUESTION_CONTEXT, schema(), OUTPUT_TOKENS)
                        .collectList()
                        .block(TEST_TIMEOUT))
                .isInstanceOfSatisfying(AiAssistantException.class, failure -> {
                    assertThat(failure.getErrorCode()).isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE);
                    assertThat(failure.getMessage()).doesNotContain("TEST_PROVIDER_BODY");
                });
    }

    private IntentRoutingApiClient clientRespondingWith(ClientResponse response) {
        var webClient = WebClient.builder()
                .exchangeFunction(request -> {
                    capturedRequest.set(request);
                    var httpRequest = new MockClientHttpRequest(request.method(), request.url());
                    return request.writeTo(httpRequest, ExchangeStrategies.withDefaults())
                            .then(Mono.defer(httpRequest::getBodyAsString))
                            .map(body -> {
                                capturedBody.set(mapper.readTree(body));
                                return response;
                            });
                })
                .build();
        return new IntentRoutingApiClient(webClient, mapper, properties);
    }

    private ClientResponse responseWithEvents(String... events) {
        String body = Arrays.stream(events)
                .map(event -> "data: " + mapper.readTree(event).toString() + "\n\n")
                .collect(Collectors.joining());
        return ClientResponse.create(HttpStatus.OK)
                .header(HttpHeaders.CONTENT_TYPE, MediaType.TEXT_EVENT_STREAM_VALUE)
                .body(body)
                .build();
    }

    private ObjectNode schema() {
        return mapper.readValue(
                """
                {"type":"object","properties":{
                  "openingMessage":{"type":"string","maxLength":160},
                  "routing":{"oneOf":[{"type":"object","properties":{
                    "action":{"type":"string","enum":["OUT_OF_SCOPE"]},
                    "outOfScopeMessage":{"type":"string","minLength":1,"maxLength":280}},
                    "required":["action","outOfScopeMessage"],"additionalProperties":false}]},
                  "handoffMessage":{"type":"string","maxLength":160}
                },"required":["openingMessage","routing","handoffMessage"],"additionalProperties":false}
                """,
                ObjectNode.class);
    }
}
