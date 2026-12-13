package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ModelUsage;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.shared.exception.ErrorCode;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Gọi API phân loại và chuyển sự kiện của nhà cung cấp thành văn bản, trạng thái và số token. */
@Component
@Slf4j
public class IntentRoutingApiClient {
    private static final String DEEPSEEK_RESPONSES_URL = "https://api.deepseek.com/responses";
    private static final String GEMINI_STREAM_URL =
            "https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse";
    private static final Pattern MODEL_ID = Pattern.compile("[a-zA-Z0-9][a-zA-Z0-9._-]*");

    private final WebClient webClient;
    private final ObjectMapper objectMapper;
    private final AiAdvisorProperties properties;

    public IntentRoutingApiClient(
            @Qualifier("intentRoutingWebClient") WebClient webClient,
            ObjectMapper objectMapper,
            AiAdvisorProperties properties) {
        this.webClient = webClient;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    RoutingModel requireRoutingModel() {
        String configuredModel = properties.getRoutingModel();
        if (configuredModel == null) throw invalidRoutingModel();
        String[] modelParts = configuredModel.strip().split("/", 2);
        if (modelParts.length != 2 || !MODEL_ID.matcher(modelParts[1]).matches()) throw invalidRoutingModel();
        var provider =
                switch (modelParts[0]) {
                    case "deepseek" -> Provider.DEEPSEEK;
                    case "gemini" -> Provider.GEMINI;
                    default -> throw invalidRoutingModel();
                };
        return new RoutingModel(provider, modelParts[1]);
    }

    Flux<RoutingChunk> stream(
            RoutingModel routingModel,
            String systemPrompt,
            String questionContext,
            ObjectNode schema,
            int outputTokens) {
        String apiKey = requireApiKey();
        return switch (routingModel.provider()) {
            case DEEPSEEK -> requestStream(
                            webClient
                                    .post()
                                    .uri(DEEPSEEK_RESPONSES_URL)
                                    .headers(headers -> headers.setBearerAuth(apiKey)),
                            Map.of(
                                    "model",
                                    routingModel.modelId(),
                                    "instructions",
                                    systemPrompt,
                                    "input",
                                    questionContext,
                                    "reasoning",
                                    Map.of("effort", "none"),
                                    "text",
                                    Map.of(
                                            "format",
                                            Map.of("type", "json_schema", "name", "advisor_routing", "schema", schema)),
                                    "max_output_tokens",
                                    outputTokens,
                                    "stream",
                                    true))
                    .mapNotNull(this::decodeDeepSeekEvent);
            case GEMINI -> requestStream(
                            webClient
                                    .post()
                                    .uri(GEMINI_STREAM_URL, routingModel.modelId())
                                    .header("x-goog-api-key", apiKey),
                            Map.of(
                                    "systemInstruction", Map.of("parts", List.of(Map.of("text", systemPrompt))),
                                    "contents",
                                            List.of(Map.of(
                                                    "role", "user", "parts", List.of(Map.of("text", questionContext)))),
                                    "generationConfig",
                                            Map.of(
                                                    "responseMimeType",
                                                    "application/json",
                                                    "responseJsonSchema",
                                                    geminiSchema(schema),
                                                    "maxOutputTokens",
                                                    outputTokens)))
                    .map(this::decodeGeminiEvent);
        };
    }

    private Flux<JsonNode> requestStream(WebClient.RequestBodySpec request, Map<String, ?> requestBody) {
        return request.contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .bodyValue(requestBody)
                .retrieve()
                .onStatus(status -> !status.is2xxSuccessful(), response -> {
                    // Nội dung lỗi từ nhà cung cấp có thể lặp lại dữ liệu đã gửi.
                    log.warn(
                            "API phân loại từ chối yêu cầu: httpStatus={}",
                            response.statusCode().value());
                    return Mono.just(new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE));
                })
                .bodyToFlux(String.class)
                .map(objectMapper::readTree);
    }

    private ObjectNode geminiSchema(ObjectNode schema) {
        var compatibleSchema = schema.deepCopy();
        // Giữ thứ tự lời mở đầu, phân loại và chuyển giao khi Gemini sinh JSON qua stream.
        compatibleSchema.set("propertyOrdering", schema.path("required").deepCopy());
        var fields = (ObjectNode) compatibleSchema.get("properties");
        removeStringLengthBounds(fields);
        var routing = (ObjectNode) fields.get("routing");
        var branches = routing.remove("oneOf");
        // Mỗi nhánh có action riêng nên anyOf vẫn chọn đúng một kiểu đầu ra.
        routing.set("anyOf", branches);
        for (var branch : branches) {
            var branchFields = (ObjectNode) branch.get("properties");
            if (branchFields.has("outOfScopeMessage")) {
                // Nhận action trước lời đáp để backend phát khi Gemini đang sinh văn bản.
                ((ObjectNode) branch)
                        .set("propertyOrdering", branch.path("required").deepCopy());
            }
            removeStringLengthBounds(branchFields);
        }
        return compatibleSchema;
    }

    private void removeStringLengthBounds(ObjectNode fields) {
        // Schema Gemini dùng tập con JSON Schema và bỏ các từ khóa giới hạn độ dài chuỗi.
        for (var field : fields) {
            if (field instanceof ObjectNode fieldSchema) fieldSchema.remove(List.of("minLength", "maxLength"));
        }
    }

    private RoutingChunk decodeDeepSeekEvent(JsonNode event) {
        return switch (event.path("type").asString()) {
            case "response.output_text.delta" -> new RoutingChunk(
                    event.path("delta").asString(), null, false);
            case "response.completed" -> {
                var usage = event.path("response").path("usage");
                yield new RoutingChunk(
                        "",
                        modelUsage(
                                usage.path("input_tokens").asInt(0),
                                usage.path("output_tokens").asInt(0)),
                        true);
            }
            case "response.failed", "response.incomplete", "error" -> throw new AiAssistantException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE);
            default -> null;
        };
    }

    private RoutingChunk decodeGeminiEvent(JsonNode event) {
        var candidate = event.path("candidates").path(0);
        String finishReason = candidate.path("finishReason").asString();
        boolean completed = "STOP".equals(finishReason);
        if (!completed && !finishReason.isEmpty() && !"FINISH_REASON_UNSPECIFIED".equals(finishReason))
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        var text = new StringBuilder();
        for (var part : candidate.path("content").path("parts")) {
            if (!part.path("thought").asBoolean(false))
                text.append(part.path("text").asString());
        }
        var usage = event.path("usageMetadata");
        int outputTokens = usage.path("candidatesTokenCount").asInt(0)
                + usage.path("thoughtsTokenCount").asInt(0);
        return new RoutingChunk(
                text.toString(), modelUsage(usage.path("promptTokenCount").asInt(0), outputTokens), completed);
    }

    private static ModelUsage modelUsage(int inputTokens, int outputTokens) {
        if (inputTokens <= 0 && outputTokens <= 0) return null;
        return new ModelUsage(inputTokens > 0 ? inputTokens : null, outputTokens > 0 ? outputTokens : null, null, null);
    }

    private String requireApiKey() {
        String apiKey = properties.getRoutingApiKey();
        if (apiKey == null || apiKey.isBlank())
            throw new AiAssistantConfigurationException("Thiếu hoặc trống biến AI_ROUTING_API_KEY");
        return apiKey.strip();
    }

    private static AiAssistantConfigurationException invalidRoutingModel() {
        return new AiAssistantConfigurationException(
                "AI_ROUTING_MODEL phải có dạng deepseek/<model-id> hoặc gemini/<model-id>");
    }

    enum Provider {
        DEEPSEEK,
        GEMINI
    }

    record RoutingModel(Provider provider, String modelId) {}

    record RoutingChunk(String text, ModelUsage usage, boolean completed) {}
}
