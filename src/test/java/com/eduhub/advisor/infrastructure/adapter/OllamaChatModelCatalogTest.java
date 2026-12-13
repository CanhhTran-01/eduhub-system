package com.eduhub.advisor.infrastructure.adapter;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

import com.eduhub.advisor.api.dto.response.AdvisorChatConfigResponse.ChatModelResponse;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.shared.exception.ErrorCode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OllamaChatModelCatalogTest {
    private static final String OLLAMA_URL = "http://ollama.test";
    private final RestClient.Builder restClient = RestClient.builder().baseUrl(OLLAMA_URL);
    private final MockRestServiceServer ollama =
            MockRestServiceServer.bindTo(restClient).build();
    private final OllamaChatModelCatalog modelCatalog = new OllamaChatModelCatalog(restClient.build());

    @Test
    void chatConfigFiltersEmbeddingRemoteAndModelsWithoutTools() {
        ollama.expect(requestTo(OLLAMA_URL + "/api/tags"))
                .andRespond(withSuccess(
                        """
                        {"models":[
                          {"name":"bge-m3:latest"},{"name":"embeddinggemma:300m"},
                          {"name":"qwen3:8b"},{"name":"qwen3:4b"},{"name":"qwen3.5:9b"},
                          {"name":"plain-chat:latest"},{"name":"cloud-alias","remote_model":"qwen3:cloud"}
                        ]}
                        """,
                        MediaType.APPLICATION_JSON));
        expectModelDetails(
                "plain-chat:latest", """
                {"capabilities":["completion"]}
                """);
        expectModelDetails(
                "qwen3.5:9b",
                """
                {"capabilities":["completion","tools","thinking"],"thinking":{"values":[true,false]}}
                """);
        expectModelDetails(
                "qwen3:4b", """
                {"capabilities":["completion","tools","thinking"]}
                """);
        expectModelDetails(
                "qwen3:8b", """
                {"capabilities":["completion","tools","thinking"]}
                """);

        var config = modelCatalog.findChatConfig("qwen3:8b", false);

        assertThat(config.defaultModel()).isEqualTo("qwen3:8b");
        assertThat(config.thinkDefault()).isFalse();
        assertThat(config.models())
                .containsExactly(
                        new ChatModelResponse("qwen3.5:9b", true),
                        new ChatModelResponse("qwen3:4b", true),
                        new ChatModelResponse("qwen3:8b", true));
        ollama.verify();
    }

    @Test
    void resolvingOneInstalledModelSupportsTheLatestAliasButNotNamedThinkingLevels() {
        ollama.expect(requestTo(OLLAMA_URL + "/api/tags"))
                .andRespond(withSuccess(
                        """
                        {"models":[{"name":"another-chat"},{"name":"gpt-oss:latest"}]}
                        """,
                        MediaType.APPLICATION_JSON));
        expectModelDetails(
                "gpt-oss:latest",
                """
                {"capabilities":["completion","tools","thinking"],"thinking":{"values":["low","medium","high"]}}
                """);

        assertThat(modelCatalog.findChatModel("gpt-oss")).contains(new ChatModelResponse("gpt-oss:latest", false));
        ollama.verify();
    }

    @Test
    void rejectsAnInstalledModelWithoutToolsAsAChatModel() {
        ollama.expect(requestTo(OLLAMA_URL + "/api/tags"))
                .andRespond(withSuccess(
                        """
                        {"models":[{"name":"completion-only:latest"}]}
                        """,
                        MediaType.APPLICATION_JSON));
        expectModelDetails(
                "completion-only:latest", """
                {"capabilities":["completion"]}
                """);

        assertThat(modelCatalog.findChatModel("completion-only")).isEmpty();
        ollama.verify();
    }

    @Test
    void mapsCatalogFailureToTheExistingUnavailableError() {
        ollama.expect(requestTo(OLLAMA_URL + "/api/tags")).andRespond(withServerError());

        assertThatThrownBy(() -> modelCatalog.findChatConfig("qwen3:8b", false))
                .isInstanceOfSatisfying(AiAssistantException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.AI_SERVICE_UNAVAILABLE));
        ollama.verify();
    }

    private void expectModelDetails(String modelName, String response) {
        ollama.expect(requestTo(OLLAMA_URL + "/api/show"))
                .andExpect(jsonPath("$.model").value(modelName))
                .andRespond(withSuccess(response, MediaType.APPLICATION_JSON));
    }
}
