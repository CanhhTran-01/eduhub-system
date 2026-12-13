package com.eduhub.advisor.infrastructure.adapter;

import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_DISPLAY_MESSAGE;
import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_TOOL_NAME;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.EXAM_SCORE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GPA_GOAL_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GRADUATION_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PREREQUISITE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROFILE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROGRESS_TOOL;

import com.eduhub.academic.api.dto.request.GpaGoalRequest;
import com.eduhub.academic.api.dto.request.GpaGoalRequest.CourseGradeConditionRequest;
import com.eduhub.academic.api.dto.request.GraduationGoalRequest;
import com.eduhub.academic.api.dto.request.PrerequisiteImpactRequest;
import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.academic.domain.enums.CourseGradeComparison;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisScope;
import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ModelUsage;
import com.eduhub.advisor.application.service.AdvisorToolService;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import com.eduhub.shared.exception.BaseException;
import com.eduhub.shared.exception.ErrorCode;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.springframework.ai.chat.messages.*;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.model.*;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.ToolCallingManager;
import org.springframework.ai.ollama.api.OllamaChatOptions;
import org.springframework.ai.ollama.api.ThinkOption.ThinkBoolean;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.execution.ToolExecutionException;
import org.springframework.ai.tool.metadata.ToolMetadata;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Vòng do ứng dụng điều khiển để kiểm tra ngân sách trước từng model/tool call.
 * Spring AI chuyển cặp tool call và tool result sang giao thức Ollama.
 */
@Component
@Slf4j
public class SpringAiAdvisorModelAdapter implements AiAdvisorModelPort {
    private static final String OLLAMA_THINKING_METADATA_KEY = "thinking";
    private static final int MAXIMUM_GPA_ARGUMENT_CHARACTERS = 400000;
    private static final int MAXIMUM_PREREQUISITE_ARGUMENT_CHARACTERS = 40000;
    private static final int MAXIMUM_PROGRESS_SEMESTERS_IN_CONTEXT = 12;
    private static final int MAXIMUM_FAILED_COURSES_IN_CONTEXT = 50;
    private static final int MAXIMUM_ELECTIVES_IN_CONTEXT = 100;
    private static final int MAXIMUM_ROUTING_OUTPUT_TOKENS = 512;
    private static final int MAXIMUM_ROUTING_PREVIEW_CHARACTERS = 160;
    private static final int MAXIMUM_TASK_SUMMARY_CHARACTERS = 800;
    private static final int MAXIMUM_SEARCH_QUERY_CHARACTERS = 2000;
    private static final int MAXIMUM_CLARIFICATION_CHARACTERS = 500;
    private static final int MAXIMUM_OUT_OF_SCOPE_MESSAGE_CHARACTERS = 280;
    // Tính cả hai đoạn hiển thị, các trường định tuyến và tối đa hai escape Unicode cho một ký tự.
    private static final int MAXIMUM_ROUTING_PREVIEW_PREFIX_CHARACTERS = 128
            + 12
                    * (2 * MAXIMUM_ROUTING_PREVIEW_CHARACTERS
                            + MAXIMUM_TASK_SUMMARY_CHARACTERS
                            + MAXIMUM_SEARCH_QUERY_CHARACTERS);
    private static final String DEFAULT_CLARIFYING_QUESTION =
            "Tôi chưa rõ ý định của bạn, bạn có thể đặt câu hỏi rõ hơn cho tôi được không ?";
    private static final String REPEATED_CLARIFICATION_FALLBACK =
            "Bạn có thể nêu rõ nội dung muốn tra cứu hoặc việc muốn mình thực hiện trong một câu không?";
    private static final Pattern QUESTION_COMPARISON_SEPARATORS =
            Pattern.compile("[\\p{P}\\s]+", Pattern.UNICODE_CHARACTER_CLASS);
    private static final Set<String> INTENT_PREVIEW_ACTION_NAMES = Set.of(
            AdvisorChatAction.RUN_AGENT.name(), AdvisorChatAction.HYBRID.name(), AdvisorChatAction.RAG_ONLY.name());
    private static final Pattern JSON_STRING_PREFIX =
            Pattern.compile("\"((?:[^\"\\\\\\x00-\\x1f]|\\\\(?:[\"\\\\/bfnrt]|u[0-9a-fA-F]{4}))*+)(\")?");
    private static final String ROUTING_JSON_SCHEMA =
            """
            {
              "type": "object",
              "properties": {
                "openingMessage": {"type": "string", "maxLength": %1$d},
                "routing": {
                  "oneOf": [
                    {
                      "type": "object",
                      "properties": {
                        "action": {"type": "string", "enum": ["RUN_AGENT"]},
                        "taskSummary": {"type": "string", "minLength": 1, "maxLength": %2$d}
                      },
                      "required": ["action", "taskSummary"],
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "properties": {
                        "action": {"type": "string", "enum": ["HYBRID"]},
                        "taskSummary": {"type": "string", "minLength": 1, "maxLength": %2$d},
                        "searchQuery": {"type": "string", "minLength": 1, "maxLength": %3$d}
                      },
                      "required": ["action", "taskSummary", "searchQuery"],
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "properties": {
                        "action": {"type": "string", "enum": ["RAG_ONLY"]},
                        "searchQuery": {"type": "string", "minLength": 1, "maxLength": %3$d}
                      },
                      "required": ["action", "searchQuery"],
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "properties": {
                        "action": {"type": "string", "enum": ["ASK_CLARIFICATION"]},
                        "clarifyingQuestion": {"type": "string", "minLength": 1, "maxLength": %4$d}
                      },
                      "required": ["action", "clarifyingQuestion"],
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "properties": {
                        "action": {"type": "string", "enum": ["OUT_OF_SCOPE"]},
                        "outOfScopeMessage": {"type": "string", "minLength": 1, "maxLength": %5$d}
                      },
                      "required": ["action", "outOfScopeMessage"],
                      "additionalProperties": false
                    }
                  ]
                },
                "handoffMessage": {"type": "string", "maxLength": %1$d}
              },
              "required": ["openingMessage", "routing", "handoffMessage"],
              "additionalProperties": false
            }
            """
                    .formatted(
                            MAXIMUM_ROUTING_PREVIEW_CHARACTERS,
                            MAXIMUM_TASK_SUMMARY_CHARACTERS,
                            MAXIMUM_SEARCH_QUERY_CHARACTERS,
                            MAXIMUM_CLARIFICATION_CHARACTERS,
                            MAXIMUM_OUT_OF_SCOPE_MESSAGE_CHARACTERS);
    private static final String HYBRID_ANSWER_GUIDANCE =
            """
            Use academic tools for the personal request. Reuse knowledgePassages and retrieve only missing evidence.
            Explain only rules supported by this turn's passages; acknowledge any part that cannot be confirmed.
            The backend renders academic results and lists sources. Omit individual figures and inline reference markers.
            """;
    private static final String AGENT_CITATION_GUIDANCE =
            "Cite academic regulations inline with [K123] using only references from current-turn tool chunks. "
                    + "If no suitable source is available, state the limitation and omit citation markers.";
    private final ChatModel chatModel;
    private final AdvisorToolService toolService;
    private final ObjectMapper objectMapper;
    private final AiAdvisorProperties properties;
    private final OllamaChatModelCatalog chatModelCatalog;
    private final IntentRoutingApiClient intentRoutingApiClient;
    private final Duration modelRequestTimeout;
    private final ToolCallingManager toolCallingManager =
            ToolCallingManager.builder().build();

    public SpringAiAdvisorModelAdapter(
            ChatModel chatModel,
            AdvisorToolService toolService,
            ObjectMapper objectMapper,
            AiAdvisorProperties properties,
            OllamaChatModelCatalog chatModelCatalog,
            IntentRoutingApiClient intentRoutingApiClient,
            AiRagProperties ragProperties) {
        this.chatModel = chatModel;
        this.toolService = toolService;
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.chatModelCatalog = chatModelCatalog;
        this.intentRoutingApiClient = intentRoutingApiClient;
        this.modelRequestTimeout = ragProperties.getRequestTimeout();
    }

    @Override
    public ChatRoutingDecision classify(AdvisorChatExecution execution, List<ConversationExchange> history) {
        IntentRoutingApiClient.RoutingModel routingModel;
        String systemPrompt;
        try {
            routingModel = intentRoutingApiClient.requireRoutingModel();
            systemPrompt = properties.requireIntentRouterPrompt();
        } catch (AiAssistantConfigurationException invalidConfiguration) {
            throw rejectRoutingConfiguration(execution, invalidConfiguration);
        }
        int outputTokens = Math.min(MAXIMUM_ROUTING_OUTPUT_TOKENS, execution.getMaximumOutputTokens());
        var context = newQuestionContext(execution);
        context.put("history", history);
        String questionContext = objectMapper.writeValueAsString(context);
        var messages = List.<Message>of(new SystemMessage(systemPrompt), new UserMessage(questionContext));
        execution.beforeIntentClassificationCall(
                routingModel.modelId(), serializeBudgetContext(messages, List.of()), outputTokens);
        boolean hasValidDecision = false;
        try {
            log.info(
                    "Gọi model phân loại: requestId={}, provider={}, model={}",
                    execution.getRequestId(),
                    routingModel.provider(),
                    routingModel.modelId());
            // Đọc quyết định từ JSON hoàn chỉnh. Tool call trong phản hồi không được thực thi tại đây.
            String routingJson =
                    readRoutingStream(execution, routingModel, systemPrompt, questionContext, outputTokens);
            var decision = parseRoutingDecision(routingJson, execution.getQuestion(), history);
            hasValidDecision = true;
            return decision;
        } catch (RoutingResponseRejectedException rejection) {
            // Phản hồi của provider có thể chứa dữ liệu nhạy cảm, nên chỉ ghi mã lý do và tên trường đã biết.
            log.warn(
                    "Phản hồi phân loại bị từ chối: requestId={}, model={}, reason={}, field={}",
                    execution.getRequestId(),
                    routingModel.modelId(),
                    rejection.reason,
                    rejection.fieldName);
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        } catch (AiAssistantConfigurationException invalidConfiguration) {
            throw rejectRoutingConfiguration(execution, invalidConfiguration);
        } catch (AdvisorExecutionStoppedException stopped) {
            throw stopped;
        } catch (RuntimeException apiFailure) {
            boolean modelTimedOut = isModelTimeout(apiFailure);
            if (modelTimedOut) execution.recordModelTimeout();
            execution.checkCanContinue();
            log.warn(
                    "Gọi model phân loại gặp lỗi: requestId={}, provider={}, model={}, modelTimedOut={}, exceptionType={}",
                    execution.getRequestId(),
                    routingModel.provider(),
                    routingModel.modelId(),
                    modelTimedOut,
                    apiFailure.getClass().getName());
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        } finally {
            execution.finishIntentClassification(hasValidDecision);
        }
    }

    private AiAssistantException rejectRoutingConfiguration(
            AdvisorChatExecution execution, AiAssistantConfigurationException failure) {
        log.warn(
                "Cấu hình phân loại không hợp lệ: requestId={}, reason={}",
                execution.getRequestId(),
                failure.getMessage());
        return new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    private String readRoutingStream(
            AdvisorChatExecution execution,
            IntentRoutingApiClient.RoutingModel routingModel,
            String systemPrompt,
            String questionContext,
            int outputTokens) {
        var preview = new RoutingPreviewStream(execution);
        var routingJson = new StringBuilder();
        boolean completed = false;
        // Dùng cùng thời hạn gọi model và giữ đăng ký stream trong worker để hủy khi lượt dừng.
        var routingChunks = intentRoutingApiClient.stream(
                        routingModel,
                        systemPrompt,
                        questionContext,
                        objectMapper.readValue(ROUTING_JSON_SCHEMA, ObjectNode.class),
                        outputTokens)
                .takeUntilOther(Mono.delay(modelRequestTimeout)
                        .then(Mono.error(new TimeoutException("Quá hạn nhận phản hồi phân loại"))));
        try (var stream = routingChunks.toStream(1)) {
            var chunks = stream.iterator();
            while (chunks.hasNext()) {
                var chunk = chunks.next();
                if (chunk.usage() != null) execution.recordModelUsage(chunk.usage());
                execution.checkCanContinue();
                if (chunk.text().length() > MAXIMUM_ROUTING_PREVIEW_PREFIX_CHARACTERS - routingJson.length())
                    throw new RoutingResponseRejectedException("RESPONSE_TOO_LONG", null);
                routingJson.append(chunk.text());
                preview.append(chunk.text());
                completed |= chunk.completed();
            }
        }
        execution.checkCanContinue();
        if (!completed) throw new RoutingResponseRejectedException("INCOMPLETE_RESPONSE", null);
        return routingJson.toString();
    }

    private ChatRoutingDecision parseRoutingDecision(
            String routingJson, String originalQuestion, List<ConversationExchange> history) {
        if (routingJson.isBlank()) throw new RoutingResponseRejectedException("EMPTY_RESPONSE_TEXT", null);
        JsonNode decision;
        try {
            decision = objectMapper
                    .reader()
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
                    .readTree(routingJson);
        } catch (JacksonException invalidJson) {
            throw new RoutingResponseRejectedException("INVALID_JSON", null);
        }
        if (decision == null || !decision.isObject())
            throw new RoutingResponseRejectedException("EXPECTED_JSON_OBJECT", null);
        var routing = decision.path("routing");
        if (!routing.isMissingNode()) {
            if (!routing.isObject()) throw new RoutingResponseRejectedException("INVALID_FIELD_TYPE", "routing");
            decision = routing;
        }
        var action = readRoutingAction(decision);
        // Câu hỏi gốc đã qua bước chuẩn hóa và che mẫu nhạy cảm của lượt chat.
        return switch (action) {
            case RAG_ONLY -> new ChatRoutingDecision(
                    action, null, readRoutingText(decision, "searchQuery", originalQuestion), null);
            case RUN_AGENT -> new ChatRoutingDecision(
                    action, readTaskSummary(decision, originalQuestion, history), null, null);
            case HYBRID -> new ChatRoutingDecision(
                    action,
                    readTaskSummary(decision, originalQuestion, history),
                    readRoutingText(decision, "searchQuery", originalQuestion),
                    null);
            case ASK_CLARIFICATION -> new ChatRoutingDecision(
                    action, null, null, readClarifyingQuestion(decision, originalQuestion, history));
            case OUT_OF_SCOPE -> new ChatRoutingDecision(action, null, null, readOutOfScopeMessage(decision));
        };
    }

    private String readOutOfScopeMessage(JsonNode decision) {
        var message = decision.path("outOfScopeMessage");
        if (message.isMissingNode())
            throw new RoutingResponseRejectedException("MISSING_REQUIRED_FIELD", "outOfScopeMessage");
        if (!message.isString()) throw new RoutingResponseRejectedException("INVALID_FIELD_TYPE", "outOfScopeMessage");
        String replyText = normalizeOutOfScopeMessage(message.asString());
        if (replyText == null) throw new RoutingResponseRejectedException("INVALID_REPLY_TEXT", "outOfScopeMessage");
        return replyText;
    }

    private static String normalizeOutOfScopeMessage(String message) {
        if (message == null
                || message.length() > MAXIMUM_OUT_OF_SCOPE_MESSAGE_CHARACTERS
                || message.contains("```")
                || message.contains("<")
                || message.contains(">")) return null;
        String replyText = AiContentPolicy.normalizeQuestion(AiContentPolicy.formatAnswerWithoutSourceMarkers(message));
        return replyText.isBlank() ? null : replyText;
    }

    private AdvisorChatAction readRoutingAction(JsonNode decision) {
        var actionField = decision.path("action");
        if (actionField.isMissingNode()) throw new RoutingResponseRejectedException("MISSING_REQUIRED_FIELD", "action");
        if (!actionField.isString()) throw new RoutingResponseRejectedException("INVALID_FIELD_TYPE", "action");
        try {
            return AdvisorChatAction.valueOf(actionField.asString());
        } catch (IllegalArgumentException unknownAction) {
            throw new RoutingResponseRejectedException("UNKNOWN_ACTION", "action");
        }
    }

    private String readRoutingText(JsonNode decision, String fieldName, String fallbackText) {
        var field = decision.path(fieldName);
        if (!field.isString()) return fallbackText;
        String text = AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(field.asString()));
        return text.isBlank() ? fallbackText : text;
    }

    private String readTaskSummary(JsonNode decision, String originalQuestion, List<ConversationExchange> history) {
        String taskSummary = readRoutingText(decision, "taskSummary", originalQuestion);
        var suppliedText = new StringBuilder(originalQuestion);
        for (var exchange : history) {
            suppliedText
                    .append('\n')
                    .append(exchange.userQuestion())
                    .append('\n')
                    .append(exchange.assistantReply());
        }
        // Model có thể chép điểm từ ví dụ trong prompt. Giữ action và dùng câu gốc để Agent nhận đầu vào thật.
        return AiContentPolicy.hasNumbersAbsentFrom(taskSummary, suppliedText.toString())
                ? originalQuestion
                : taskSummary;
    }

    private String readClarifyingQuestion(
            JsonNode decision, String originalQuestion, List<ConversationExchange> history) {
        String question = readRoutingText(decision, "clarifyingQuestion", DEFAULT_CLARIFYING_QUESTION);
        // Câu hỏi làm rõ được hiển thị trực tiếp. Dùng câu mặc định khi có định dạng không phù hợp để hiển thị.
        if (question.contains("<")
                || question.contains(">")
                || question.contains("```")
                || AiContentPolicy.hasCitationMarker(question)
                || repeatsQuestion(question, originalQuestion)) {
            question = DEFAULT_CLARIFYING_QUESTION;
        }
        if (!history.isEmpty()
                && history.getLast().clarification()
                && repeatsQuestion(question, history.getLast().assistantReply())) {
            return repeatsQuestion(question, REPEATED_CLARIFICATION_FALLBACK)
                    ? DEFAULT_CLARIFYING_QUESTION
                    : REPEATED_CLARIFICATION_FALLBACK;
        }
        return question;
    }

    private boolean repeatsQuestion(String clarifyingQuestion, String previousQuestion) {
        // Giữ ranh giới giữa các từ khi bỏ qua dấu câu và khoảng trắng để so sánh.
        String clarifyingWords = QUESTION_COMPARISON_SEPARATORS
                .matcher(clarifyingQuestion)
                .replaceAll(" ")
                .strip();
        String originalWords = QUESTION_COMPARISON_SEPARATORS
                .matcher(previousQuestion)
                .replaceAll(" ")
                .strip();
        return clarifyingWords.equalsIgnoreCase(originalWords);
    }

    private static final class RoutingResponseRejectedException extends RuntimeException {
        private final String reason;
        private final String fieldName;

        private RoutingResponseRejectedException(String reason, String fieldName) {
            this.reason = reason;
            this.fieldName = fieldName;
        }
    }

    @Override
    public String answerFromKnowledge(
            AdvisorChatExecution execution, String searchQuery, List<KnowledgePassage> passages) {
        var context = newQuestionContext(execution);
        context.put("searchQuery", searchQuery);
        context.put("passages", passages);
        var messages = List.<Message>of(
                new SystemMessage(properties.requireKnowledgeAnswererPrompt()),
                new UserMessage(objectMapper.writeValueAsString(context)));
        var options = configureRequestOptions(
                        execution.getChatModel(),
                        execution.isThinkingEnabled(),
                        execution.getMaximumOutputTokens(),
                        List.of())
                .format(null)
                .build();
        var response =
                callModel(execution, new Prompt(messages, options), List.of(), ModelPreview.ANSWER_WITH_SOURCE_LIST);
        if (response.hasToolCalls()) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        return extractVisibleContent(response);
    }

    @Override
    public String answer(AdvisorChatExecution execution, List<ConversationExchange> history, String taskSummary) {
        // 1. Khởi tạo context cho AI.
        return runAgent(
                execution,
                buildInitialMessages(
                        execution,
                        history,
                        taskSummary,
                        properties.requireAcademicAgentPrompt() + "\n" + AGENT_CITATION_GUIDANCE,
                        Map.of()),
                ModelPreview.ANSWER);
    }

    @Override
    public String answerWithToolsAndKnowledge(
            AdvisorChatExecution execution,
            List<ConversationExchange> history,
            String taskSummary,
            List<KnowledgePassage> passages) {
        return runAgent(
                execution,
                buildInitialMessages(
                        execution,
                        history,
                        taskSummary,
                        properties.requireAcademicAgentPrompt() + "\n" + HYBRID_ANSWER_GUIDANCE,
                        Map.of("knowledgePassages", passages)),
                ModelPreview.ANSWER_WITH_SOURCE_LIST);
    }

    private String runAgent(AdvisorChatExecution execution, List<Message> messages, ModelPreview preview) {
        // 2. Khởi tạo hàng đợi Tool Call và đăng ký các Tool cho AI.
        Deque<AssistantMessage.ToolCall> pendingCalls = new ArrayDeque<>();
        var tools = Arrays.stream(ToolCallbacks.from(new AcademicAdvisorTools(toolService, execution)))
                .<ToolCallback>map(toolCallback -> new AdvisorToolCallback(toolCallback, execution, pendingCalls))
                .toList();

        // 3. Bắt đầu vòng lặp thực thi AI Agent.
        while (true) {

            // 4. Kiểm tra giới hạn thực thi và cấu hình Model.
            execution.checkCanContinue();
            boolean offerTools = execution.shouldOfferTools();
            var offeredTools = offerTools ? tools : List.<ToolCallback>of();
            var prompt = buildChatPrompt(execution, messages, offeredTools);
            boolean lacksKnowledgeSources = preview == ModelPreview.ANSWER_WITH_SOURCE_LIST
                    && execution.getRetrievedChunks().isEmpty();
            // Agent vẫn gọi tool học vụ; chỉ phát lời giải thích xem trước khi đã có đoạn nguồn.
            var modelResponse =
                    callModel(execution, prompt, offeredTools, lacksKnowledgeSources ? ModelPreview.NONE : preview);

            // 7. Xử lý nhánh Tool Calling nếu AI yêu cầu thu thập thêm dữ liệu.
            if (modelResponse.hasToolCalls()) {
                messages = executeModelTools(execution, prompt, modelResponse, pendingCalls, offerTools);
                continue;
            }

            // 12. Lấy văn bản trả lời để backend hậu kiểm sau khi vòng lặp Agent kết thúc.
            String answerText = extractVisibleContent(modelResponse);
            if (answerText.isBlank() && !lacksKnowledgeSources) {
                log.warn("Model chat Ollama trả văn bản rỗng cho Advisor: requestId={}", execution.getRequestId());
                throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
            }
            return answerText;
        }
    }

    private List<Message> buildInitialMessages(
            AdvisorChatExecution execution,
            List<ConversationExchange> history,
            String taskSummary,
            String systemPrompt,
            Map<String, Object> additionalContext) {
        List<Message> messages = new ArrayList<>();
        messages.add(new SystemMessage(systemPrompt));
        var context = newQuestionContext(execution);
        context.put("history", history);
        // Ngữ cảnh học vụ lấy từ các cặp được chọn và vẫn tính vào ngân sách toàn prompt.
        context.put("historicalGpaContext", gpaContext(execution.getGpaContext()));
        context.put("historicalPrerequisiteContext", prerequisiteContext(execution.getPrerequisiteContext()));
        context.put("historicalExamContext", examContext(execution.getExamScoreContext()));
        context.put("historicalProgressContext", progressContext(execution.getAcademicProgressContext()));
        context.put("historicalGraduationContext", graduationContext(execution.getGraduationContext()));
        context.put("taskSummary", taskSummary);
        context.putAll(additionalContext);
        messages.add(new UserMessage(objectMapper.writeValueAsString(context)));
        return messages;
    }

    private Map<String, Object> newQuestionContext(AdvisorChatExecution execution) {
        var startedAt = execution.getStartedAt();
        var context = new LinkedHashMap<String, Object>();
        context.put("question", execution.getQuestion());
        context.put("currentDate", startedAt.toLocalDate().toString());
        context.put("timeZone", startedAt.getZone().getId());
        return context;
    }

    private Prompt buildChatPrompt(AdvisorChatExecution execution, List<Message> messages, List<ToolCallback> tools) {
        // 5. Tạo Prompt, kiểm soát ngân sách và gọi Model.
        var options = configureRequestOptions(
                        execution.getChatModel(),
                        execution.isThinkingEnabled(),
                        execution.getMaximumOutputTokens(),
                        tools)
                .format(null)
                .build();
        return new Prompt(messages, options);
    }

    private OllamaChatOptions.Builder configureRequestOptions(
            String modelName, boolean thinkingEnabled, int maximumOutputTokens, List<ToolCallback> toolCallbacks) {
        if (!(chatModel.getOptions() instanceof OllamaChatOptions configuredOptions)) {
            throw new AiAssistantConfigurationException("ChatModel của Advisor phải cung cấp OllamaChatOptions");
        }
        // Giữ cấu hình Ollama như kích thước cửa sổ. Spring AI dùng nguyên options đã có trong Prompt.
        return configuredOptions
                .mutate()
                .model(modelName)
                .thinkOption(new ThinkBoolean(thinkingEnabled))
                .temperature(0.0)
                .maxTokens(maximumOutputTokens)
                .toolCallbacks(toolCallbacks);
    }

    private ChatResponse callModel(
            AdvisorChatExecution execution, Prompt prompt, List<ToolCallback> tools, ModelPreview preview) {
        var options = (OllamaChatOptions) prompt.getOptions();
        execution.beforeModelCall(serializeBudgetContext(prompt.getInstructions(), tools), options.getMaxTokens());
        return requestModelResponse(execution, prompt, tools, preview);
    }

    private ChatResponse requestModelResponse(
            AdvisorChatExecution execution, Prompt prompt, List<ToolCallback> tools, ModelPreview preview) {
        var options = (OllamaChatOptions) prompt.getOptions();
        UUID requestId = execution.getRequestId();
        String modelName = options.getModel();
        log.info(
                "Gọi model Ollama cho Advisor: requestId={}, model={}, thinkingEnabled={}, toolsOffered={}",
                requestId,
                modelName,
                options.getThinkOption() instanceof ThinkBoolean thinking && thinking.enabled(),
                !tools.isEmpty());
        long modelCallStartedNanos = System.nanoTime();
        ChatResponse modelResponse;
        try {
            modelResponse = streamModelResponse(execution, prompt, preview);
        } catch (RuntimeException exception) {
            boolean modelTimedOut = isModelTimeout(exception);
            if (modelTimedOut) execution.recordModelTimeout();
            if (execution.isRunning()) {
                log.warn(
                        "Gọi model Ollama gặp lỗi: requestId={}, model={}, durationMs={}, modelTimedOut={}, exceptionType={}",
                        requestId,
                        modelName,
                        Duration.ofNanos(System.nanoTime() - modelCallStartedNanos)
                                .toMillis(),
                        modelTimedOut,
                        exception.getClass().getName());
            }
            throw exception;
        }
        log.info(
                "Lần gọi model Ollama kết thúc: requestId={}, model={}, durationMs={}",
                requestId,
                modelName,
                Duration.ofNanos(System.nanoTime() - modelCallStartedNanos).toMillis());
        execution.checkCanContinue();
        // 6. Kiểm tra tính hợp lệ của Model Response.
        // NOTE: Annotation của SDK không thay kiểm tra runtime tại ranh giới nhận dữ liệu bên ngoài.
        if (modelResponse == null || modelResponse.getResults().isEmpty()) {
            log.warn("Model Ollama trả phản hồi rỗng cho Advisor: requestId={}, model={}", requestId, modelName);
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }
        return modelResponse;
    }

    private ChatResponse streamModelResponse(AdvisorChatExecution execution, Prompt prompt, ModelPreview preview) {
        var aggregatedResponse = new AtomicReference<ChatResponse>();
        var thinking = new StringBuilder();
        var draft =
                switch (preview) {
                    case ANSWER, ANSWER_WITH_SOURCE_LIST -> new ModelDraftStream(execution);
                    case NONE -> null;
                };
        ChatResponseMetadata providerMetadata = null;
        boolean hasToolCalls = false;
        var responseChunks = chatModel.stream(prompt)
                .takeUntilOther(Mono.delay(modelRequestTimeout)
                        .then(Mono.error(new TimeoutException("Quá hạn nhận phản hồi Ollama"))));
        // Worker đọc từng chunk để ghi SSE theo thứ tự và hủy đăng ký ngay khi lượt dừng.
        try (var stream = new MessageAggregator()
                .aggregate(responseChunks, aggregatedResponse::set)
                .toStream(1)) {
            var chunks = stream.iterator();
            while (chunks.hasNext()) {
                var chunk = chunks.next();
                providerMetadata = chunk.getMetadata();
                execution.checkCanContinue();
                var generation = chunk.getResult();
                if (generation == null) continue;
                var output = generation.getOutput();
                if (output.getMetadata().get(OLLAMA_THINKING_METADATA_KEY) instanceof String thinkingDelta)
                    thinking.append(thinkingDelta);
                if (chunk.hasToolCalls()) {
                    hasToolCalls = true;
                    if (draft != null) draft.clear();
                }
                if (!hasToolCalls && draft != null) draft.append(output.getText());
            }
        } finally {
            if (providerMetadata != null) recordModelUsage(execution, providerMetadata);
        }
        execution.checkCanContinue();
        if (!hasToolCalls && draft != null) draft.finish();

        var response = aggregatedResponse.get();
        if (response == null) return null;
        var responseMetadata = Objects.requireNonNullElse(providerMetadata, response.getMetadata());
        if (thinking.isEmpty()) return new ChatResponse(response.getResults(), responseMetadata);

        // Giữ đủ nội dung thinking cho lịch sử tool, cùng số đo Ollama ở chunk cuối.
        var generation = response.getResult();
        var output = generation.getOutput();
        var messageMetadata = new HashMap<>(output.getMetadata());
        messageMetadata.put(OLLAMA_THINKING_METADATA_KEY, thinking.toString());
        var message = AssistantMessage.builder()
                .content(output.getText())
                .properties(messageMetadata)
                .toolCalls(output.getToolCalls())
                .build();
        return new ChatResponse(List.of(new Generation(message, generation.getMetadata())), responseMetadata);
    }

    private enum ModelPreview {
        ANSWER,
        ANSWER_WITH_SOURCE_LIST,
        NONE
    }

    private final class RoutingPreviewStream {
        private final AdvisorChatExecution execution;
        private final StringBuilder routingPrefix = new StringBuilder();
        private String publishedOpening = "";
        private String publishedHandoff = "";
        private String publishedOutOfScopeReply = "";
        private AdvisorChatAction routingAction;

        private RoutingPreviewStream(AdvisorChatExecution execution) {
            this.execution = execution;
        }

        private void append(String delta) {
            int remainingCharacters = MAXIMUM_ROUTING_PREVIEW_PREFIX_CHARACTERS - routingPrefix.length();
            if (delta == null || delta.isEmpty() || remainingCharacters == 0) return;
            routingPrefix.append(delta, 0, Math.min(delta.length(), remainingCharacters));
            try (var parser = objectMapper.createParser(routingPrefix.toString())) {
                publishPreview(parser);
            } catch (JacksonException | RoutingResponseRejectedException unreadablePrefix) {
                // Chunk có thể kết thúc giữa một trường. Kết quả hoàn chỉnh vẫn được kiểm tra trước khi chạy nhánh.
            }
        }

        private void publishPreview(JsonParser parser) {
            if (parser.nextToken() != JsonToken.START_OBJECT) return;
            int handoffOffset = -1;
            int legacyMessageOffset = -1;
            boolean hasLegacyPreviewAction = false;
            while (parser.nextToken() == JsonToken.PROPERTY_NAME) {
                String propertyName = parser.currentName();
                var propertyToken = parser.nextToken();
                int propertyOffset = (int) parser.currentTokenLocation().getCharOffset();
                switch (propertyName) {
                    case "openingMessage" -> {
                        if (propertyToken == JsonToken.VALUE_STRING && routingAction == null) {
                            publishedOpening = publishMessage(propertyOffset, publishedOpening);
                        }
                    }
                    case "routing" -> readStreamedRouting(parser);
                    case "handoffMessage" -> {
                        if (propertyToken == JsonToken.VALUE_STRING) handoffOffset = propertyOffset;
                    }
                        // Phản hồi định tuyến phẳng vẫn dùng được với đoạn hiển thị cũ.
                    case "action" -> hasLegacyPreviewAction = propertyToken == JsonToken.VALUE_STRING
                            && INTENT_PREVIEW_ACTION_NAMES.contains(parser.getString());
                    case "displayMessage" -> {
                        if (propertyToken == JsonToken.VALUE_STRING) legacyMessageOffset = propertyOffset;
                    }
                }
                parser.skipChildren();
                if (routingAction != null && handoffOffset >= 0) {
                    if (INTENT_PREVIEW_ACTION_NAMES.contains(routingAction.name()))
                        publishedHandoff = publishMessage(handoffOffset, publishedHandoff);
                    return;
                }
                if (routingAction == null && hasLegacyPreviewAction && legacyMessageOffset >= 0) {
                    publishedOpening = publishMessage(legacyMessageOffset, publishedOpening);
                    return;
                }
            }
        }

        private void readStreamedRouting(JsonParser parser) {
            if (routingAction != null || parser.currentToken() != JsonToken.START_OBJECT) return;
            // Lời đáp ngoài phạm vi có thể phát từng cụm ngay khi nhận diện được action.
            // Parser chính vẫn đọc đủ object để xác nhận phân loại và kiểm tra khóa trùng.
            publishOutOfScopePreview((int) parser.currentTokenLocation().getCharOffset());
            // Xác nhận object định tuyến đã đủ trước lời chuyển giao. Chỉ chạy nhánh sau khi kiểm tra toàn bộ JSON.
            var decision = objectMapper
                    .reader()
                    .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
                    .without(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readTree(parser);
            routingAction = readRoutingAction(decision);
            execution.publishIntentClassified(routingAction);
        }

        private void publishOutOfScopePreview(int routingOffset) {
            try (var parser = objectMapper.createParser(routingPrefix.substring(routingOffset))) {
                parser.nextToken();
                boolean isOutOfScope = false;
                int messageOffset = -1;
                while (parser.nextToken() == JsonToken.PROPERTY_NAME) {
                    String propertyName = parser.currentName();
                    var propertyToken = parser.nextToken();
                    if ("action".equals(propertyName)) {
                        if (propertyToken != JsonToken.VALUE_STRING
                                || !AdvisorChatAction.OUT_OF_SCOPE.name().equals(parser.getString())) return;
                        isOutOfScope = true;
                    } else if ("outOfScopeMessage".equals(propertyName) && propertyToken == JsonToken.VALUE_STRING) {
                        messageOffset = routingOffset
                                + (int) parser.currentTokenLocation().getCharOffset();
                    }
                    if (isOutOfScope && messageOffset >= 0) {
                        String replyText = normalizeOutOfScopeMessage(readMessagePrefix(messageOffset));
                        if (replyText != null) {
                            publishedOutOfScopeReply =
                                    publishAnswerPreview(execution, replyText, publishedOutOfScopeReply);
                        }
                        return;
                    }
                    parser.skipChildren();
                }
            }
        }

        private String readMessagePrefix(int messageOffset) {
            // Đọc phần chuỗi đã đến, kể cả khi còn thiếu dấu đóng.
            var previewMatch = JSON_STRING_PREFIX.matcher(routingPrefix).region(messageOffset, routingPrefix.length());
            if (!previewMatch.lookingAt()) return null;
            String decodedMessage;
            try {
                decodedMessage = objectMapper.readValue("\"" + previewMatch.group(1) + "\"", String.class);
            } catch (JacksonException invalidPreview) {
                return null;
            }
            // Giữ từ còn dở để che mẫu nhạy cảm qua các chunk.
            int publishLength = decodedMessage.length();
            if (previewMatch.group(2) == null) {
                while (publishLength > 0 && !Character.isWhitespace(decodedMessage.charAt(publishLength - 1))) {
                    publishLength--;
                }
            }
            return decodedMessage.substring(0, publishLength);
        }

        private String publishMessage(int messageOffset, String publishedText) {
            String nextText = AiContentPolicy.normalizeAcademicComment(
                    readMessagePrefix(messageOffset), MAXIMUM_ROUTING_PREVIEW_CHARACTERS);
            if (nextText == null || nextText.equals(publishedText)) return publishedText;
            // Khi che mẫu nhạy cảm làm thay đổi phần đã gửi, FE cần cập nhật cả đoạn đang sinh.
            boolean replace = !nextText.startsWith(publishedText);
            String text = replace ? nextText : nextText.substring(publishedText.length());
            execution.publish(
                    "agent.intent_preview", Map.of("displayMessage", nextText, "text", text, "replace", replace));
            return nextText;
        }
    }

    private static String publishAnswerPreview(AdvisorChatExecution execution, String draftText, String publishedText) {
        if (draftText.equals(publishedText)) return publishedText;
        boolean replace = !draftText.startsWith(publishedText);
        String text = replace ? draftText : draftText.substring(publishedText.length());
        execution.publish("text.preview", Map.of("text", text, "replace", replace));
        return draftText;
    }

    private static final class ModelDraftStream {
        private final AdvisorChatExecution execution;
        private final StringBuilder modelText = new StringBuilder();
        private String publishedText = "";

        private ModelDraftStream(AdvisorChatExecution execution) {
            this.execution = execution;
        }

        private void append(String delta) {
            if (delta == null || delta.isEmpty()) return;
            int previousLength = modelText.length();
            modelText.append(delta);
            // Giữ từ chưa hoàn chỉnh để có thể che email, định danh hoặc mật khẩu bị chia giữa các chunk.
            // Mã trích dẫn bị chia giữa các chunk cũng được lọc trước khi phát SSE.
            for (int index = delta.length() - 1; index >= 0; index--) {
                if (Character.isWhitespace(delta.charAt(index))) {
                    publish(modelText.substring(0, previousLength + index + 1));
                    return;
                }
            }
        }

        private void finish() {
            publish(modelText.toString());
        }

        private void clear() {
            publish("");
        }

        private void publish(String modelAnswer) {
            String draftText = AiContentPolicy.formatAnswerWithoutSourceMarkers(modelAnswer);
            publishedText = publishAnswerPreview(execution, draftText, publishedText);
        }
    }

    private void recordModelUsage(AdvisorChatExecution execution, ChatResponseMetadata metadata) {
        var usage = metadata.getUsage();
        execution.recordModelUsage(new ModelUsage(
                usage == null ? null : reportedTokenCount(usage.getPromptTokens()),
                usage == null ? null : reportedTokenCount(usage.getCompletionTokens()),
                reportedDuration(metadata.get("total-duration")),
                reportedDuration(metadata.get("eval-duration"))));
    }

    private Integer reportedTokenCount(Integer tokenCount) {
        // SDK Ollama cũng trả 0 khi thiếu bộ đếm, nên chỉ gửi số dương đã đo được.
        return tokenCount != null && tokenCount > 0 ? tokenCount : null;
    }

    private Duration reportedDuration(Object metadataDuration) {
        return metadataDuration instanceof Duration duration && duration.isPositive() ? duration : null;
    }

    private boolean isModelTimeout(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof HttpTimeoutException
                    || cause instanceof SocketTimeoutException
                    || cause instanceof TimeoutException) return true;
        }
        return false;
    }

    private List<Message> executeModelTools(
            AdvisorChatExecution execution,
            Prompt prompt,
            ChatResponse modelResponse,
            Deque<AssistantMessage.ToolCall> pendingCalls,
            boolean offerTools) {
        if (!offerTools) {
            execution.limit("MODEL_CALL_BUDGET");
            throw new AdvisorExecutionStoppedException();
        }
        queueToolCalls(modelResponse, pendingCalls);
        // 9. Thực thi Tool, cập nhật context và quay lại vòng lặp Agent.
        // Giữ nguyên AssistantMessage và metadata từ provider, không dựng lại chỉ từ text/arguments.
        return toolCallingManager.executeToolCalls(prompt, modelResponse).conversationHistory();
    }

    private void queueToolCalls(ChatResponse modelResponse, Deque<AssistantMessage.ToolCall> pendingCalls) {
        // 8. Trích xuất, kiểm tra và đưa các Tool Call hợp lệ vào hàng đợi.
        var toolGeneration = modelResponse.getResults().stream()
                .filter(generation -> !generation.getOutput().getToolCalls().isEmpty())
                .findFirst()
                .orElseThrow();
        pendingCalls.clear();
        for (var call : toolGeneration.getOutput().getToolCalls()) {
            if (!Set.of(
                            PROFILE_TOOL,
                            KNOWLEDGE_SEARCH_TOOL_NAME,
                            GPA_GOAL_TOOL,
                            PREREQUISITE_TOOL,
                            EXAM_SCORE_TOOL,
                            PROGRESS_TOOL,
                            GRADUATION_TOOL)
                    .contains(call.name())) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
            pendingCalls.add(call);
        }
    }

    private String extractVisibleContent(ChatResponse modelResponse) {
        // 10. Xử lý nhánh Final Answer và loại bỏ nội dung suy luận của Model.
        // 11. Ghép các phần nội dung thuộc cùng Candidate thành câu trả lời hoàn chỉnh.
        // NOTE: Với Ollama, Spring AI đã trả một AssistantMessage có văn bản đầy đủ và thinking ở metadata riêng.
        return Objects.requireNonNullElse(modelResponse.getResult().getOutput().getText(), "");
    }

    private String serializeBudgetContext(List<Message> messages, List<ToolCallback> tools) {
        var contextText = new StringBuilder();
        for (var message : messages) {
            contextText
                    .append(message.getMessageType())
                    .append(':')
                    .append(message.getText())
                    .append('\n');
            if (message instanceof AssistantMessage assistant)
                contextText.append(objectMapper.writeValueAsString(assistant.getToolCalls()));
            if (message instanceof ToolResponseMessage toolResponse)
                contextText.append(objectMapper.writeValueAsString(toolResponse.getResponses()));
        }
        tools.forEach(tool -> contextText.append(objectMapper.writeValueAsString(tool.getToolDefinition())));
        return contextText.toString();
    }

    @Override
    public String commentOnSimulation(String verifiedSimulationJson) {
        var response = chatModel.call(simulationPrompt(verifiedSimulationJson));
        if (response == null || response.hasToolCalls() || response.getResults().isEmpty())
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        String comment = extractVisibleContent(response);
        comment = AiContentPolicy.redactPromptText(comment).strip();
        // Số liệu trong lời thoại do template BE phát; model chỉ nhận xét định tính, không thêm số chưa kiểm chứng.
        if (comment.isBlank()
                || comment.length() > properties.getMaximumSimulationCommentCharacters()
                || comment.codePoints().anyMatch(Character::isDigit)
                || comment.contains("```")
                || comment.contains("<")
                || comment.contains(">")) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        return comment.replaceAll("\\s+", " ");
    }

    @Override
    public void streamSimulationComment(
            String verifiedSimulationJson, Duration remainingTime, Consumer<String> onText) {
        long deadline = System.nanoTime() + remainingTime.toNanos();
        var prompt = simulationPrompt(verifiedSimulationJson);
        Duration timeLeft = Duration.ofNanos(deadline - System.nanoTime());
        if (timeLeft.isNegative() || timeLeft.isZero())
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        Duration timeout = timeLeft.compareTo(modelRequestTimeout) < 0 ? timeLeft : modelRequestTimeout;
        var responseChunks = chatModel.stream(prompt)
                .takeUntilOther(Mono.delay(timeout)
                        .then(Mono.error(new TimeoutException("Quá hạn nhận nhận xét What-If từ Ollama"))));

        int remainingCharacters = properties.getMaximumSimulationCommentCharacters();
        boolean hasVisibleText = false;
        // Đọc theo nhịp gửi SSE và đóng đăng ký với Ollama khi dừng hoặc khi client ngắt kết nối.
        try (var stream = responseChunks.toStream(1)) {
            var chunks = stream.iterator();
            while (remainingCharacters > 0 && chunks.hasNext()) {
                var chunk = chunks.next();
                if (chunk.hasToolCalls()) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
                var generation = chunk.getResult();
                String text = generation == null ? null : generation.getOutput().getText();
                if (text == null || text.isEmpty()) continue;

                int length = Math.min(text.length(), remainingCharacters);
                if (length < text.length() && Character.isHighSurrogate(text.charAt(length - 1))) length--;
                if (length == 0) break;
                String delta = text.substring(0, length);
                onText.accept(delta);
                hasVisibleText |= !delta.isBlank();
                remainingCharacters -= length;
                if (length < text.length()) break;
            }
        }
        if (!hasVisibleText) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    private Prompt simulationPrompt(String verifiedSimulationJson) {
        var chatModelName = chatModelCatalog
                .findChatModel(properties.getDefaultChatModel())
                .orElseThrow(() -> new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE))
                .name();
        var options = configureRequestOptions(chatModelName, false, properties.getMaximumOutputTokens(), List.of())
                .format(null)
                .build();
        return new Prompt(
                List.of(
                        new SystemMessage(properties.requireWhatIfCommentatorPrompt()),
                        new UserMessage(verifiedSimulationJson)),
                options);
    }

    private String canonicalGpaArguments(JsonNode arguments) {
        if (arguments.size() != 2
                || !arguments.has("conditionChanges")
                || !arguments.has("resetConditions")
                || !arguments.get("resetConditions").isBoolean()) throw new IllegalArgumentException();
        var requestedConditions = arguments.get("conditionChanges");
        if (!requestedConditions.isArray() || requestedConditions.size() > GpaGoalRequest.MAXIMUM_CONDITIONS)
            throw new IllegalArgumentException();
        var conditions = new ArrayList<CourseGradeConditionRequest>();
        for (var condition : requestedConditions) {
            conditions.add(parseGpaCondition(condition));
        }
        return objectMapper.writeValueAsString(Map.of(
                "conditionChanges",
                conditions,
                "resetConditions",
                arguments.get("resetConditions").booleanValue()));
    }

    private void validateConditionCourseIdentity(JsonNode condition) {
        var reference = condition.get("courseReference");
        if (reference != null
                && !reference.isNull()
                && (!reference.isString() || reference.asString().length() > 255)) throw new IllegalArgumentException();
        var enrollmentId = condition.get("enrollmentId");
        if (enrollmentId != null
                && !enrollmentId.isNull()
                && (!enrollmentId.isIntegralNumber()
                        || !enrollmentId.canConvertToLong()
                        || enrollmentId.longValue() <= 0)) throw new IllegalArgumentException();
        if ((enrollmentId == null || enrollmentId.isNull())
                && (reference == null
                        || !reference.isString()
                        || reference.asString().isBlank())) throw new IllegalArgumentException();
    }

    private CourseGradeConditionRequest parseGpaCondition(JsonNode condition) {
        if (!condition.isObject()) throw new IllegalArgumentException();
        for (String property : condition.propertyNames()) {
            if (!Set.of("courseReference", "enrollmentId", "comparison", "gradeLetter")
                    .contains(property)) throw new IllegalArgumentException();
        }
        validateConditionCourseIdentity(condition);
        var reference = condition.get("courseReference");
        var enrollmentId = condition.get("enrollmentId");
        var comparison = condition.get("comparison");
        if (comparison == null || !comparison.isString()) throw new IllegalArgumentException();
        var relation = CourseGradeComparison.valueOf(comparison.asString());
        var letter = condition.get("gradeLetter");
        if (letter != null
                && !letter.isNull()
                && (!letter.isString() || letter.asString().length() > 10)) throw new IllegalArgumentException();
        if (relation != CourseGradeComparison.REMOVE
                && (letter == null || !letter.isString() || letter.asString().isBlank()))
            throw new IllegalArgumentException();
        return new CourseGradeConditionRequest(
                reference == null || reference.isNull()
                        ? null
                        : AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())),
                enrollmentId == null || enrollmentId.isNull() ? null : enrollmentId.longValue(),
                relation,
                letter == null || letter.isNull()
                        ? null
                        : letter.asString().strip().toUpperCase(Locale.ROOT));
    }

    private String canonicalToolArguments(String toolName, String arguments) {
        if (arguments == null
                || arguments.length()
                        > (GPA_GOAL_TOOL.equals(toolName)
                                ? MAXIMUM_GPA_ARGUMENT_CHARACTERS
                                : PREREQUISITE_TOOL.equals(toolName) || GRADUATION_TOOL.equals(toolName)
                                        ? MAXIMUM_PREREQUISITE_ARGUMENT_CHARACTERS
                                        : 5000)) throw new IllegalArgumentException();
        var parsedArguments = objectMapper.readTree(arguments);
        if (!parsedArguments.isObject()) throw new IllegalArgumentException();
        // PROFILE_TOOL không nhận tham số, KNOWLEDGE_SEARCH_TOOL_NAME yêu cầu query hợp lệ.
        if (PROFILE_TOOL.equals(toolName) || PROGRESS_TOOL.equals(toolName)) {
            if (!parsedArguments.isEmpty()) throw new IllegalArgumentException();
            return "{}";
        }
        if (GPA_GOAL_TOOL.equals(toolName)) return canonicalGpaArguments(parsedArguments);
        if (PREREQUISITE_TOOL.equals(toolName)) return canonicalPrerequisiteArguments(parsedArguments);
        if (EXAM_SCORE_TOOL.equals(toolName)) return canonicalExamArguments(parsedArguments);
        if (GRADUATION_TOOL.equals(toolName)) return canonicalGraduationArguments(parsedArguments);
        if (parsedArguments.size() != 1
                || !parsedArguments.has("query")
                || !parsedArguments.get("query").isString()) throw new IllegalArgumentException();
        String query = parsedArguments.get("query").asString();
        if (query.isBlank() || query.length() > 2000) throw new IllegalArgumentException();
        query = AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(query));
        return objectMapper.writeValueAsString(Map.of("query", query));
    }

    private String toolDisplayMessage(String toolName) {
        return switch (toolName) {
            case PROGRESS_TOOL -> "Đang tổng hợp kết quả và diễn biến học tập…";
            case GRADUATION_TOOL -> "Đang phân tích mục tiêu GPA tốt nghiệp…";
            case PREREQUISITE_TOOL -> "Đang phân tích tiên quyết và các môn bị ảnh hưởng…";
            case EXAM_SCORE_TOOL -> "Đang tính điểm thi tối thiểu theo TP1/TP2…";
            case GPA_GOAL_TOOL -> "Đang tìm phương án đạt mục tiêu GPA kỳ…";
            case KNOWLEDGE_SEARCH_TOOL_NAME -> KNOWLEDGE_SEARCH_DISPLAY_MESSAGE;
            default -> "Đang tra cứu hồ sơ học vụ cá nhân…";
        };
    }

    private final class AdvisorToolCallback implements ToolCallback {
        private final ToolCallback toolCallback;
        private final AdvisorChatExecution execution;
        private final Deque<AssistantMessage.ToolCall> pendingCalls;

        private AdvisorToolCallback(
                ToolCallback toolCallback,
                AdvisorChatExecution execution,
                Deque<AssistantMessage.ToolCall> pendingCalls) {
            this.toolCallback = toolCallback;
            this.execution = execution;
            this.pendingCalls = pendingCalls;
        }

        @Override
        public @NonNull ToolDefinition getToolDefinition() {
            return toolCallback.getToolDefinition();
        }

        @Override
        public @NonNull ToolMetadata getToolMetadata() {
            return toolCallback.getToolMetadata();
        }

        @Override
        public @NonNull String call(@NonNull String arguments) {
            // 1. Kiểm tra trạng thái thực thi và đối chiếu Tool Call với hàng đợi.
            execution.checkCanContinue();
            var call = pendingCalls.removeFirst();
            String toolName = getToolDefinition().name();
            if (!toolName.equals(call.name())) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);

            // 2. Validate arguments do AI cung cấp theo schema của từng Tool.
            String canonicalArguments;
            try {
                canonicalArguments = canonicalToolArguments(toolName, arguments);
            } catch (RuntimeException exception) {
                // Chưa chạy tool khi validation bị từ chối, không phát trace giả.
                log.warn(
                        "Tham số tool Advisor không hợp lệ: requestId={}, toolName={}",
                        execution.getRequestId(),
                        toolName);
                return "{\"error\":{\"code\":1001,\"message\":\"Arguments không hợp lệ; chỉ dùng đúng schema tool.\"}}";
            }

            // 3. Chuẩn hóa thông tin Tool Call và ghi nhận sự kiện bắt đầu thực thi.
            // ID từ provider vẫn có thể thiếu ở runtime dù DTO của Spring AI khai báo non-null.
            String providerToolCallId = call.id();
            String traceCallId = StringUtils.hasText(providerToolCallId)
                    ? providerToolCallId
                    : UUID.randomUUID().toString();
            execution.startTool(traceCallId, toolName, canonicalArguments, toolDisplayMessage(toolName));
            return executeToolCall(traceCallId, toolName, canonicalArguments);
        }

        private String executeToolCall(String traceCallId, String toolName, String canonicalArguments) {
            // 4. Thực thi Tool tương ứng để lấy dữ liệu học vụ.
            try {
                execution.recordToolCallStarted(toolName);
                // 5. Kiểm tra trạng thái, serialize kết quả và ghi nhận Tool hoàn thành.
                String toolJson = toolCallback.call(canonicalArguments);
                execution.checkCanContinue();
                execution.completeTool(traceCallId, toolName);
                // Model chỉ cần đầu vào/kết luận để điều phối; bảng và chuỗi đầy đủ vẫn giữ trong execution cho FE/lịch
                // sử.
                if (PREREQUISITE_TOOL.equals(toolName) && execution.getPrerequisiteImpact() != null)
                    return objectMapper.writeValueAsString(prerequisiteContext(execution.getPrerequisiteImpact()));
                if (EXAM_SCORE_TOOL.equals(toolName) && execution.getExamScore() != null)
                    return objectMapper.writeValueAsString(examContext(execution.getExamScore()));
                if (PROGRESS_TOOL.equals(toolName) && execution.getAcademicProgress() != null)
                    return objectMapper.writeValueAsString(progressContext(execution.getAcademicProgress()));
                if (GRADUATION_TOOL.equals(toolName) && execution.getGraduationGoal() != null)
                    return objectMapper.writeValueAsString(graduationContext(execution.getGraduationGoal()));
                return toolJson;

                // 6. Lan truyền exception nếu Agent bị yêu cầu dừng thực thi.
            } catch (AdvisorExecutionStoppedException exception) {
                throw exception;

                // 7. Xử lý lỗi trong quá trình thực thi Tool và ghi nhận Tool thất bại.
            } catch (RuntimeException exception) {
                execution.checkCanContinue();
                return handleToolFailure(traceCallId, toolName, exception);
            }
        }

        private String handleToolFailure(String traceCallId, String toolName, RuntimeException exception) {
            // Spring AI bọc lỗi từ method @Tool; lấy lại nguyên nhân để giữ mã lỗi và quy tắc dừng hiện có.
            Throwable toolFailure = exception;
            while (toolFailure instanceof ToolExecutionException && toolFailure.getCause() != null) {
                toolFailure = toolFailure.getCause();
            }
            if (toolFailure instanceof AdvisorExecutionStoppedException stoppedException) throw stoppedException;
            int code = toolFailure instanceof BaseException businessException
                    ? businessException.getErrorCode().getCode()
                    : ErrorCode.AI_SERVICE_UNAVAILABLE.getCode();
            execution.failTool(traceCallId, toolName, code);

            // 8. Dừng Agent nếu gặp lỗi xác thực hoặc phân quyền.
            if (code == ErrorCode.UNAUTHENTICATED.getCode()
                    || code == ErrorCode.UNAUTHORIZED.getCode()
                    || code == ErrorCode.FIRST_LOGIN_REQUIRED.getCode())
                throw new AiAssistantException(ErrorCode.UNAUTHENTICATED);

            // 9. Trả thông tin lỗi cho AI để tránh suy đoán dữ liệu khi Tool thất bại.
            return objectMapper.writeValueAsString(Map.of(
                    "error", Map.of("code", code, "message", "Chưa lấy được dữ liệu, không được suy đoán kết quả.")));
        }
    }

    private String canonicalGraduationArguments(JsonNode arguments) {
        if (arguments.size() != 3
                || !arguments.has("electiveCourseReferences")
                || !arguments.get("electiveCourseReferences").isArray()
                || arguments.get("electiveCourseReferences").size() > GraduationGoalRequest.MAXIMUM_ELECTIVE_REFERENCES
                || !arguments.has("electiveSelectionConfirmed")
                || !arguments.get("electiveSelectionConfirmed").isBoolean()
                || !arguments.has("resetPlan")
                || !arguments.get("resetPlan").isBoolean()) throw new IllegalArgumentException();
        var references = new ArrayList<String>();
        for (var reference : arguments.get("electiveCourseReferences")) {
            if (!reference.isString()
                    || reference.asString().isBlank()
                    || reference.asString().length() > 255) throw new IllegalArgumentException();
            references.add(AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())));
        }
        return objectMapper.writeValueAsString(Map.of(
                "electiveCourseReferences",
                references,
                "electiveSelectionConfirmed",
                arguments.get("electiveSelectionConfirmed").booleanValue(),
                "resetPlan",
                arguments.get("resetPlan").booleanValue()));
    }

    private Map<String, Object> progressContext(AcademicProgressResponse progress) {
        if (progress == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("historyComplete", progress.historyComplete());
        context.put("cumulativeGpa", progress.cumulativeGpa());
        context.put("accumulatedCredits", progress.accumulatedCredits());
        context.put("creditsToRequirement", progress.creditsToRequirement());
        context.put("latestFailedCredits", progress.latestFailedCredits());
        context.put("observedRetakenSubjectCount", progress.observedRetakenSubjectCount());
        context.put("completedSemesterGpaChange", progress.completedSemesterGpaChange());
        context.put("semesterCount", progress.semesters().size());
        context.put("latestFailedCourseCount", progress.latestFailedCourses().size());
        context.put(
                "semesters",
                progress.semesters().stream()
                        .limit(MAXIMUM_PROGRESS_SEMESTERS_IN_CONTEXT)
                        .toList());
        context.put(
                "latestFailedCourses",
                progress.latestFailedCourses().stream()
                        .limit(MAXIMUM_FAILED_COURSES_IN_CONTEXT)
                        .toList());
        context.put("calculatedAt", progress.calculatedAt());
        context.put("scopeNotice", progress.scopeNotice());
        context.put("message", progress.message());
        return context;
    }

    private Map<String, Object> graduationContext(GraduationGoalResponse goal) {
        if (goal == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", goal.status());
        context.put("curriculumId", goal.curriculumId());
        context.put("targetGpa", goal.targetGpa());
        context.put("electiveCourseReferences", goal.electiveCourseReferences());
        context.put("electiveSelectionConfirmed", goal.electiveSelectionConfirmed());
        context.put("pendingElectiveCourseReferences", goal.pendingElectiveCourseReferences());
        context.put(
                "availableElectiveCourses",
                goal.availableElectiveCourses().stream()
                        .limit(MAXIMUM_ELECTIVES_IN_CONTEXT)
                        .toList());
        context.put("remainingCourseCount", goal.remainingCourses().size());
        context.put("remainingCredits", goal.remainingCredits());
        context.put("requiredAverageGrade4", goal.requiredAverageGrade4());
        context.put("maximumPossibleGpa", goal.maximumPossibleGpa());
        context.put("meetsTargetAtMaximum", goal.meetsTargetAtMaximum());
        context.put("calculatedAt", goal.calculatedAt());
        context.put("scopeNotice", goal.scopeNotice());
        context.put("message", goal.message());
        return context;
    }

    private String canonicalPrerequisiteArguments(JsonNode arguments) {
        if (arguments.size() != 2
                || !arguments.has("scope")
                || !arguments.get("scope").isString()
                || !arguments.has("courseReferences")
                || !arguments.get("courseReferences").isArray()
                || arguments.get("courseReferences").size() > PrerequisiteImpactRequest.MAXIMUM_COURSE_REFERENCES)
            throw new IllegalArgumentException();
        var scope = PrerequisiteAnalysisScope.valueOf(arguments.get("scope").asString());
        var references = new ArrayList<String>();
        for (var reference : arguments.get("courseReferences")) {
            if (!reference.isString()
                    || reference.asString().isBlank()
                    || reference.asString().length() > 255) throw new IllegalArgumentException();
            references.add(AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())));
        }
        if (scope == PrerequisiteAnalysisScope.SEMESTER_OVERVIEW && !references.isEmpty())
            throw new IllegalArgumentException();
        return objectMapper.writeValueAsString(Map.of("scope", scope, "courseReferences", references));
    }

    private String canonicalExamArguments(JsonNode arguments) {
        for (String field : arguments.propertyNames())
            if (!Set.of("componentScore1", "componentScore2", "targetGradeLetter", "resetInputs")
                    .contains(field)) throw new IllegalArgumentException();
        if (!arguments.has("resetInputs") || !arguments.get("resetInputs").isBoolean())
            throw new IllegalArgumentException();
        var canonical = new LinkedHashMap<String, Object>();
        var targetLetter = arguments.get("targetGradeLetter");
        if (targetLetter != null
                && !targetLetter.isNull()
                && (!targetLetter.isString() || targetLetter.asString().length() > 10))
            throw new IllegalArgumentException();
        canonical.put(
                "targetGradeLetter",
                targetLetter == null || targetLetter.isNull()
                        ? null
                        : AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(targetLetter.asString())));
        for (String field : List.of("componentScore1", "componentScore2")) {
            var score = arguments.get(field);
            if (score != null && !score.isNull() && !score.isNumber()) throw new IllegalArgumentException();
            canonical.put(field, score == null || score.isNull() ? null : score.decimalValue());
        }
        canonical.put("resetInputs", arguments.get("resetInputs").booleanValue());
        return objectMapper.writeValueAsString(canonical);
    }

    private Map<String, Object> gpaContext(GpaGoalResponse goal) {
        if (goal == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", goal.status());
        context.put("semester", goal.snapshot() == null ? null : goal.snapshot().semester());
        context.put("conditions", goal.conditions());
        context.put("pendingConditions", goal.pendingConditions());
        context.put("calculatedAt", goal.calculatedAt());
        context.put("message", goal.message());
        return context;
    }

    private Map<String, Object> prerequisiteContext(PrerequisiteImpactResponse response) {
        if (response == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", response.status());
        context.put("scope", response.scope());
        context.put("semester", response.semester());
        context.put("courseReferences", response.courseReferences());
        context.put("pendingCourseReferences", response.pendingCourseReferences());
        context.put("historyComplete", response.historyComplete());
        context.put("graphComplete", response.graphComplete());
        context.put("prerequisiteStatus", response.prerequisiteStatus());
        context.put("impactStatus", response.impactStatus());
        context.put(
                "subjects",
                response.courses().stream()
                        .map(course -> Map.of(
                                "subject",
                                course.subject(),
                                "directImpactCount",
                                course.directImpacts().size(),
                                "indirectImpactCount",
                                course.indirectImpacts().size(),
                                "failureAssumptionApplicable",
                                course.failureAssumptionApplicable()))
                        .toList());
        context.put("calculatedAt", response.calculatedAt());
        context.put("message", response.message());
        return context;
    }

    private Map<String, Object> examContext(MinimumExamScoreResponse response) {
        if (response == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", response.status());
        context.put("componentScore1", response.componentScore1());
        context.put("componentScore2", response.componentScore2());
        context.put("targetGradeLetter", response.targetGradeLetter());
        context.put("processScore", response.processScore());
        context.put("minimumExamScore", response.minimumExamScore());
        context.put("minimumExamScoreTwoDecimals", response.minimumExamScoreTwoDecimals());
        context.put("maximumCourseScore10", response.maximumCourseScore10());
        context.put("calculatedAt", response.calculatedAt());
        context.put("message", response.message());
        return context;
    }
}
