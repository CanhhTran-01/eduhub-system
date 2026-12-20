package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.shared.exception.ErrorCode;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Gọi model nhận xét What-If theo prompt, thời hạn và giới hạn văn bản của luồng mô phỏng. */
@Component
class AdvisorWhatIfCommentator {
    private final ChatModel chatModel;
    private final AiAdvisorProperties properties;
    private final OllamaChatModelCatalog chatModelCatalog;
    private final AdvisorModelContext modelContext;
    private final Duration modelRequestTimeout;

    AdvisorWhatIfCommentator(
            ChatModel chatModel,
            AiAdvisorProperties properties,
            OllamaChatModelCatalog chatModelCatalog,
            AdvisorModelContext modelContext,
            AiRagProperties ragProperties) {
        this.chatModel = chatModel;
        this.properties = properties;
        this.chatModelCatalog = chatModelCatalog;
        this.modelContext = modelContext;
        this.modelRequestTimeout = ragProperties.getRequestTimeout();
    }

    String commentOnSimulation(String verifiedSimulationJson) {
        var response = chatModel.call(simulationPrompt(verifiedSimulationJson));
        if (response == null || response.hasToolCalls() || response.getResults().isEmpty())
            throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        String text =
                Objects.requireNonNullElse(response.getResult().getOutput().getText(), "");
        String comment = AiContentPolicy.redactPromptText(text).strip();
        // Số liệu trong lời thoại do template BE phát; model chỉ nhận xét định tính, không thêm số chưa kiểm chứng.
        if (comment.isBlank()
                || comment.length() > properties.getMaximumSimulationCommentCharacters()
                || comment.codePoints().anyMatch(Character::isDigit)
                || comment.contains("```")
                || comment.contains("<")
                || comment.contains(">")) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        return comment.replaceAll("\\s+", " ");
    }

    void streamSimulationComment(String verifiedSimulationJson, Duration remainingTime, Consumer<String> onText) {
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
        return modelContext.createOllamaPrompt(
                chatModel,
                List.of(
                        new SystemMessage(properties.requireWhatIfCommentatorPrompt()),
                        new UserMessage(verifiedSimulationJson)),
                chatModelName,
                false,
                properties.getMaximumOutputTokens(),
                List.of());
    }
}
