package com.eduhub.advisor.infrastructure.config;

import static org.assertj.core.api.Assertions.*;

import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import jakarta.validation.Validation;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

class AiConfigurationTest {
    @Test
    void advisorChecksTrackedRequestCapacityWithoutRelyingOnBeanValidation() {
        var properties = new AiAdvisorProperties();
        properties.setMaximumTrackedRequests(8);
        properties.setMaximumConcurrentRequests(8);
        assertThat(properties.isResourceConfigurationValid()).isTrue();

        properties.setMaximumTrackedRequests(7);
        assertThat(properties.isResourceConfigurationValid()).isFalse();

        properties.setMaximumTrackedRequests(8);
        properties.setMaximumConcurrentRequests(9);
        assertThat(properties.isResourceConfigurationValid()).isFalse();
    }

    @Test
    void advisorChecksCombinedTokenReservationWithoutIntegerOverflow() {
        var properties = new AiAdvisorProperties();
        properties.setMaximumTotalTokens(properties.getMaximumContextTokens() + properties.getMaximumOutputTokens());
        assertThat(properties.isResourceConfigurationValid()).isTrue();

        properties.setMaximumTotalTokens(properties.getMaximumTotalTokens() - 1);
        assertThat(properties.isResourceConfigurationValid()).isFalse();

        properties.setMaximumContextTokens(Integer.MAX_VALUE);
        properties.setMaximumTotalTokens(Integer.MAX_VALUE);
        assertThat(properties.isResourceConfigurationValid()).isFalse();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"PT0S", "PT0.999S", "PT14M59.000000001S"})
    void advisorRejectsMissingOrUnsupportedExecutionTimeout(String configuredTimeout) {
        var properties = new AiAdvisorProperties();
        properties.setExecutionTimeout(configuredTimeout == null ? null : Duration.parse(configuredTimeout));
        assertThat(properties.isResourceConfigurationValid()).isFalse();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"PT0S", "PT59.999S", "PT1H0.000000001S"})
    void advisorRejectsMissingOrUnsupportedRequestRetention(String configuredRetention) {
        var properties = new AiAdvisorProperties();
        properties.setRequestRetention(configuredRetention == null ? null : Duration.parse(configuredRetention));
        assertThat(properties.isResourceConfigurationValid()).isFalse();
    }

    @ParameterizedTest
    @CsvSource({"PT1S, PT1M", "PT14M59S, PT1H"})
    void advisorAcceptsSupportedDurationBoundaries(String configuredTimeout, String configuredRetention) {
        var properties = new AiAdvisorProperties();
        properties.setExecutionTimeout(Duration.parse(configuredTimeout));
        properties.setRequestRetention(Duration.parse(configuredRetention));
        assertThat(properties.isResourceConfigurationValid()).isTrue();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void advisorRejectsMissingAcademicAgentPromptBeforeCallingModel(String academicAgentPrompt) {
        var properties = new AiAdvisorProperties();
        properties.getPrompts().setAcademicAgent(academicAgentPrompt);
        assertThatThrownBy(properties::requireAcademicAgentPrompt)
                .isInstanceOf(AiAssistantConfigurationException.class)
                .hasMessageContaining("eduhub.ai.advisor.prompts.academic-agent");
    }

    @Test
    void embeddingConfigurationRejectsMismatchedModelDimensions() {
        var properties = new AiRagProperties();
        assertThat(properties.isEmbeddingConfigurationValid()).isTrue();

        properties.setEmbeddingModel("embeddinggemma:300m");
        assertThat(properties.isEmbeddingConfigurationValid()).isFalse();

        properties.setEmbeddingDimensions(768);
        assertThat(properties.isEmbeddingConfigurationValid()).isTrue();
    }

    @Test
    void overlapMustLeaveRoomForNewTokens() {
        var properties = new AiRagProperties();
        properties.setChunkOverlap(0);
        assertThat(properties.isChunkOverlapValid()).isTrue();

        properties.setChunkOverlap(properties.getChunkSize());
        assertThat(properties.isChunkOverlapValid()).isFalse();
    }

    @Test
    void applicationYamlBindsValidAiSettingsWithoutStartingApplicationContext() throws Exception {
        var environment = new MockEnvironment();
        for (var source :
                new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yaml"))) {
            environment.getPropertySources().addLast(source);
        }
        assertThat(environment.getProperty("eduhub.ai.rag.memory-exchange-limit", Integer.class))
                .isEqualTo(5);
        environment.setProperty("eduhub.ai.rag.memory-exchange-limit", "7");
        var properties = Binder.get(environment)
                .bind("eduhub.ai.rag", AiRagProperties.class)
                .orElseThrow(
                        () -> new IllegalStateException("Không bind được cấu hình eduhub.ai.rag từ application.yaml"));
        assertThat(properties.getMemoryExchangeLimit()).isEqualTo(7);
        assertThat(properties.getChunkSize()).isEqualTo(800);
        assertThat(properties.getChunkOverlap()).isEqualTo(100);
        assertThat(properties.getFallbackMessage()).isNotBlank();
        assertThat(properties.getEmbeddingModel()).isEqualTo("bge-m3");
        assertThat(properties.getEmbeddingDimensions()).isEqualTo(1024);
        assertThat(properties.getRequestTimeout()).isEqualTo(Duration.ofMinutes(10));
        assertThat(environment.getProperty("spring.ai.ollama.embedding.model")).isEqualTo("bge-m3");
        var advisor = Binder.get(environment)
                .bind("eduhub.ai.advisor", AiAdvisorProperties.class)
                .orElseThrow(() -> new IllegalStateException("Không bind được cấu hình eduhub.ai.advisor"));
        assertThat(advisor.requireIntentRouterPrompt()).startsWith("Route the current EduHub question.");
        assertThat(advisor.requireAcademicAgentPrompt()).startsWith("You are EduHub's academic advisor.");
        assertThat(advisor.requireWhatIfCommentatorPrompt()).contains("What-If Simulator");
        assertThat(advisor.requireKnowledgeAnswererPrompt()).contains("Use only the supplied passages");
        assertThat(advisor.getDefaultChatModel())
                .isEqualTo("qwen3.5:4b")
                .isEqualTo(new AiAdvisorProperties().getDefaultChatModel());
        assertThat(advisor.getRoutingModel()).isEqualTo("deepseek/deepseek-flash");
        assertThat(advisor.isThinkDefault()).isFalse();
        assertThat(advisor.getExecutionTimeout()).isEqualTo(Duration.ofSeconds(899));
        assertThat(environment.getProperty("spring.ai.ollama.chat.model")).isEqualTo(advisor.getDefaultChatModel());
        try (var validatorFactory = Validation.buildDefaultValidatorFactory()) {
            assertThat(validatorFactory.getValidator().validate(properties)).isEmpty();
            assertThat(validatorFactory.getValidator().validate(advisor)).isEmpty();
        }

        environment.setProperty("AI_ROUTING_MODEL", "gemini/gemini-2.5-flash-lite");
        environment.setProperty("AI_ROUTING_API_KEY", "gemini-test");
        var advisorWithRoutingOverride = Binder.get(environment)
                .bind("eduhub.ai.advisor", AiAdvisorProperties.class)
                .orElseThrow(() -> new IllegalStateException("Không bind được model phân loại từ biến môi trường"));
        assertThat(advisorWithRoutingOverride.getRoutingModel()).isEqualTo("gemini/gemini-2.5-flash-lite");
        assertThat(advisorWithRoutingOverride.getRoutingApiKey()).isEqualTo("gemini-test");
        assertThat(advisorWithRoutingOverride.getDefaultChatModel()).isEqualTo(advisor.getDefaultChatModel());
    }
}
