package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort.ChatRoutingDecision;
import com.eduhub.advisor.application.port.AiAdvisorModelPort.ConversationExchange;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.shared.exception.ErrorCode;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Đọc luồng phân loại, phát phần xem trước và xác nhận quyết định trước khi chạy nhánh xử lý. */
@Component
@Slf4j(topic = SpringAiAdvisorModelAdapter.MODEL_ADAPTER_LOG_CATEGORY)
class AdvisorIntentRouter {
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

    private final ObjectMapper objectMapper;
    private final AiAdvisorProperties properties;
    private final IntentRoutingApiClient intentRoutingApiClient;
    private final AdvisorModelContext modelContext;
    private final Duration modelRequestTimeout;

    AdvisorIntentRouter(
            ObjectMapper objectMapper,
            AiAdvisorProperties properties,
            IntentRoutingApiClient intentRoutingApiClient,
            AdvisorModelContext modelContext,
            AiRagProperties ragProperties) {
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.intentRoutingApiClient = intentRoutingApiClient;
        this.modelContext = modelContext;
        this.modelRequestTimeout = ragProperties.getRequestTimeout();
    }

    ChatRoutingDecision classify(AdvisorChatExecution execution, List<ConversationExchange> history) {
        IntentRoutingApiClient.RoutingModel routingModel;
        String systemPrompt;
        try {
            routingModel = intentRoutingApiClient.requireRoutingModel();
            systemPrompt = properties.requireIntentRouterPrompt();
        } catch (AiAssistantConfigurationException invalidConfiguration) {
            throw rejectRoutingConfiguration(execution, invalidConfiguration);
        }
        int outputTokens = Math.min(MAXIMUM_ROUTING_OUTPUT_TOKENS, execution.getMaximumOutputTokens());
        var context = modelContext.createQuestionContext(execution);
        context.put("history", history);
        String questionContext = objectMapper.writeValueAsString(context);
        var messages = List.<Message>of(new SystemMessage(systemPrompt), new UserMessage(questionContext));
        execution.beforeIntentClassificationCall(
                routingModel.modelId(), modelContext.serializeBudgetContext(messages, List.of()), outputTokens);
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
            boolean modelTimedOut = execution.recordModelTimeoutIfPresent(apiFailure);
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
                                    execution.publishTextPreview(replyText, publishedOutOfScopeReply);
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
}
