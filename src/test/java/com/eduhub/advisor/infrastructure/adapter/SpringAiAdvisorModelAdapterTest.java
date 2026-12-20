package com.eduhub.advisor.infrastructure.adapter;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.eduhub.academic.api.dto.request.GpaGoalRequest.CourseGradeConditionRequest;
import com.eduhub.academic.api.dto.response.AdvisorAcademicProfileResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.academic.domain.enums.CourseGradeComparison;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisScope;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisStatus;
import com.eduhub.advisor.api.dto.response.AdvisorChatConfigResponse.ChatModelResponse;
import com.eduhub.advisor.api.dto.response.AdvisorEventResponse;
import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort.ChatRoutingDecision;
import com.eduhub.advisor.application.port.AiAdvisorModelPort.ConversationExchange;
import com.eduhub.advisor.application.service.*;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ModelUsage;
import com.eduhub.advisor.application.service.AdvisorToolService;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.advisor.application.service.ChatHistoryService;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.enums.AdvisorRequestState;
import com.eduhub.advisor.infrastructure.adapter.IntentRoutingApiClient.Provider;
import com.eduhub.advisor.infrastructure.adapter.IntentRoutingApiClient.RoutingChunk;
import com.eduhub.advisor.infrastructure.adapter.IntentRoutingApiClient.RoutingModel;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import com.eduhub.enrollment.domain.enums.MinimumExamScoreStatus;
import com.eduhub.shared.exception.ErrorCode;
import java.math.BigDecimal;
import java.net.SocketTimeoutException;
import java.time.*;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.*;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.metadata.DefaultUsage;
import org.springframework.ai.chat.model.*;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.ollama.OllamaChatModel;
import org.springframework.ai.ollama.api.OllamaApi;
import org.springframework.ai.ollama.api.OllamaChatOptions;
import org.springframework.ai.ollama.api.ThinkOption.ThinkBoolean;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.reactive.MockClientHttpRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.ExchangeStrategies;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class SpringAiAdvisorModelAdapterTest {
    private static final String TASK_SUMMARY = "Xử lý yêu cầu học vụ hiện tại.";
    private static final RoutingModel ROUTING_MODEL = new RoutingModel(Provider.DEEPSEEK, "deepseek-flash");

    ChatModel model = mock(ChatModel.class);
    ToolCallback configuredDefaultTool = mock(ToolCallback.class);
    OllamaChatOptions configuredModelOptions;
    OllamaChatModelCatalog modelCatalog = mock(OllamaChatModelCatalog.class);
    IntentRoutingApiClient intentRoutingApiClient = mock(IntentRoutingApiClient.class);
    AdvisorToolService tools = mock(AdvisorToolService.class);
    AiAdvisorProperties properties = new AiAdvisorProperties();
    AiRagProperties ragProperties = new AiRagProperties();
    LinkedBlockingQueue<AdvisorEventResponse> previewFrames = new LinkedBlockingQueue<>();
    LinkedBlockingQueue<AdvisorEventResponse> intentPreviewFrames = new LinkedBlockingQueue<>();
    LinkedBlockingQueue<AdvisorEventResponse> intentClassifiedFrames = new LinkedBlockingQueue<>();
    AiTokenCounter counter = mock(AiTokenCounter.class);
    Clock clock = Clock.fixed(Instant.parse("2026-11-25T17:00:00Z"), ZoneId.of("Asia/Ho_Chi_Minh"));
    AdvisorChatExecution execution;
    SpringAiAdvisorModelAdapter adapter;
    List<String> eventNames = new ArrayList<>();
    List<AdvisorEventResponse> events = new ArrayList<>();

    @BeforeEach
    void prepare() {
        properties.getPrompts().setIntentRouter("Chọn nhánh xử lý theo câu hỏi và lịch sử.");
        properties
                .getPrompts()
                .setAcademicAgent("Chỉ dùng dữ liệu công cụ và trả văn bản có trích dẫn trong nội dung.");
        properties.getPrompts().setKnowledgeAnswerer("Trả lời từ các đoạn quy chế đã cấp.");
        when(configuredDefaultTool.getToolDefinition())
                .thenReturn(ToolDefinition.builder()
                        .name("configuredDefaultTool")
                        .description("Công cụ mặc định để kiểm tra phạm vi callback của từng lượt.")
                        .inputSchema("{}")
                        .build());
        configuredModelOptions = OllamaChatOptions.builder()
                .model("qwen3:8b")
                .temperature(0.7)
                .maxTokens(4096)
                .numCtx(16384)
                .format("json")
                .toolCallbacks(List.of(configuredDefaultTool))
                .build();
        when(model.getOptions()).thenReturn(configuredModelOptions);
        when(modelCatalog.findChatModel(properties.getDefaultChatModel()))
                .thenReturn(Optional.of(new ChatModelResponse(properties.getDefaultChatModel(), true)));
        when(intentRoutingApiClient.requireRoutingModel()).thenReturn(ROUTING_MODEL);
        execution = new AdvisorChatExecution(
                UUID.randomUUID(),
                7L,
                Jwt.withTokenValue("test")
                        .header("alg", "HS256")
                        .subject("student")
                        .build(),
                "GPA?",
                new ChatHistoryService.ConversationContext(null, null, List.of()),
                "qwen3:4b",
                true,
                properties,
                counter,
                clock);
        execution.connect(
                (name, event) -> {
                    if ("text.preview".equals(name)) {
                        previewFrames.add(event);
                        return;
                    }
                    if ("agent.intent_preview".equals(name)) {
                        intentPreviewFrames.add(event);
                        return;
                    }
                    if ("agent.intent_classified".equals(name)) intentClassifiedFrames.add(event);
                    eventNames.add(name);
                    events.add(event);
                },
                () -> {});
        adapter = createAdapter(model, JsonMapper.builder().findAndAddModules().build());
    }

    private SpringAiAdvisorModelAdapter createAdapter(ChatModel chatModel, JsonMapper objectMapper) {
        var modelContext = new AdvisorModelContext(objectMapper);
        return new SpringAiAdvisorModelAdapter(
                chatModel,
                objectMapper,
                properties,
                modelContext,
                new AdvisorIntentRouter(objectMapper, properties, intentRoutingApiClient, modelContext, ragProperties),
                new AdvisorToolExecution(tools, new AdvisorToolArguments(objectMapper), modelContext, objectMapper),
                new AdvisorWhatIfCommentator(chatModel, properties, modelCatalog, modelContext, ragProperties),
                ragProperties);
    }

    private void streamResponses(ChatResponse firstResponse, ChatResponse... subsequentResponses) {
        var modelStream = when(model.stream(any(Prompt.class)))
                .thenReturn(Mono.justOrEmpty(firstResponse).flux());
        for (var response : subsequentResponses) modelStream.thenReturn(Flux.just(response));
    }

    private void streamRoutingResponse(ChatResponse response) {
        when(intentRoutingApiClient.stream(any(), anyString(), anyString(), any(), anyInt()))
                .thenReturn(
                        Flux.just(routingText(response.getResult().getOutput().getText()), routingFinished()));
    }

    private static RoutingChunk routingText(String text) {
        return new RoutingChunk(text, null, false);
    }

    private static RoutingChunk routingFinished() {
        return new RoutingChunk("", null, true);
    }

    @Test
    void classifiesWithTheConfiguredRoutingModelWhenThePreviewIsMissing() {
        streamRoutingResponse(
                new ChatResponse(
                        List.of(
                                new Generation(
                                        new AssistantMessage(
                                                """
                {"openingMessage":"","routing":{"action":"RUN_AGENT","taskSummary":"  Recalculate the minimum exam score for A+.  "},"handoffMessage":""}
                """)))));
        var history = List.of(new ConversationExchange("Cần bao nhiêu điểm để đạt A?", "Bạn đã nhập TP1 và TP2."));

        var decision = adapter.classify(execution, history);

        assertThat(decision.action()).isEqualTo(AdvisorChatAction.RUN_AGENT);
        assertThat(decision.taskSummary()).isEqualTo("Recalculate the minimum exam score for A+.");
        assertThat(decision.searchQuery()).isNull();
        var questionContext = ArgumentCaptor.forClass(String.class);
        var schema = ArgumentCaptor.forClass(ObjectNode.class);
        var outputTokens = ArgumentCaptor.forClass(Integer.class);
        verify(intentRoutingApiClient).stream(
                eq(ROUTING_MODEL),
                eq(properties.requireIntentRouterPrompt()),
                questionContext.capture(),
                schema.capture(),
                outputTokens.capture());
        assertThat(schema.getValue().toString())
                .contains("RAG_ONLY", "RUN_AGENT", "HYBRID", "ASK_CLARIFICATION", "OUT_OF_SCOPE");
        assertThat(outputTokens.getValue()).isLessThan(execution.getMaximumOutputTokens());
        verifyNoInteractions(model);
        assertThat(questionContext.getValue())
                .contains(
                        "GPA?",
                        "Cần bao nhiêu điểm để đạt A?",
                        "\"currentDate\":\"2026-11-26\"",
                        "\"timeZone\":\"Asia/Ho_Chi_Minh\"");
        assertThat(execution.getStatus().reservedTokens()).isEqualTo(512 + outputTokens.getValue());
        assertThat(previewFrames).isEmpty();
        assertThat(intentPreviewFrames).isEmpty();
        assertThat(eventNames).containsExactly("agent.intent_classified");
        verifyNoInteractions(tools);
    }

    @Test
    void streamsTheOpeningAndHandoffOnOppositeSidesOfClassification() throws Exception {
        String searchQuery = "Quy chế ".repeat(150);
        var modelChunks = Sinks.many().unicast().<RoutingChunk>onBackpressureBuffer();
        when(intentRoutingApiClient.stream(any(), anyString(), anyString(), any(), anyInt()))
                .thenReturn(modelChunks.asFlux());
        var decision = CompletableFuture.supplyAsync(() -> adapter.classify(execution, List.of()));
        try {
            modelChunks.emitNext(
                    routingText("{\"openingMessage\":\"Mình sẽ xem đi\\u1"), Sinks.EmitFailureHandler.FAIL_FAST);
            var preview = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(preview).isNotNull();
            assertThat(preview.data())
                    .isEqualTo(Map.of("displayMessage", "Mình sẽ xem", "text", "Mình sẽ xem", "replace", false));
            assertThat(decision).isNotDone();

            modelChunks.emitNext(routingText("EC1u kiện cho sv@"), Sinks.EmitFailureHandler.FAIL_FAST);
            var nextPreview = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(nextPreview).isNotNull();
            assertThat(nextPreview.data())
                    .isEqualTo(Map.of(
                            "displayMessage", "Mình sẽ xem điều kiện cho", "text", " điều kiện cho", "replace", false));

            modelChunks.emitNext(routingText("example.edu.vn.\""), Sinks.EmitFailureHandler.FAIL_FAST);
            var finalPreview = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(finalPreview).isNotNull();
            assertThat(finalPreview.data())
                    .isEqualTo(Map.of(
                            "displayMessage",
                            "Mình sẽ xem điều kiện cho [đã ẩn email].",
                            "text",
                            " [đã ẩn email].",
                            "replace",
                            false));
            assertThat(decision).isNotDone();
            modelChunks.emitNext(
                    routingText((",\"routing\":{\"action\":\"HYBRID\",\"searchQuery\":\"%s\","
                                    + "\"taskSummary\":\"Check prerequisites.\"")
                            .formatted(searchQuery)),
                    Sinks.EmitFailureHandler.FAIL_FAST);
            assertThat(intentClassifiedFrames.poll(100, TimeUnit.MILLISECONDS)).isNull();

            modelChunks.emitNext(
                    routingText("},\"handoffMessage\":\"Mình sẽ xem dữ"), Sinks.EmitFailureHandler.FAIL_FAST);
            var classified = intentClassifiedFrames.poll(3, TimeUnit.SECONDS);
            var handoff = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(classified).isNotNull();
            assertThat(handoff).isNotNull();
            assertThat(classified.sequence())
                    .isGreaterThan(finalPreview.sequence())
                    .isLessThan(handoff.sequence());
            assertThat(handoff.data())
                    .isEqualTo(Map.of("displayMessage", "Mình sẽ xem", "text", "Mình sẽ xem", "replace", false));
            assertThat(decision).isNotDone();

            modelChunks.emitNext(routingText(" liệu.\"}"), Sinks.EmitFailureHandler.FAIL_FAST);
            var lastHandoff = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(lastHandoff).isNotNull();
            assertThat(lastHandoff.data())
                    .isEqualTo(Map.of("displayMessage", "Mình sẽ xem dữ liệu.", "text", " dữ liệu.", "replace", false));
        } finally {
            modelChunks.tryEmitNext(routingFinished());
            modelChunks.tryEmitComplete();
        }
        var routing = decision.get(3, TimeUnit.SECONDS);
        assertThat(routing.taskSummary()).isEqualTo("Check prerequisites.");
        assertThat(routing.searchQuery()).isEqualTo(searchQuery.trim());
        execution.publishIntentClassified(routing.action());
        assertThat(eventNames).containsExactly("agent.intent_classified");
        assertThat(intentPreviewFrames).isEmpty();
        assertThat(previewFrames).isEmpty();
        verify(intentRoutingApiClient).stream(any(), anyString(), anyString(), any(), anyInt());
        verifyNoInteractions(model);
    }

    @Test
    void waitsForTheActionWhenTheIntentPreviewArrivesFirst() throws Exception {
        var modelChunks = Sinks.many().unicast().<RoutingChunk>onBackpressureBuffer();
        when(intentRoutingApiClient.stream(any(), anyString(), anyString(), any(), anyInt()))
                .thenReturn(modelChunks.asFlux());
        var decision = CompletableFuture.supplyAsync(() -> adapter.classify(execution, List.of()));
        try {
            modelChunks.emitNext(
                    routingText("{\"displayMessage\":\"Mình sẽ tìm quy chế học vụ.\",\"action\":\"RAG_"),
                    Sinks.EmitFailureHandler.FAIL_FAST);
            assertThat(intentPreviewFrames.poll(100, TimeUnit.MILLISECONDS)).isNull();

            modelChunks.emitNext(routingText("ONLY\""), Sinks.EmitFailureHandler.FAIL_FAST);
            var preview = intentPreviewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(preview).isNotNull();
            assertThat(preview.data())
                    .isEqualTo(Map.of(
                            "displayMessage", "Mình sẽ tìm quy chế học vụ.",
                            "text", "Mình sẽ tìm quy chế học vụ.",
                            "replace", false));
            assertThat(decision).isNotDone();
            modelChunks.emitNext(
                    routingText(",\"searchQuery\":\"Quy chế học vụ\"}"), Sinks.EmitFailureHandler.FAIL_FAST);
        } finally {
            modelChunks.tryEmitNext(routingFinished());
            modelChunks.tryEmitComplete();
        }
        assertThat(decision.get(3, TimeUnit.SECONDS).action()).isEqualTo(AdvisorChatAction.RAG_ONLY);
        assertThat(intentPreviewFrames).isEmpty();
    }

    @Test
    void streamsTheOutOfScopeReplyBeforeTheRoutingJsonIsComplete() throws Exception {
        var modelChunks = Sinks.many().unicast().<RoutingChunk>onBackpressureBuffer();
        when(intentRoutingApiClient.stream(any(), anyString(), anyString(), any(), anyInt()))
                .thenReturn(modelChunks.asFlux());
        var decision = CompletableFuture.supplyAsync(() -> adapter.classify(execution, List.of()));
        String replyOpening = "Chuyện này nằm ngoài phạm vi học vụ, bạn có thể hỏi về các câu lạc bộ";
        try {
            modelChunks.emitNext(
                    routingText("{\"openingMessage\":\"\",\"routing\":{\"action\":\"OUT_OF_SCOPE\","
                            + "\"outOfScopeMessage\":\"" + replyOpening + " th"),
                    Sinks.EmitFailureHandler.FAIL_FAST);
            var firstPreview = previewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(firstPreview).isNotNull();
            assertThat(firstPreview.data()).isEqualTo(Map.of("text", replyOpening, "replace", false));
            assertThat(decision).isNotDone();

            modelChunks.emitNext(routingText("ể thao của trường qua sv@exam"), Sinks.EmitFailureHandler.FAIL_FAST);
            var nextPreview = previewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(nextPreview).isNotNull();
            assertThat(nextPreview.data()).isEqualTo(Map.of("text", " thể thao của trường qua", "replace", false));
            assertThat(decision).isNotDone();

            modelChunks.emitNext(
                    routingText("ple.edu.vn.\"},\"handoffMessage\":\"\"}"), Sinks.EmitFailureHandler.FAIL_FAST);
            var lastPreview = previewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(lastPreview).isNotNull();
            assertThat(lastPreview.data()).isEqualTo(Map.of("text", " [đã ẩn email].", "replace", false));
            assertThat(decision).isNotDone();
        } finally {
            modelChunks.tryEmitNext(routingFinished());
            modelChunks.tryEmitComplete();
        }
        assertThat(decision.get(3, TimeUnit.SECONDS))
                .isEqualTo(new ChatRoutingDecision(
                        AdvisorChatAction.OUT_OF_SCOPE,
                        null,
                        null,
                        replyOpening + " thể thao của trường qua [đã ẩn email]."));
        assertThat(intentPreviewFrames).isEmpty();
        assertThat(intentClassifiedFrames).isEmpty();
        verifyNoInteractions(model, tools);
        verify(intentRoutingApiClient).stream(any(), anyString(), anyString(), any(), anyInt());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"action\":\"RUN_AGENT\",\"taskSummary\":\"Xem GPA\",\"extra\":{\"displayMessage\":\"Nội dung nội bộ.\"}}",
                "{\"extra\":{\"action\":\"RUN_AGENT\",\"displayMessage\":\"Nội dung nội bộ.\"},\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":\"Mình hỗ trợ về học vụ.\"}",
                "{\"displayMessage\":\"Nội dung nội bộ.\",\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":\"Mình hỗ trợ về học vụ.\"}",
                "{\"action\":\"OUT_OF_SCOPE\",\"displayMessage\":\"Nội dung nội bộ.\",\"outOfScopeMessage\":\"Mình hỗ trợ về học vụ.\"}",
                "{\"action\":\"ASK_CLARIFICATION\",\"displayMessage\":\"Nội dung nội bộ.\"}",
                "{\"routing\":{\"action\":\"RUN_AGENT\",\"openingMessage\":\"Nội dung nội bộ.\"}}",
                "{\"routing\":{\"action\":\"RUN_AGENT\",\"outOfScopeMessage\":\"Nội dung nội bộ.\"}}",
                "{\"openingMessage\":\"\",\"routing\":{\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":\"Mình hỗ trợ về học vụ.\"},\"handoffMessage\":\"Nội dung nội bộ.\"}"
            })
    void doesNotPublishTextFromFieldsOutsideTheSelectedRoute(String routingJson) {
        streamRoutingResponse(textResponse(routingJson));
        adapter.classify(execution, List.of());
        assertThat(intentPreviewFrames).isEmpty();
        assertThat(previewFrames)
                .allSatisfy(frame -> assertThat(frame.toString()).doesNotContain("Nội dung nội bộ."));
    }

    @Test
    void rejectsAnInvalidRoutingConfigurationBeforeCallingEitherModel() {
        when(intentRoutingApiClient.requireRoutingModel())
                .thenThrow(new AiAssistantConfigurationException("AI_ROUTING_MODEL không hợp lệ"));

        assertThatThrownBy(() -> adapter.classify(execution, List.of()))
                .isInstanceOfSatisfying(AiAssistantException.class, failure -> assertThat(failure.getErrorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        verifyNoInteractions(model);
        verify(intentRoutingApiClient, never()).stream(any(), anyString(), anyString(), any(), anyInt());
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "```json{TEST_PROVIDER_TEXT} ``` | INVALID_JSON | null",
                "[] | EXPECTED_JSON_OBJECT | null",
                "{\"taskSummary\":\"TEST_PROVIDER_TEXT\"} | MISSING_REQUIRED_FIELD | action",
                "{\"action\":3} | INVALID_FIELD_TYPE | action",
                "{\"action\":\"OUT_OF_SCOPE\",\"action\":\"OUT_OF_SCOPE\"} | INVALID_JSON | null",
                "{\"action\":\"OUT_OF_SCOPE\"} {} | INVALID_JSON | null",
                "{\"routing\":{\"action\":\"OUT_OF_SCOPE\"}} | MISSING_REQUIRED_FIELD | outOfScopeMessage",
                "{\"routing\":{\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":42}} | INVALID_FIELD_TYPE | outOfScopeMessage",
                "{\"routing\":{\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":\"  \"}} | INVALID_REPLY_TEXT | outOfScopeMessage",
                "{\"routing\":{\"action\":\"OUT_OF_SCOPE\",\"outOfScopeMessage\":\"<TEST_PROVIDER_TEXT>\"}} | INVALID_REPLY_TEXT | outOfScopeMessage",
                "{\"action\":\"TEST_PROVIDER_TEXT\"} | UNKNOWN_ACTION | action"
            })
    void logsRoutingRejectionWithoutExposingModelText(
            String invalidRoutingJson, String rejectionReason, String fieldName) {
        streamRoutingResponse(new ChatResponse(List.of(new Generation(new AssistantMessage(invalidRoutingJson)))));
        var observedExecution = spy(execution);
        var adapterLogger = (Logger) LoggerFactory.getLogger(SpringAiAdvisorModelAdapter.class);
        var diagnosticLogs = new ListAppender<ILoggingEvent>();
        diagnosticLogs.start();
        adapterLogger.addAppender(diagnosticLogs);

        try {
            assertThatThrownBy(() -> adapter.classify(observedExecution, List.of()))
                    .isInstanceOfSatisfying(AiAssistantException.class, failure -> assertThat(failure.getErrorCode())
                            .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        } finally {
            adapterLogger.detachAppender(diagnosticLogs);
            diagnosticLogs.stop();
        }
        assertThat(diagnosticLogs.list)
                .filteredOn(event -> event.getLevel() == Level.WARN)
                .singleElement()
                .satisfies(event -> {
                    assertThat(event.getFormattedMessage())
                            .contains(
                                    "requestId=" + execution.getRequestId(),
                                    "model=" + ROUTING_MODEL.modelId(),
                                    "reason=" + rejectionReason,
                                    "field=" + fieldName)
                            .doesNotContain(invalidRoutingJson, "TEST_PROVIDER_TEXT");
                    assertThat(event.getThrowableProxy()).isNull();
                });
        verify(observedExecution).finishIntentClassification(false);
        assertThat(previewFrames).isEmpty();
        verifyNoInteractions(tools);
    }

    @ParameterizedTest
    @EnumSource(value = AdvisorChatAction.class, mode = EnumSource.Mode.EXCLUDE, names = "OUT_OF_SCOPE")
    void routesUsingTheActionWhenItsOptionalTextIsMissing(AdvisorChatAction action) {
        streamRoutingResponse(textResponse(
                """
                {"action":"%s","unrelatedField":true}
                """.formatted(action)));

        var decision = adapter.classify(execution, List.of());

        assertThat(decision)
                .isEqualTo(
                        switch (action) {
                            case RUN_AGENT -> new ChatRoutingDecision(action, execution.getQuestion(), null, null);
                            case RAG_ONLY -> new ChatRoutingDecision(action, null, execution.getQuestion(), null);
                            case HYBRID -> new ChatRoutingDecision(
                                    action, execution.getQuestion(), execution.getQuestion(), null);
                            case ASK_CLARIFICATION -> new ChatRoutingDecision(
                                    action,
                                    null,
                                    null,
                                    "Tôi chưa rõ ý định của bạn, bạn có thể đặt câu hỏi rõ hơn cho tôi được không ?");
                            case OUT_OF_SCOPE -> throw new AssertionError("OUT_OF_SCOPE yêu cầu lời đáp");
                        });
    }

    @Test
    void hybridSuppliesPassagesToAgentAndExecutesItsSelectedExamTool() {
        var passages = List.of(new KnowledgePassage("K21", 21L, "Quy chế", null, null, "Làm tròn điểm tổng kết."));
        when(tools.solveExamScore(execution, new BigDecimal("8"), new BigDecimal("9"), "A+", true))
                .thenReturn(MinimumExamScoreResponse.builder()
                        .status(MinimumExamScoreStatus.SOLVED)
                        .build());
        streamRoutingResponse(
                textResponse(
                        """
                        {"action":"HYBRID","taskSummary":"Tính điểm thi tối thiểu để đạt A+","searchQuery":"Quy chế làm tròn điểm tổng kết"}
                        """));
        streamResponses(
                responseWithTool(
                        "exam",
                        "solveExamScore",
                        "{\"componentScore1\":8,\"componentScore2\":9,\"targetGradeLetter\":\"A+\",\"resetInputs\":true}"),
                textResponse("Điểm tổng kết được làm tròn theo quy chế. [K21]"));

        var routing = adapter.classify(execution, List.of());
        assertThat(routing)
                .isEqualTo(new ChatRoutingDecision(
                        AdvisorChatAction.HYBRID,
                        "Tính điểm thi tối thiểu để đạt A+",
                        "Quy chế làm tròn điểm tổng kết",
                        null));
        assertThat(adapter.answerWithToolsAndKnowledge(execution, List.of(), routing.taskSummary(), passages))
                .isEqualTo("Điểm tổng kết được làm tròn theo quy chế. [K21]");
        verify(tools).solveExamScore(execution, new BigDecimal("8"), new BigDecimal("9"), "A+", true);
        verifyNoMoreInteractions(tools);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        var initialAgentPrompt = prompts.getAllValues().getFirst();
        assertThat(initialAgentPrompt.getSystemMessage().getText())
                .startsWith(properties.requireAcademicAgentPrompt() + "\n");
        var context = JsonMapper.builder()
                .build()
                .readTree(initialAgentPrompt.getUserMessage().getText());
        assertThat(context.at("/knowledgePassages/0/referenceCode").asString()).isEqualTo("K21");
        assertThat(context.path("taskSummary").asString()).isEqualTo(routing.taskSummary());
        assertThat(eventNames).containsSubsequence("tool.started", "tool.completed");
    }

    @Test
    void acceptsLongTaskSummaryWithARecognizedAction() {
        String longSummary = ("Tính GPA tích lũy. ".repeat(50)).stripTrailing();
        streamRoutingResponse(
                textResponse("""
                {"action":"RUN_AGENT","taskSummary":"%s"}
                """
                        .formatted(longSummary)));

        var decision = adapter.classify(execution, List.of());

        assertThat(longSummary).hasSizeGreaterThan(800);
        assertThat(decision).isEqualTo(new ChatRoutingDecision(AdvisorChatAction.RUN_AGENT, longSummary, null, null));
    }

    @Test
    void routesFromTheOriginalQuestionWhenTheSummaryAddsScoresFromExamples() {
        streamRoutingResponse(
                textResponse(
                        """
                {"action":"RUN_AGENT","taskSummary":"Calculate the exam score with TP1=8 and TP2=9."}
                """));
        var history = List.of(new ConversationExchange("Tôi cần lên kế hoạch GPA kỳ này.", "Bạn muốn đạt GPA 3,2."));

        var decision = adapter.classify(execution, history);

        assertThat(decision)
                .isEqualTo(new ChatRoutingDecision(AdvisorChatAction.RUN_AGENT, execution.getQuestion(), null, null));
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "Bạn cần gì? (Ví dụ về GPA?) | Bạn cần gì? (Ví dụ về GPA?)",
                "<b>Bạn muốn hỏi phần nào?</b> | Tôi chưa rõ ý định của bạn, bạn có thể đặt câu hỏi rõ hơn cho tôi được không ?"
            })
    void keepsClarificationUsableWithoutRejectingTheAction(String modelQuestion, String expectedQuestion) {
        streamRoutingResponse(textResponse(
                """
                {"action":"ASK_CLARIFICATION","clarifyingQuestion":"%s"}
                """
                        .formatted(modelQuestion)));

        var decision = adapter.classify(execution, List.of());

        assertThat(decision.directReplyText()).isEqualTo(expectedQuestion);
    }

    @ParameterizedTest
    @ValueSource(strings = {"Bạn có biết Messi không?", "“Bạn có biết… Messi không?”"})
    void usesDefaultClarificationWhenTheModelRepeatsTheUserQuestion(String modelQuestion) {
        var observedExecution = spy(execution);
        doReturn("bạn có biết messi không").when(observedExecution).getQuestion();
        streamRoutingResponse(textResponse(
                """
                {"action":"ASK_CLARIFICATION","clarifyingQuestion":"%s"}
                """
                        .formatted(modelQuestion)));

        var decision = adapter.classify(observedExecution, List.of());

        assertThat(decision.action()).isEqualTo(AdvisorChatAction.ASK_CLARIFICATION);
        assertThat(decision.directReplyText())
                .isEqualTo("Tôi chưa rõ ý định của bạn, bạn có thể đặt câu hỏi rõ hơn cho tôi được không ?");
    }

    @Test
    void passesTheLatestClarificationAndShortFollowUpToTheRouter() {
        var followUpExecution = spy(execution);
        doReturn("điểm trung bình học kỳ đi").when(followUpExecution).getQuestion();
        var history = List.of(new ConversationExchange(
                "Em muốn hỏi cách tính điểm.",
                "Bạn muốn biết cách tính điểm trung bình học kỳ hay điểm trung bình tích lũy?",
                true));
        streamRoutingResponse(
                textResponse(
                        """
                {"action":"RAG_ONLY","searchQuery":"Cách tính điểm trung bình học kỳ"}
                """));

        var decision = adapter.classify(followUpExecution, history);

        var questionContext = ArgumentCaptor.forClass(String.class);
        verify(intentRoutingApiClient).stream(any(), anyString(), questionContext.capture(), any(), anyInt());
        var context = JsonMapper.builder().build().readTree(questionContext.getValue());
        assertThat(context.path("question").asString()).isEqualTo("điểm trung bình học kỳ đi");
        assertThat(context.at("/history/0/clarification").asBoolean()).isTrue();
        assertThat(context.at("/history/0/assistantReply").asString())
                .isEqualTo(history.getLast().assistantReply());
        assertThat(decision)
                .isEqualTo(new ChatRoutingDecision(
                        AdvisorChatAction.RAG_ONLY, null, "Cách tính điểm trung bình học kỳ", null));
    }

    @Test
    void replacesAClarificationRepeatedFromTheMostRecentExchange() {
        var history = List.of(new ConversationExchange("Em muốn hỏi quy chế.", "Bạn muốn hỏi quy chế nào?", true));
        streamRoutingResponse(
                textResponse(
                        """
                {"action":"ASK_CLARIFICATION","clarifyingQuestion":"Bạn muốn hỏi… quy chế nào?"}
                """));

        var decision = adapter.classify(execution, history);

        assertThat(decision.action()).isEqualTo(AdvisorChatAction.ASK_CLARIFICATION);
        assertThat(decision.directReplyText())
                .isEqualTo(
                        "Bạn có thể nêu rõ nội dung muốn tra cứu hoặc việc muốn mình thực hiện trong một câu không?");
    }

    @Test
    void rejectsARoutingStreamThatEndsWithoutSuccessfulCompletion() {
        when(intentRoutingApiClient.stream(any(), anyString(), anyString(), any(), anyInt()))
                .thenReturn(Flux.just(routingText("{\"action\":\"OUT_OF_SCOPE\"}")));

        assertThatThrownBy(() -> adapter.classify(execution, List.of()))
                .isInstanceOfSatisfying(AiAssistantException.class, failure -> assertThat(failure.getErrorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        verifyNoInteractions(tools, model);
    }

    @Test
    void knowledgeAnswerReceivesOnlyRetrievedPassagesAndOffersNoTools() {
        streamResponses(new ChatResponse(List.of(new Generation(new AssistantMessage("Theo quy chế [K21].")))));
        var passages = List.of(new KnowledgePassage("K21", 21L, "Quy chế", null, null, "Cách tính GPA"));

        assertThat(adapter.answerFromKnowledge(execution, "Cách tính GPA tích lũy", passages))
                .isEqualTo("Theo quy chế [K21].");

        var prompt = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompt.capture());
        assertThat(prompt.getValue().getSystemMessage().getText())
                .isEqualTo(properties.requireKnowledgeAnswererPrompt());
        var options = (OllamaChatOptions) prompt.getValue().getOptions();
        assertThat(options.getModel()).isEqualTo(execution.getChatModel());
        assertThat(options.getToolCallbacks()).isEmpty();
        assertThat(options.getFormat()).isNull();
        assertThat(prompt.getValue().getUserMessage().getText())
                .contains(
                        "K21",
                        "Cách tính GPA tích lũy",
                        "\"currentDate\":\"2026-11-26\"",
                        "\"timeZone\":\"Asia/Ho_Chi_Minh\"");
        assertThat(previewFrames).isNotEmpty().allSatisfy(frame -> assertThat(frame.toString())
                .doesNotContain("[K21]"));
        verifyNoInteractions(tools);
    }

    @Test
    void chatUsesTheSelectedModelAndThinkingAndPreservesTheConfiguredContextWindow() {
        streamResponses(finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompts.capture());
        assertThat(prompts.getValue().getSystemMessage().getText())
                .startsWith(properties.requireAcademicAgentPrompt() + "\n");
        assertThat(prompts.getValue().getUserMessage().getText())
                .contains("\"currentDate\":\"2026-11-26\"", "\"timeZone\":\"Asia/Ho_Chi_Minh\"");
        assertThat(prompts.getValue().getOptions())
                .isInstanceOf(OllamaChatOptions.class)
                .isNotSameAs(configuredModelOptions);
        var requestOptions = (OllamaChatOptions) prompts.getValue().getOptions();
        assertThat(requestOptions.getModel()).isEqualTo("qwen3:4b");
        assertThat(requestOptions.getThinkOption()).isEqualTo(ThinkBoolean.ENABLED);
        assertThat(requestOptions.getNumCtx()).isEqualTo(configuredModelOptions.getNumCtx());
        assertThat(requestOptions.getTemperature()).isEqualTo(0.0);
        assertThat(requestOptions.getMaxTokens()).isEqualTo(properties.getMaximumOutputTokens());
        assertThat(requestOptions.getToolCallbacks()).hasSize(7).doesNotContain(configuredDefaultTool);
        assertThat(configuredModelOptions.getTemperature()).isEqualTo(0.7);
        assertThat(configuredModelOptions.getMaxTokens()).isEqualTo(4096);
        assertThat(configuredModelOptions.getToolCallbacks()).containsExactly(configuredDefaultTool);
    }

    @ParameterizedTest
    @ValueSource(strings = {"Giải thích chưa có nguồn.", ""})
    void hybridWithoutSourcesOffersAcademicToolsAndSuppressesTheExplanationPreview(String modelAnswer) {
        streamResponses(textResponse(modelAnswer));

        assertThat(adapter.answerWithToolsAndKnowledge(execution, List.of(), TASK_SUMMARY, List.of()))
                .isEqualTo(modelAnswer);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompts.capture());
        assertThat(((OllamaChatOptions) prompts.getValue().getOptions()).getToolCallbacks())
                .extracting(callback -> callback.getToolDefinition().name())
                .contains("getAcademicProfile");
        assertThat(previewFrames).isEmpty();
    }

    @Test
    void acceptsPlainTextOnTheFirstCallAndStillOffersTheKnowledgeTool() {
        String answerText = "Theo quy chế [K21], cần đăng ký học lại.";
        streamResponses(new ChatResponse(List.of(new Generation(new AssistantMessage(answerText)))));

        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY)).isEqualTo(answerText);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompts.capture());
        var toolRoundOptions = (OllamaChatOptions) prompts.getValue().getOptions();
        assertThat(toolRoundOptions.getToolCallbacks())
                .extracting(callback -> callback.getToolDefinition().name())
                .contains("searchAcademicKnowledge");
        assertThat(toolRoundOptions.getFormat()).isNull();

        assertThat(configuredModelOptions.getFormat()).isEqualTo("json");
        assertThat(execution.getStatus().modelCalls()).isEqualTo(1);
        verifyNoInteractions(tools);
    }

    @Test
    void streamsAgentProseWithoutExposingCitationMarkersSplitAcrossModelChunks() {
        when(model.stream(any(Prompt.class)))
                .thenReturn(Flux.just(
                        textResponse("Theo quy chế "),
                        textResponse("["),
                        textResponse("K21"),
                        textResponse("], cần đăng ký "),
                        textResponse("học lại.")));

        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isEqualTo("Theo quy chế [K21], cần đăng ký học lại.");

        assertThat(previewFrames)
                .extracting(AdvisorEventResponse::data)
                .containsExactly(
                        Map.of("text", "Theo quy chế ", "replace", false),
                        Map.of("text", "Theo quy chế, cần đăng ký ", "replace", true),
                        Map.of("text", "học ", "replace", false),
                        Map.of("text", "lại.", "replace", false));
    }

    @Test
    void nonOllamaOptionsAreRejectedBeforeCallingTheModel() {
        when(model.getOptions()).thenReturn(ChatOptions.builder().build());

        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AiAssistantConfigurationException.class)
                .hasMessageContaining("OllamaChatOptions");

        verify(model, never()).stream(any(Prompt.class));
        verifyNoInteractions(tools);
        assertThat(execution.getStatus().modelCalls()).isZero();
    }

    @Test
    void missingModelResponseBecomesAnAiServiceErrorWithoutExecutingTools() {
        streamResponses((ChatResponse) null);

        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOfSatisfying(AiAssistantException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
        assertThat(execution.getStatus().modelCalls()).isEqualTo(1);
        assertThat(execution.getStatus().toolCalls()).isZero();
    }

    @Test
    void missingKnowledgeQueryIsRejectedAfterFrameworkNormalizesNullArguments() {
        // Spring AI chuẩn hóa arguments null thành {}; tool tra cứu vẫn phải từ chối vì thiếu query.
        var observedExecution = spy(execution);
        streamResponses(responseWithTool("k1", "searchAcademicKnowledge", null), finalResponse());

        assertThat(adapter.answer(observedExecution, List.of(), TASK_SUMMARY)).isEqualTo("Đã tra cứu.");

        verifyNoInteractions(tools);
        verify(observedExecution, never()).recordToolCallStarted(anyString());
        assertThat(eventNames).isEmpty();
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        var toolResponses = prompts.getAllValues().getLast().getInstructions().stream()
                .filter(ToolResponseMessage.class::isInstance)
                .map(ToolResponseMessage.class::cast)
                .flatMap(message -> message.getResponses().stream())
                .toList();
        assertThat(toolResponses).hasSize(1);
        assertThat(toolResponses.getFirst().responseData()).contains("\"code\":1001");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" "})
    void missingToolCallIdUsesTheSameGeneratedTraceIdForStartedAndCompletedEvents(String providerToolCallId) {
        streamResponses(responseWithTool(providerToolCallId, "getAcademicProfile", "{}"), finalResponse());

        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY)).isEqualTo("Đã tra cứu.");

        verify(tools).getAcademicProfile(execution);
        assertThat(eventNames).containsExactly("tool.started", "tool.completed", "agent.synthesizing");
        String startedToolCallId = (String) ((Map<?, ?>) events.getFirst().data()).get("toolCallId");
        String completedToolCallId = (String) ((Map<?, ?>) events.get(1).data()).get("toolCallId");
        assertThatCode(() -> UUID.fromString(startedToolCallId)).doesNotThrowAnyException();
        assertThat(completedToolCallId).isEqualTo(startedToolCallId);
    }

    @Test
    void cloudRoutingHandsOffToOllamaAndPreservesTheAssistantToolCallOnTheNextRound() {
        String ollamaUrl = "http://ollama.test";
        String openingMessage = "Bạn muốn biết tình hình học tập hiện tại.";
        String handoffMessage = "Mình sẽ xem kết quả học tập của bạn.";
        var requestBodies = new ArrayList<JsonNode>();
        var mapper = JsonMapper.builder().findAndAddModules().build();
        var routerReply = mapper.createObjectNode().put("openingMessage", openingMessage);
        routerReply.putObject("routing").put("action", "RUN_AGENT").put("taskSummary", TASK_SUMMARY);
        routerReply.put("handoffMessage", handoffMessage);
        streamRoutingResponse(textResponse(routerReply.toString()));
        var modelReplies = new ArrayDeque<>(
                List.of(
                        """
                {"model":"qwen3:4b","done":false,"message":{"role":"assistant","content":"","thinking":"Phân tích "}}
                {"model":"qwen3:4b","done":false,"message":{"role":"assistant","content":"","thinking":"hồ sơ."}}
                {"model":"qwen3:4b","done":false,"message":{"role":"assistant","content":"",
                 "tool_calls":[{"function":{"name":"getAcademicProfile","arguments":{}}}]}}
                {"model":"qwen3:4b","done":true,"done_reason":"stop","message":{"role":"assistant","content":""}}
                """,
                        """
                {"model":"qwen3:4b","done":false,"message":{"role":"assistant","content":"Đã "}}
                {"model":"qwen3:4b","done":true,"done_reason":"stop","message":{"role":"assistant","content":"tra cứu.","thinking":"PRIVATE_REASONING"}}
                """));
        var webClient = WebClient.builder().exchangeFunction(request -> {
            assertThat(request.url().toString()).isEqualTo(ollamaUrl + "/api/chat");
            var mockRequest = new MockClientHttpRequest(request.method(), request.url());
            return request.writeTo(mockRequest, ExchangeStrategies.withDefaults())
                    .then(Mono.defer(mockRequest::getBodyAsString))
                    .map(body -> {
                        requestBodies.add(mapper.readTree(body));
                        return ClientResponse.create(HttpStatus.OK)
                                .header("Content-Type", MediaType.APPLICATION_NDJSON_VALUE)
                                .body(modelReplies.removeFirst())
                                .build();
                    });
        });
        var ollamaModel = spy(OllamaChatModel.builder()
                .ollamaApi(OllamaApi.builder()
                        .baseUrl(ollamaUrl)
                        .webClientBuilder(webClient)
                        .build())
                .options(configuredModelOptions)
                .build());
        var ollamaAdapter = createAdapter(ollamaModel, mapper);

        var routing = ollamaAdapter.classify(execution, List.of());
        assertThat(routing.action()).isEqualTo(AdvisorChatAction.RUN_AGENT);
        var previews = List.copyOf(intentPreviewFrames);
        assertThat(previews)
                .extracting(AdvisorEventResponse::data)
                .containsExactly(
                        Map.of("displayMessage", openingMessage, "text", openingMessage, "replace", false),
                        Map.of("displayMessage", handoffMessage, "text", handoffMessage, "replace", false));
        assertThat(intentClassifiedFrames).singleElement().satisfies(classified -> assertThat(classified.sequence())
                .isGreaterThan(previews.getFirst().sequence())
                .isLessThan(previews.getLast().sequence()));
        assertThat(ollamaAdapter.answer(execution, List.of(), routing.taskSummary()))
                .isEqualTo("Đã tra cứu.");
        verify(tools).getAcademicProfile(execution);
        assertThat(requestBodies).hasSize(2).allSatisfy(body -> {
            assertThat(body.path("stream").asBoolean()).isTrue();
            assertThat(body.path("options").path("num_ctx").asInt()).isEqualTo(16384);
        });
        var routingSchema = ArgumentCaptor.forClass(ObjectNode.class);
        verify(intentRoutingApiClient).stream(any(), anyString(), anyString(), routingSchema.capture(), anyInt());
        var routingFormat = routingSchema.getValue();
        var outerFields = new ArrayList<String>();
        routingFormat.path("required").forEach(field -> outerFields.add(field.asString()));
        assertThat(outerFields).containsExactly("openingMessage", "routing", "handoffMessage");
        assertThat(routingFormat
                        .path("properties")
                        .path("openingMessage")
                        .path("maxLength")
                        .asInt())
                .isEqualTo(160);
        assertThat(routingFormat
                        .path("properties")
                        .path("handoffMessage")
                        .path("maxLength")
                        .asInt())
                .isEqualTo(160);
        var routingBranches = routingFormat.path("properties").path("routing").path("oneOf");
        var requiredFieldsByAction = Map.of(
                "RUN_AGENT", Set.of("action", "taskSummary"),
                "HYBRID", Set.of("action", "taskSummary", "searchQuery"),
                "RAG_ONLY", Set.of("action", "searchQuery"),
                "ASK_CLARIFICATION", Set.of("action", "clarifyingQuestion"),
                "OUT_OF_SCOPE", Set.of("action", "outOfScopeMessage"));
        var maximumCharactersByField =
                Map.of("taskSummary", 800, "searchQuery", 2000, "clarifyingQuestion", 500, "outOfScopeMessage", 280);
        assertThat(routingBranches.isArray()).isTrue();
        assertThat(routingBranches.size()).isEqualTo(requiredFieldsByAction.size());
        var actions = new HashSet<String>();
        for (var branch : routingBranches) {
            var actionEnum = branch.path("properties").path("action").path("enum");
            assertThat(actionEnum.size()).isEqualTo(1);
            String action = actionEnum.path(0).asString();
            actions.add(action);
            assertThat(branch.path("additionalProperties").asBoolean(true)).isFalse();
            var requiredFields = new ArrayList<String>();
            branch.path("required").forEach(field -> requiredFields.add(field.asString()));
            assertThat(requiredFields).containsExactlyInAnyOrderElementsOf(requiredFieldsByAction.get(action));
            assertThat(branch.path("properties").size()).isEqualTo(requiredFields.size());
            for (String field : requiredFields) {
                var fieldSchema = branch.path("properties").path(field);
                assertThat(fieldSchema.path("type").asString()).isEqualTo("string");
                if (maximumCharactersByField.containsKey(field))
                    assertThat(fieldSchema.path("maxLength").asInt()).isEqualTo(maximumCharactersByField.get(field));
            }
        }
        assertThat(actions).isEqualTo(requiredFieldsByAction.keySet());
        assertThat(requestBodies).allSatisfy(body -> {
            assertThat(body.path("model").asString()).isEqualTo(execution.getChatModel());
            assertThat(body.path("think").asBoolean()).isTrue();
            assertThat(body.path("format").isMissingNode()).isTrue();
        });
        var firstAgentRequest = requestBodies.getFirst();
        assertThat(firstAgentRequest.path("tools").size()).isPositive();
        assertThat(mapper.readTree(firstAgentRequest
                                .path("messages")
                                .path(1)
                                .path("content")
                                .asString())
                        .path("taskSummary")
                        .asString())
                .isEqualTo(TASK_SUMMARY);
        var secondRoundMessages = requestBodies.getLast().path("messages");
        assertThat(secondRoundMessages
                        .path(2)
                        .path("tool_calls")
                        .path(0)
                        .path("function")
                        .path("name")
                        .asString())
                .isEqualTo("getAcademicProfile");
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(ollamaModel, times(2)).stream(prompts.capture());
        // Spring AI giữ thinking trong metadata, OllamaApi chỉ gửi content và tool call của AssistantMessage.
        var assistantMetadata =
                prompts.getAllValues().getLast().getInstructions().get(2).getMetadata();
        assertThat(assistantMetadata.get("thinking")).isEqualTo("Phân tích hồ sơ.");
        assertThat(secondRoundMessages.path(3).path("role").asString()).isEqualTo("tool");
        assertThat(eventNames).endsWith("tool.completed", "agent.synthesizing");
    }

    @Test
    void previewsVisibleModelTextBeforeTheOllamaStreamFinishes() throws Exception {
        var modelChunks = Sinks.many().unicast().<ChatResponse>onBackpressureBuffer();
        when(model.stream(any(Prompt.class))).thenReturn(modelChunks.asFlux());
        var answer = CompletableFuture.supplyAsync(() -> adapter.answer(execution, List.of(), TASK_SUMMARY));
        try {
            modelChunks.emitNext(
                    new ChatResponse(List.of(new Generation(new AssistantMessage("Đang tra cứu ")))),
                    Sinks.EmitFailureHandler.FAIL_FAST);
            var preview = previewFrames.poll(3, TimeUnit.SECONDS);
            assertThat(preview).isNotNull();
            assertThat(preview.data()).isEqualTo(Map.of("text", "Đang tra cứu ", "replace", false));
            assertThat(answer).isNotDone();
            modelChunks.emitNext(
                    new ChatResponse(List.of(new Generation(new AssistantMessage("tài liệu.")))),
                    Sinks.EmitFailureHandler.FAIL_FAST);
        } finally {
            modelChunks.tryEmitComplete();
        }
        assertThat(answer.get(3, TimeUnit.SECONDS)).isEqualTo("Đang tra cứu tài liệu.");
    }

    @Test
    void redactsSplitSensitiveTextAndClearsTheDraftBeforeExecutingATool() {
        when(model.stream(any(Prompt.class)))
                .thenReturn(
                        Flux.just(
                                new ChatResponse(List.of(new Generation(new AssistantMessage("Email sv@")))),
                                new ChatResponse(List.of(new Generation(new AssistantMessage("example.edu.vn ")))),
                                responseWithTool("p1", "getAcademicProfile", "{}")),
                        Flux.just(finalResponse()));

        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY)).isEqualTo("Đã tra cứu.");
        verify(tools).getAcademicProfile(execution);
        assertThat(previewFrames)
                .extracting(AdvisorEventResponse::data)
                .containsSubsequence(
                        Map.of("text", "Email ", "replace", false),
                        Map.of("text", "[đã ẩn email] ", "replace", false),
                        Map.of("text", "", "replace", true));
    }

    @Test
    void frameworkKeepsToolCallsAndResultsAcrossMultipleModelCalls() {
        var profileCall = AssistantMessage.builder()
                .content("")
                .toolCalls(List.of(new AssistantMessage.ToolCall("p1", "function", "getAcademicProfile", "{}")))
                .build();
        streamResponses(
                new ChatResponse(List.of(new Generation(profileCall))),
                responseWithTool("k1", "searchAcademicKnowledge", "{\"query\":\"Quy chế học lại?\"}"),
                finalResponse());
        when(tools.searchAcademicKnowledge(execution, "Quy chế học lại?")).thenReturn(List.of());

        var history = List.of(new ConversationExchange("Quy chế học lại?", "Đây là quy chế học lại."));
        var answer = adapter.answer(execution, history, "Tra cứu quy chế cho yêu cầu đang hỏi.");

        assertThat(answer).isEqualTo("Đã tra cứu.");
        verify(tools).getAcademicProfile(execution);
        verify(tools).searchAcademicKnowledge(execution, "Quy chế học lại?");
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(3)).stream(prompts.capture());
        assertThat(prompts.getAllValues().getFirst().getUserMessage().getText())
                .contains(
                        "\"history\"",
                        "\"userQuestion\":\"Quy chế học lại?\"",
                        "\"assistantReply\":\"Đây là quy chế học lại.\"");
        assertThat(prompts.getAllValues().get(1).getInstructions()).contains(profileCall);
        var toolResponses = prompts.getAllValues().get(2).getInstructions().stream()
                .filter(ToolResponseMessage.class::isInstance)
                .map(ToolResponseMessage.class::cast)
                .flatMap(message -> message.getResponses().stream())
                .toList();
        assertThat(toolResponses)
                .extracting(ToolResponseMessage.ToolResponse::id)
                .containsExactly("p1", "k1");
        assertThat(eventNames)
                .containsExactly(
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing",
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing");
    }

    @Test
    void modelCannotSupplyStudentIdentityAsProfileArguments() {
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{\"studentId\":999}"), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"query\":null}",
                "{\"query\":123}",
                "{\"query\":true}",
                "{\"query\":[]}",
                "{\"query\":\" \"}",
                "{\"query\":\"Quy chế\",\"studentId\":999}",
                "[]"
            })
    void invalidKnowledgeArgumentsAreRejectedBeforeMethodBindingAndToolTrace(String arguments) {
        streamResponses(responseWithTool("k1", "searchAcademicKnowledge", arguments), finalResponse());

        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY)).isEqualTo("Đã tra cứu.");

        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
        assertThat(execution.getStatus().toolCalls()).isZero();
    }

    @Test
    void annotatedToolSchemasExposeOnlyBusinessArguments() {
        streamResponses(finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompts.capture());
        var callbacks = ((ToolCallingChatOptions) prompts.getValue().getOptions()).getToolCallbacks();
        assertThat(callbacks)
                .extracting(callback -> callback.getToolDefinition().name())
                .containsExactlyInAnyOrder(
                        "getAcademicProfile",
                        "searchAcademicKnowledge",
                        "solveGpaGoal",
                        "analyzePrerequisiteImpact",
                        "solveExamScore",
                        "getAcademicProgress",
                        "analyzeGraduationGoal");
        var jsonMapper = JsonMapper.builder().build();
        for (var callback : callbacks) {
            var definition = callback.getToolDefinition();
            var schema = jsonMapper.readTree(definition.inputSchema());
            assertThat(definition.inputSchema()).doesNotContain("execution", "principal", "studentId", "userId");
            if (definition.name().equals("getAcademicProfile")
                    || definition.name().equals("getAcademicProgress")) {
                assertThat(schema.get("properties").isEmpty()).isTrue();
            } else if (definition.name().equals("solveGpaGoal")) {
                assertThat(schema.get("properties").size()).isEqualTo(2);
                assertThat(schema.at("/properties/conditionChanges/type").asString())
                        .isEqualTo("array");
                assertThat(schema.at("/properties/resetConditions/type").asString())
                        .isEqualTo("boolean");
            } else if (definition.name().equals("analyzePrerequisiteImpact")) {
                assertThat(schema.get("properties").size()).isEqualTo(2);
                assertThat(schema.at("/properties/courseReferences/type").asString())
                        .isEqualTo("array");
            } else if (definition.name().equals("analyzeGraduationGoal")) {
                assertThat(schema.get("properties").size()).isEqualTo(3);
                assertThat(schema.at("/properties/electiveCourseReferences/type")
                                .asString())
                        .isEqualTo("array");
                assertThat(schema.at("/properties/electiveSelectionConfirmed/type")
                                .asString())
                        .isEqualTo("boolean");
            } else if (definition.name().equals("solveExamScore")) {
                assertThat(schema.get("properties").size()).isEqualTo(4);
                assertThat(schema.get("properties").has("subjectName")).isFalse();
                assertThat(schema.at("/properties/resetInputs/type").asString()).isEqualTo("boolean");
                assertThat(schema.get("required").toString()).doesNotContain("componentScore1", "componentScore2");
            } else {
                assertThat(schema.get("properties").size()).isEqualTo(1);
                assertThat(schema.at("/properties/query/type").asString()).isEqualTo("string");
                assertThat(schema.get("required").get(0).asString()).isEqualTo("query");
            }
        }
    }

    @Test
    void newToolsRunThroughTheSameValidatedCallbacksAndTrace() {
        streamResponses(
                responseWithTool("p1", "getAcademicProgress", "{}"),
                responseWithTool(
                        "g1",
                        "analyzeGraduationGoal",
                        "{\"electiveCourseReferences\":[\"S2\"],\"electiveSelectionConfirmed\":true,\"resetPlan\":false}"),
                finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verify(tools).getAcademicProgress(execution);
        verify(tools).analyzeGraduationGoal(execution, List.of("S2"), true, false);
        assertThat(eventNames)
                .containsExactly(
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing",
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"electiveCourseReferences\":[],\"electiveSelectionConfirmed\":\"true\",\"resetPlan\":false}",
                "{\"electiveCourseReferences\":[],\"electiveSelectionConfirmed\":true,\"resetPlan\":false,\"studentId\":999}",
                "{\"electiveCourseReferences\":[null],\"electiveSelectionConfirmed\":true,\"resetPlan\":false}"
            })
    void graduationToolRejectsForgedIdentityAndNonBooleanConfirmationBeforeExecution(String arguments) {
        streamResponses(responseWithTool("g1", "analyzeGraduationGoal", arguments), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
    }

    @Test
    void annotatedProfileToolKeepsNumericNullAndTimestampValuesInItsJsonResponse() {
        var observedAt = LocalDateTime.of(2026, 11, 27, 10, 0);
        when(tools.getAcademicProfile(execution))
                .thenReturn(new AdvisorAcademicProfileResponse(
                        11L,
                        "Học kỳ hiện tại",
                        new BigDecimal("3.25"),
                        null,
                        60,
                        120,
                        18,
                        new BigDecimal("3.20"),
                        new BigDecimal("3.50"),
                        6,
                        0,
                        true,
                        null,
                        observedAt));
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"), finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        var profileResponse = prompts.getAllValues().getLast().getInstructions().stream()
                .filter(ToolResponseMessage.class::isInstance)
                .map(ToolResponseMessage.class::cast)
                .flatMap(message -> message.getResponses().stream())
                .findFirst()
                .orElseThrow();
        var profileJson = JsonMapper.builder().build().readTree(profileResponse.responseData());
        assertThat(profileJson.isObject()).isTrue();
        assertThat(profileJson.get("cumulativeGpa").isNumber()).isTrue();
        assertThat(profileJson.get("cumulativeGpa").decimalValue()).isEqualByComparingTo("3.25");
        assertThat(profileJson.get("currentSemesterGpa").isNull()).isTrue();
        assertThat(profileJson.get("observedAt").asString()).isEqualTo("2026-11-27T10:00:00");
        verify(tools).getAcademicProfile(execution);
    }

    @ParameterizedTest
    @EnumSource(
            value = ErrorCode.class,
            names = {"UNAUTHENTICATED", "UNAUTHORIZED", "FIRST_LOGIN_REQUIRED"})
    void authorizationFailureFromAnnotatedToolStopsTheAgentWithItsOriginalTraceCode(ErrorCode errorCode) {
        when(tools.getAcademicProfile(execution)).thenThrow(new AiAssistantException(errorCode));
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"));

        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOfSatisfying(AiAssistantException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.UNAUTHENTICATED));

        verify(model).stream(any(Prompt.class));
        assertThat(eventNames).containsExactly("tool.started", "tool.failed");
        assertThat(((Map<?, ?>) events.getLast().data()).get("code")).isEqualTo(errorCode.getCode());
    }

    @Test
    void businessFailureFromAnnotatedToolKeepsItsOriginalCodeAndAllowsTheModelToContinue() {
        var observedExecution = spy(execution);
        when(tools.getAcademicProfile(observedExecution))
                .thenThrow(new AiAssistantException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE));
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"), finalResponse());

        assertThat(adapter.answer(observedExecution, List.of(), TASK_SUMMARY)).isEqualTo("Đã tra cứu.");

        var callOrder = inOrder(observedExecution, tools);
        callOrder.verify(observedExecution).recordToolCallStarted("getAcademicProfile");
        callOrder.verify(tools).getAcademicProfile(observedExecution);
        assertThat(eventNames).containsExactly("tool.started", "tool.failed", "agent.synthesizing");
        assertThat(((Map<?, ?>) events.get(1).data()).get("code"))
                .isEqualTo(ErrorCode.ENROLLMENT_DATA_INCOMPLETE.getCode());
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        assertThat(prompts.getAllValues().getLast().getInstructions().stream()
                        .filter(ToolResponseMessage.class::isInstance)
                        .map(ToolResponseMessage.class::cast)
                        .flatMap(message -> message.getResponses().stream())
                        .findFirst()
                        .orElseThrow()
                        .responseData())
                .contains("\"code\":" + ErrorCode.ENROLLMENT_DATA_INCOMPLETE.getCode());
    }

    @Test
    void unknownToolNeverExecutesAnyBusinessService() {
        streamResponses(responseWithTool("x1", "executeSql", "{}"));
        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AiAssistantException.class);
        verifyNoInteractions(tools);
    }

    @Test
    void repeatedCallsStopBeforeExceedingToolBudget() {
        var observedExecution = spy(execution);
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"));
        assertThatThrownBy(() -> adapter.answer(observedExecution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        verify(tools, times(2)).getAcademicProfile(observedExecution);
        verify(observedExecution, times(2)).recordToolCallStarted("getAcademicProfile");
        verify(model, times(3)).stream(any(Prompt.class));
        assertThat(observedExecution.getStatus().state()).isEqualTo(AdvisorRequestState.LIMIT_REACHED);
        assertThat(eventNames.getLast()).isEqualTo("agent.limit_reached");
    }

    @Test
    void cancellationDuringModelCallDiscardsLateToolCalls() {
        when(model.stream(any(Prompt.class))).thenAnswer(invocation -> {
            execution.cancel("USER_REQUEST");
            return Flux.just(responseWithTool("p1", "getAcademicProfile", "{}"));
        });
        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        verifyNoInteractions(tools);
        assertThat(eventNames).containsExactly("agent.cancelled");
    }

    @Test
    void cancellationDuringAnnotatedToolDiscardsItsLateResponse() {
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"));
        when(tools.getAcademicProfile(execution)).thenAnswer(invocation -> {
            execution.cancel("USER_REQUEST");
            return null;
        });

        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AdvisorExecutionStoppedException.class);

        verify(model).stream(any(Prompt.class));
        assertThat(eventNames).containsExactly("tool.started", "agent.cancelled");
    }

    @Test
    void ollamaThinkingMetadataIsNotParsedOrReturnedAsAnswer() {
        var finalMessage = AssistantMessage.builder()
                .content("Xin chào")
                .properties(Map.of("thinking", "PRIVATE_REASONING"))
                .build();
        streamResponses(new ChatResponse(List.of(new Generation(finalMessage))));
        assertThat(adapter.answer(execution, List.of(), TASK_SUMMARY)).isEqualTo("Xin chào");
    }

    @Test
    void lastModelCallDoesNotAdvertiseFurtherTools() {
        properties.setMaximumModelCalls(2);
        streamResponses(responseWithTool("p1", "getAcademicProfile", "{}"), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        assertThat(prompts.getAllValues()).allSatisfy(prompt -> {
            var requestOptions = (OllamaChatOptions) prompt.getOptions();
            assertThat(requestOptions.getModel()).isEqualTo(execution.getChatModel());
            assertThat(requestOptions.getThinkOption()).isEqualTo(ThinkBoolean.ENABLED);
            assertThat(requestOptions.getFormat()).isNull();
        });
        assertThat(((OllamaChatOptions) prompts.getAllValues().getLast().getOptions()).getToolCallbacks())
                .isEmpty();
        assertThat(configuredModelOptions.getToolCallbacks()).containsExactly(configuredDefaultTool);
    }

    private ChatResponse responseWithTool(String id, String name, String arguments) {
        return new ChatResponse(List.of(new Generation(AssistantMessage.builder()
                .content("")
                .toolCalls(List.of(new AssistantMessage.ToolCall(id, "function", name, arguments)))
                .build())));
    }

    @Test
    void simulationCommentUsesItsOwnPromptWithoutToolsOrConversationHistory() {
        properties.getPrompts().setWhatIfCommentator("Chỉ nhận xét định tính cho popup.");
        properties.setThinkDefault(true);
        when(model.call(any(Prompt.class)))
                .thenReturn(new ChatResponse(List.of(new Generation(
                        new AssistantMessage("Hãy cân nhắc bộ giả định theo kế hoạch học tập của bạn.")))));
        assertThat(adapter.commentOnSimulation("{\"semesterGpa\":3.25}"))
                .isEqualTo("Hãy cân nhắc bộ giả định theo kế hoạch học tập của bạn.");
        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model).call(prompts.capture());
        assertThat(prompts.getValue().getSystemMessage().getText()).isEqualTo("Chỉ nhận xét định tính cho popup.");
        assertThat(prompts.getValue().getOptions())
                .isInstanceOf(OllamaChatOptions.class)
                .isNotSameAs(configuredModelOptions);
        var requestOptions = (OllamaChatOptions) prompts.getValue().getOptions();
        assertThat(requestOptions.getModel()).isEqualTo(properties.getDefaultChatModel());
        assertThat(requestOptions.getThinkOption()).isEqualTo(ThinkBoolean.DISABLED);
        assertThat(requestOptions.getFormat()).isNull();
        assertThat(requestOptions.getTemperature()).isEqualTo(0.0);
        assertThat(requestOptions.getMaxTokens()).isEqualTo(properties.getMaximumOutputTokens());
        assertThat(requestOptions.getToolCallbacks()).isEmpty();
        assertThat(configuredModelOptions.getTemperature()).isEqualTo(0.7);
        assertThat(configuredModelOptions.getMaxTokens()).isEqualTo(4096);
        assertThat(configuredModelOptions.getToolCallbacks()).containsExactly(configuredDefaultTool);
        verifyNoInteractions(tools);
    }

    @ParameterizedTest
    @ValueSource(strings = {"GPA sẽ là 9.99.", "<script>test</script>", "```json\n{}\n```", " "})
    void simulationCommentRejectsUnverifiedNumbersOrMarkup(String comment) {
        properties.getPrompts().setWhatIfCommentator("Chỉ nhận xét định tính cho popup.");
        when(model.call(any(Prompt.class)))
                .thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(comment)))));
        assertThatThrownBy(() -> adapter.commentOnSimulation("{}")).isInstanceOf(AiAssistantException.class);
    }

    @Test
    void simulationStreamForwardsEachChunkBeforeTheModelFinishes() {
        properties.getPrompts().setWhatIfCommentator("Chỉ nhận xét định tính cho popup.");
        properties.setThinkDefault(true);
        var upstream = Sinks.many().unicast().<ChatResponse>onBackpressureBuffer();
        when(model.stream(any(Prompt.class))).thenReturn(upstream.asFlux());
        assertThat(upstream.tryEmitNext(textResponse("Xem lại mục tiêu "))).isEqualTo(Sinks.EmitResult.OK);

        var deltas = new ArrayList<String>();
        adapter.streamSimulationComment("{}", Duration.ofSeconds(5), text -> {
            deltas.add(text);
            if (deltas.size() == 1) {
                // Ollama chỉ gửi đoạn cuối sau khi consumer đã nhận được đoạn đầu.
                assertThat(upstream.tryEmitNext(textResponse("<nhận xét 2>"))).isEqualTo(Sinks.EmitResult.OK);
                assertThat(upstream.tryEmitComplete()).isEqualTo(Sinks.EmitResult.OK);
            }
        });

        assertThat(deltas).containsExactly("Xem lại mục tiêu ", "<nhận xét 2>");
        var prompt = ArgumentCaptor.forClass(Prompt.class);
        verify(model).stream(prompt.capture());
        verify(model, never()).call(any(Prompt.class));
        var options = (OllamaChatOptions) prompt.getValue().getOptions();
        assertThat(options.getModel()).isEqualTo(properties.getDefaultChatModel());
        assertThat(options.getThinkOption()).isEqualTo(ThinkBoolean.DISABLED);
        assertThat(options.getToolCallbacks()).isEmpty();
    }

    @Test
    void simulationStreamCapsTheOutputAndCancelsTheUpstreamWithoutSplittingACharacter() {
        properties.getPrompts().setWhatIfCommentator("Chỉ nhận xét định tính cho popup.");
        properties.setMaximumSimulationCommentCharacters(100);
        String prefix = "a".repeat(99);
        var cancelled = new AtomicBoolean();
        when(model.stream(any(Prompt.class)))
                .thenReturn(Flux.just(textResponse(prefix + "😀b"))
                        .concatWith(Flux.never())
                        .doOnCancel(() -> cancelled.set(true)));

        var deltas = new ArrayList<String>();
        adapter.streamSimulationComment("{}", Duration.ofSeconds(5), deltas::add);

        assertThat(deltas).containsExactly(prefix);
        assertThat(cancelled).isTrue();
    }

    private ChatResponse textResponse(String text) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
    }

    @Test
    void capturesOllamaUsageEvenWhenChatWasCancelledWhileTheModelWasRunning() {
        var observedExecution = spy(execution);
        var totalDuration = Duration.ofMillis(1200);
        var evalDuration = Duration.ofMillis(600);
        var response = new ChatResponse(
                finalResponse().getResults(),
                ChatResponseMetadata.builder()
                        .usage(new DefaultUsage(20, 7))
                        .keyValue("total-duration", totalDuration)
                        .keyValue("eval-duration", evalDuration)
                        .build());
        when(model.stream(any(Prompt.class))).thenAnswer(invocation -> {
            observedExecution.cancel("USER_REQUEST");
            return Flux.just(response);
        });

        assertThatThrownBy(() -> adapter.answer(observedExecution, List.of(), TASK_SUMMARY))
                .isInstanceOf(AdvisorExecutionStoppedException.class);

        verify(observedExecution).recordModelUsage(new ModelUsage(20, 7, totalDuration, evalDuration));
    }

    @Test
    void recordsWrappedModelTransportTimeoutAndPropagatesTheFailure() {
        var observedExecution = spy(execution);
        var failure = new IllegalStateException("Không gọi được model", new SocketTimeoutException());
        when(model.stream(any(Prompt.class))).thenThrow(failure);

        assertThatThrownBy(() -> adapter.answer(observedExecution, List.of(), TASK_SUMMARY))
                .isSameAs(failure);

        verify(observedExecution).recordModelTimeout();
    }

    private ChatResponse finalResponse() {
        return new ChatResponse(List.of(new Generation(new AssistantMessage("Đã tra cứu."))));
    }

    @Test
    void rejectsABlankFinalAnswerWithoutCallingTheModelAgain() {
        streamResponses(new ChatResponse(List.of(new Generation(new AssistantMessage(" ")))));

        assertThatThrownBy(() -> adapter.answer(execution, List.of(), TASK_SUMMARY))
                .isInstanceOfSatisfying(AiAssistantException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        verify(model).stream(any(Prompt.class));
    }

    @Test
    void annotatedGpaToolReceivesAllConditionsAndEmitsActualExecutionTrace() {
        streamResponses(
                responseWithTool(
                        "g1",
                        "solveGpaGoal",
                        """
                {"conditionChanges":[
                  {"courseReference":" X ","comparison":"EXACT","gradeLetter":"b"},
                  {"courseReference":"Y","comparison":"AT_MOST","gradeLetter":"C"}
                ],"resetConditions":false}
                """),
                finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<CourseGradeConditionRequest>> conditions = ArgumentCaptor.forClass(List.class);
        verify(tools).solveGpaGoal(eq(execution), conditions.capture(), eq(false));
        assertThat(conditions.getValue())
                .containsExactly(
                        new CourseGradeConditionRequest("X", null, CourseGradeComparison.EXACT, "B"),
                        new CourseGradeConditionRequest("Y", null, CourseGradeComparison.AT_MOST, "C"));
        assertThat(eventNames).containsExactly("tool.started", "tool.completed", "agent.synthesizing");
        assertThat(((Map<?, ?>) events.getFirst().data()).get("toolName")).isEqualTo("solveGpaGoal");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"conditionChanges\":[],\"resetConditions\":false,\"studentId\":99}",
                "{\"conditionChanges\":[],\"resetConditions\":\"false\"}",
                "{\"conditionChanges\":[{\"enrollmentId\":1.5,\"comparison\":\"EXACT\",\"gradeLetter\":\"B\"}],\"resetConditions\":false}",
                "{\"conditionChanges\":[{\"courseReference\":\"X\",\"comparison\":\"EXACT\",\"gradeLetter\":\"B\",\"semesterId\":1}],\"resetConditions\":false}"
            })
    void invalidGpaArgumentsNeverExecuteTheToolOrEmitAFakeStartedEvent(String arguments) {
        streamResponses(responseWithTool("g1", "solveGpaGoal", arguments), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
    }

    @Test
    void examToolBindsDecimalScoresAndLeavesMissingFollowUpInputsNull() {
        streamResponses(
                responseWithTool(
                        "e1",
                        "solveExamScore",
                        """
                        {"componentScore1":8,"componentScore2":7.25,"resetInputs":true}
                        """),
                responseWithTool("e2", "solveExamScore", "{\"componentScore2\":0,\"resetInputs\":false}"),
                finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        verify(tools)
                .solveExamScore(eq(execution), eq(new BigDecimal("8")), eq(new BigDecimal("7.25")), isNull(), eq(true));
        verify(tools).solveExamScore(execution, null, BigDecimal.ZERO, null, false);
        assertThat(eventNames)
                .containsExactly(
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing",
                        "tool.started",
                        "tool.completed",
                        "agent.synthesizing");
    }

    @Test
    void prerequisiteToolBindsMultipleSubjectReferencesWithoutAcceptingStudentIdentity() {
        streamResponses(
                responseWithTool(
                        "p1",
                        "analyzePrerequisiteImpact",
                        """
                {"scope":"COURSE_IMPACT","courseReferences":[" GT1 ","Vật lý 1"]}
                """),
                finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        verify(tools)
                .analyzePrerequisiteImpact(
                        execution, PrerequisiteAnalysisScope.COURSE_IMPACT, List.of("GT1", "Vật lý 1"));
        assertThat(eventNames).containsExactly("tool.started", "tool.completed", "agent.synthesizing");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"resetInputs\":false,\"studentId\":99}",
                "{\"componentScore1\":\"8\",\"resetInputs\":false}",
                "{\"componentScore2\":true,\"resetInputs\":false}",
                "{\"componentScore1\":8}",
                "{\"subjectName\":[],\"resetInputs\":false}",
                "{\"resetInputs\":\"false\"}"
            })
    void invalidExamArgumentsDoNotInvokeTheToolOrEmitAnExecutionTrace(String arguments) {
        streamResponses(responseWithTool("e1", "solveExamScore", arguments), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"scope\":\"COURSE_IMPACT\",\"courseReferences\":[99]}",
                "{\"scope\":\"SEMESTER_OVERVIEW\",\"courseReferences\":[\"X\"]}",
                "{\"scope\":\"COURSE_IMPACT\",\"courseReferences\":[],\"semesterId\":99}",
                "{\"scope\":\"UNKNOWN\",\"courseReferences\":[]}",
                "{\"scope\":\"COURSE_IMPACT\",\"courseReferences\":[\" \"]}"
            })
    void invalidPrerequisiteArgumentsDoNotInvokeTheToolOrEmitAnExecutionTrace(String arguments) {
        streamResponses(responseWithTool("p1", "analyzePrerequisiteImpact", arguments), finalResponse());
        adapter.answer(execution, List.of(), TASK_SUMMARY);
        verifyNoInteractions(tools);
        assertThat(eventNames).isEmpty();
    }

    @Test
    void reopenedConversationPinsTypedInputsAndCurrentToolResponseUsesACompactSummary() {
        var priorExam = MinimumExamScoreResponse.builder()
                .status(MinimumExamScoreStatus.SOLVED)
                .subjectName("Giải tích 1")
                .componentScore1(new BigDecimal("8"))
                .componentScore2(new BigDecimal("7"))
                .targetGradeLetter("A")
                .calculatedAt(LocalDateTime.now(clock))
                .build();
        var priorPrerequisites = PrerequisiteImpactResponse.builder()
                .status(PrerequisiteAnalysisStatus.COMPLETED)
                .scope(PrerequisiteAnalysisScope.COURSE_IMPACT)
                .courseReferences(List.of("GT1"))
                .pendingCourseReferences(List.of())
                .courses(List.of())
                .calculatedAt(LocalDateTime.now(clock))
                .build();
        execution = new AdvisorChatExecution(
                UUID.randomUUID(),
                7L,
                execution.getPrincipal(),
                "TP2 là 8 thì sao?",
                new ChatHistoryService.ConversationContext(3L, 11L, List.of(), null, priorPrerequisites, priorExam),
                "qwen3:8b",
                false,
                properties,
                counter,
                clock);
        var newExam = MinimumExamScoreResponse.builder()
                .status(MinimumExamScoreStatus.SOLVED)
                .subjectName("Giải tích 1")
                .componentScore1(new BigDecimal("8"))
                .componentScore2(new BigDecimal("8"))
                .targetGradeLetter("A")
                .minimumExamScore(new BigDecimal("8.643"))
                .calculatedAt(LocalDateTime.now(clock))
                .build();
        when(tools.solveExamScore(execution, null, new BigDecimal("8"), null, false))
                .thenAnswer(invocation -> {
                    execution.recordExamScore(newExam);
                    return newExam;
                });
        streamResponses(
                responseWithTool("e1", "solveExamScore", "{\"componentScore2\":8,\"resetInputs\":false}"),
                finalResponse());

        adapter.answer(execution, List.of(), TASK_SUMMARY);

        var prompts = ArgumentCaptor.forClass(Prompt.class);
        verify(model, times(2)).stream(prompts.capture());
        var jsonMapper = JsonMapper.builder().build();
        var initial = jsonMapper.readTree(
                prompts.getAllValues().getFirst().getUserMessage().getText());
        assertThat(initial.at("/historicalExamContext/componentScore2").intValue())
                .isEqualTo(7);
        assertThat(initial.at("/historicalPrerequisiteContext/courseReferences/0")
                        .asString())
                .isEqualTo("GT1");
        var toolResponse = prompts.getAllValues().getLast().getInstructions().stream()
                .filter(ToolResponseMessage.class::isInstance)
                .map(ToolResponseMessage.class::cast)
                .flatMap(message -> message.getResponses().stream())
                .findFirst()
                .orElseThrow();
        var summary = jsonMapper.readTree(toolResponse.responseData());
        assertThat(summary.get("minimumExamScore").decimalValue()).isEqualByComparingTo("8.643");
        assertThat(summary.has("gradeScale")).isFalse();
        assertThat(execution.getExamScore()).isSameAs(newExam);
    }
}
