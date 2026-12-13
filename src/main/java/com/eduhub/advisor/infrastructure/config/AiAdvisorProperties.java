package com.eduhub.advisor.infrastructure.config;

import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Duration;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Ngân sách tài nguyên của lát cắt Agent, độc lập quy chế học vụ và cấu hình embedding. */
@Getter
@Setter
@Validated
@ConfigurationProperties(prefix = "eduhub.ai.advisor")
public class AiAdvisorProperties {
    public static final Duration SSE_COMPLETION_GRACE_PERIOD = Duration.ofSeconds(1);
    private static final Duration MAXIMUM_EXECUTION_TIMEOUT =
            Duration.ofMinutes(15).minus(SSE_COMPLETION_GRACE_PERIOD);

    @NotBlank
    private String defaultChatModel = "qwen3.5:4b";

    @NotBlank
    private String routingModel = "deepseek/deepseek-flash";

    private String routingApiKey;

    private boolean thinkDefault;

    @Valid
    private final Prompts prompts = new Prompts();

    @Min(100)
    @Max(3000)
    private int maximumSimulationCommentCharacters = 1200;

    @Min(2)
    @Max(10)
    private int maximumModelCalls = 6;

    @Min(1)
    @Max(20)
    private int maximumToolCalls = 8;

    @Min(1)
    @Max(3)
    private int maximumIdenticalToolCalls = 2;

    @Min(1)
    @Max(8)
    private int maximumConcurrentRequests = 1;

    @Min(1000)
    private int maximumContextTokens = 12000;

    @Min(1000)
    private int maximumTotalTokens = 30000;

    @Min(100)
    @Max(4000)
    private int maximumOutputTokens = 2000;

    @Min(8)
    @Max(10000)
    private int maximumTrackedRequests = 1000;

    private Duration executionTimeout = MAXIMUM_EXECUTION_TIMEOUT;
    private Duration requestRetention = Duration.ofMinutes(10);

    public String requireIntentRouterPrompt() {
        return requirePrompt(prompts.intentRouter, "intent-router");
    }

    public String requireAcademicAgentPrompt() {
        return requirePrompt(prompts.academicAgent, "academic-agent");
    }

    public String requireWhatIfCommentatorPrompt() {
        return requirePrompt(prompts.whatIfCommentator, "what-if-commentator");
    }

    public String requireKnowledgeAnswererPrompt() {
        return requirePrompt(prompts.knowledgeAnswerer, "knowledge-answerer");
    }

    private static String requirePrompt(String prompt, String role) {
        if (prompt == null || prompt.isBlank())
            throw new AiAssistantConfigurationException("Thiếu hoặc trống cấu hình eduhub.ai.advisor.prompts." + role);
        return prompt;
    }

    @AssertTrue(message = "Ngân sách Advisor, thời hạn và dung lượng lưu trạng thái phải hợp lệ")
    public boolean isResourceConfigurationValid() {
        // NOTE: Giữ kiểm tra chéo khi method được gọi trước Bean Validation hoặc biên @Min/@Max thay đổi.
        return executionTimeout != null
                && executionTimeout.compareTo(Duration.ofSeconds(1)) >= 0
                && executionTimeout.compareTo(MAXIMUM_EXECUTION_TIMEOUT) <= 0
                && requestRetention != null
                && requestRetention.compareTo(Duration.ofMinutes(1)) >= 0
                && requestRetention.compareTo(Duration.ofHours(1)) <= 0
                && maximumTrackedRequests >= maximumConcurrentRequests
                && (long) maximumContextTokens + maximumOutputTokens <= maximumTotalTokens;
    }

    @Getter
    @Setter
    public static class Prompts {
        private String intentRouter;

        @NotBlank
        private String academicAgent;

        private String whatIfCommentator;
        private String knowledgeAnswerer;
    }
}
