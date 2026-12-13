package com.eduhub.advisor.infrastructure.config;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.concurrent.Semaphore;
import org.springframework.ai.model.ollama.autoconfigure.OllamaConnectionDetails;
import org.springframework.ai.ollama.api.OllamaApi;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.client.reactive.JdkClientHttpConnector;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.*;
import org.springframework.web.client.DefaultResponseErrorHandler;
import org.springframework.web.client.RestClient;
import org.springframework.web.reactive.function.client.WebClient;

@Configuration
@EnableScheduling
@EnableConfigurationProperties({AiRagProperties.class, AiAdvisorProperties.class})
public class AiConfiguration {
    private static final Duration MODEL_CONNECT_TIMEOUT = Duration.ofSeconds(5);

    @Bean
    Semaphore aiAdvisorCapacity(AiAdvisorProperties properties) {
        return new Semaphore(properties.getMaximumConcurrentRequests());
    }

    @Bean
    RestClient ollamaRestClient(OllamaConnectionDetails connectionDetails, AiRagProperties properties) {
        var requestFactory = new JdkClientHttpRequestFactory(createModelHttpClient());
        requestFactory.setReadTimeout(properties.getRequestTimeout());
        return RestClient.builder()
                .baseUrl(connectionDetails.getBaseUrl())
                .requestFactory(requestFactory)
                .build();
    }

    @Bean
    OllamaApi ollamaApi(
            OllamaConnectionDetails connectionDetails,
            @Qualifier("ollamaRestClient") RestClient ollamaRestClient,
            AiRagProperties properties) {
        // Chat, embedding và tra cứu model dùng chung URL và timeout của client HTTP.
        var streamingConnector = new JdkClientHttpConnector(createModelHttpClient());
        streamingConnector.setReadTimeout(properties.getRequestTimeout());
        return OllamaApi.builder()
                .baseUrl(connectionDetails.getBaseUrl())
                .restClientBuilder(ollamaRestClient.mutate())
                .webClientBuilder(WebClient.builder().clientConnector(streamingConnector))
                .responseErrorHandler(new DefaultResponseErrorHandler())
                .build();
    }

    @Bean(defaultCandidate = false)
    WebClient intentRoutingWebClient() {
        return WebClient.builder()
                .clientConnector(new JdkClientHttpConnector(createModelHttpClient()))
                .build();
    }

    private HttpClient createModelHttpClient() {
        return HttpClient.newBuilder().connectTimeout(MODEL_CONNECT_TIMEOUT).build();
    }

    @Bean
    ThreadPoolTaskExecutor aiAdvisorExecutor(AiAdvisorProperties properties) {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(properties.getMaximumConcurrentRequests());
        executor.setMaxPoolSize(properties.getMaximumConcurrentRequests());
        executor.setQueueCapacity(0);
        executor.setThreadNamePrefix("ai-advisor-");
        executor.setWaitForTasksToCompleteOnShutdown(false);
        return executor;
    }

    // Scheduler riêng cho deadline/heartbeat, không thay scheduler mặc định của module khác.
    @Bean(defaultCandidate = false)
    ThreadPoolTaskScheduler aiAdvisorLifecycleScheduler() {
        var scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(2);
        scheduler.setThreadNamePrefix("ai-advisor-lifecycle-");
        return scheduler;
    }

    @Bean
    ThreadPoolTaskExecutor knowledgeIngestionExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(0);
        executor.setThreadNamePrefix("knowledge-ingestion-");
        executor.setWaitForTasksToCompleteOnShutdown(false);
        return executor;
    }

    // Scheduler này chỉ phục vụ worker AI, không thay scheduler mặc định của notification/scheduling.
    @Bean(defaultCandidate = false)
    ThreadPoolTaskScheduler knowledgeIngestionScheduler() {
        var scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("knowledge-poll-");
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        return scheduler;
    }
}
