package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ModelUsage;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.shared.exception.ErrorCode;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.model.MessageAggregator;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.ollama.api.OllamaChatOptions;
import org.springframework.ai.ollama.api.ThinkOption.ThinkBoolean;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.ObjectMapper;

/**
 * Vòng do ứng dụng điều khiển để kiểm tra ngân sách trước từng model/tool call.
 * Spring AI chuyển cặp tool call và tool result sang giao thức Ollama.
 */
@Component
@Slf4j
public class SpringAiAdvisorModelAdapter implements AiAdvisorModelPort {
    // Các nhánh dùng chung danh mục log để bộ lọc chẩn đoán hiện tại nhận đủ sự kiện.
    static final String MODEL_ADAPTER_LOG_CATEGORY =
            "com.eduhub.advisor.infrastructure.adapter.SpringAiAdvisorModelAdapter";

    private static final String OLLAMA_THINKING_METADATA_KEY = "thinking";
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
    private final ObjectMapper objectMapper;
    private final AiAdvisorProperties properties;
    private final AdvisorModelContext modelContext;
    private final AdvisorIntentRouter intentRouter;
    private final AdvisorToolExecution toolExecution;
    private final AdvisorWhatIfCommentator whatIfCommentator;
    private final Duration modelRequestTimeout;

    public SpringAiAdvisorModelAdapter(
            ChatModel chatModel,
            ObjectMapper objectMapper,
            AiAdvisorProperties properties,
            AdvisorModelContext modelContext,
            AdvisorIntentRouter intentRouter,
            AdvisorToolExecution toolExecution,
            AdvisorWhatIfCommentator whatIfCommentator,
            AiRagProperties ragProperties) {
        this.chatModel = chatModel;
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.modelContext = modelContext;
        this.intentRouter = intentRouter;
        this.toolExecution = toolExecution;
        this.whatIfCommentator = whatIfCommentator;
        this.modelRequestTimeout = ragProperties.getRequestTimeout();
    }

    @Override
    public ChatRoutingDecision classify(AdvisorChatExecution execution, List<ConversationExchange> history) {
        return intentRouter.classify(execution, history);
    }

    @Override
    public String answerFromKnowledge(
            AdvisorChatExecution execution, String searchQuery, List<KnowledgePassage> passages) {
        var context = modelContext.createQuestionContext(execution);
        context.put("searchQuery", searchQuery);
        context.put("passages", passages);
        var messages = List.<Message>of(
                new SystemMessage(properties.requireKnowledgeAnswererPrompt()),
                new UserMessage(objectMapper.writeValueAsString(context)));
        var prompt = buildChatPrompt(execution, messages, List.of());
        var response = callModel(execution, prompt, List.of(), ModelPreview.ANSWER_WITH_SOURCE_LIST);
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
        var toolSession = toolExecution.startSession(execution);

        // 3. Bắt đầu vòng lặp thực thi AI Agent.
        while (true) {

            // 4. Kiểm tra giới hạn thực thi và cấu hình Model.
            execution.checkCanContinue();
            boolean offerTools = execution.shouldOfferTools();
            var offeredTools = offerTools ? toolSession.getToolCallbacks() : List.<ToolCallback>of();
            var prompt = buildChatPrompt(execution, messages, offeredTools);
            boolean lacksKnowledgeSources = preview == ModelPreview.ANSWER_WITH_SOURCE_LIST
                    && execution.getRetrievedChunks().isEmpty();
            // Agent vẫn gọi tool học vụ; chỉ phát lời giải thích xem trước khi đã có đoạn nguồn.
            var modelResponse =
                    callModel(execution, prompt, offeredTools, lacksKnowledgeSources ? ModelPreview.NONE : preview);

            // 7. Xử lý nhánh Tool Calling nếu AI yêu cầu thu thập thêm dữ liệu.
            if (modelResponse.hasToolCalls()) {
                messages = toolSession.executeModelTools(prompt, modelResponse, offerTools);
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
        var context = modelContext.createQuestionContext(execution);
        context.put("history", history);
        // Ngữ cảnh học vụ lấy từ các cặp được chọn và vẫn tính vào ngân sách toàn prompt.
        context.put("historicalGpaContext", modelContext.summarizeGpaGoal(execution.getGpaContext()));
        context.put(
                "historicalPrerequisiteContext",
                modelContext.summarizePrerequisiteImpact(execution.getPrerequisiteContext()));
        context.put("historicalExamContext", modelContext.summarizeExamScore(execution.getExamScoreContext()));
        context.put(
                "historicalProgressContext",
                modelContext.summarizeAcademicProgress(execution.getAcademicProgressContext()));
        context.put(
                "historicalGraduationContext", modelContext.summarizeGraduationGoal(execution.getGraduationContext()));
        context.put("taskSummary", taskSummary);
        context.putAll(additionalContext);
        messages.add(new UserMessage(objectMapper.writeValueAsString(context)));
        return messages;
    }

    private Prompt buildChatPrompt(AdvisorChatExecution execution, List<Message> messages, List<ToolCallback> tools) {
        // 5. Tạo Prompt, kiểm soát ngân sách và gọi Model.
        return modelContext.createOllamaPrompt(
                chatModel,
                messages,
                execution.getChatModel(),
                execution.isThinkingEnabled(),
                execution.getMaximumOutputTokens(),
                tools);
    }

    private ChatResponse callModel(
            AdvisorChatExecution execution, Prompt prompt, List<ToolCallback> tools, ModelPreview preview) {
        var options = (OllamaChatOptions) prompt.getOptions();
        execution.beforeModelCall(
                modelContext.serializeBudgetContext(prompt.getInstructions(), tools), options.getMaxTokens());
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
            boolean modelTimedOut = execution.recordModelTimeoutIfPresent(exception);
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
            publishedText = execution.publishTextPreview(draftText, publishedText);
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

    private String extractVisibleContent(ChatResponse modelResponse) {
        // 10. Xử lý nhánh Final Answer và loại bỏ nội dung suy luận của Model.
        // 11. Ghép các phần nội dung thuộc cùng Candidate thành câu trả lời hoàn chỉnh.
        // NOTE: Với Ollama, Spring AI đã trả một AssistantMessage có văn bản đầy đủ và thinking ở metadata riêng.
        return Objects.requireNonNullElse(modelResponse.getResult().getOutput().getText(), "");
    }

    @Override
    public String commentOnSimulation(String verifiedSimulationJson) {
        return whatIfCommentator.commentOnSimulation(verifiedSimulationJson);
    }

    @Override
    public void streamSimulationComment(
            String verifiedSimulationJson, Duration remainingTime, Consumer<String> onText) {
        whatIfCommentator.streamSimulationComment(verifiedSimulationJson, remainingTime, onText);
    }
}
