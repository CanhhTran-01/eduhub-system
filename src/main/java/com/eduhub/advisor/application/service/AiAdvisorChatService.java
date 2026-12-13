package com.eduhub.advisor.application.service;

import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderAcademicProfile;
import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderAcademicProgress;
import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderExamScore;
import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderGpaGoal;
import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderGraduationGoal;
import static com.eduhub.advisor.application.service.AdvisorAcademicAnswerRenderer.renderPrerequisiteImpact;
import static com.eduhub.advisor.application.service.AdvisorChatExecution.DEADLINE_STOP_REASON;
import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_DISPLAY_MESSAGE;
import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_TOOL_NAME;

import com.eduhub.academic.domain.enums.GpaGoalStatus;
import com.eduhub.academic.domain.enums.GraduationGoalStatus;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisStatus;
import com.eduhub.advisor.api.dto.request.AdvisorChatRequest;
import com.eduhub.advisor.api.dto.response.AdvisorChatConfigResponse;
import com.eduhub.advisor.api.dto.response.AdvisorMessagePayloadResponse;
import com.eduhub.advisor.api.dto.response.AdvisorRequestStatusResponse;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort;
import com.eduhub.advisor.application.port.KnowledgeChunkPort.RetrievedChunk;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.application.service.AdvisorChatExecution.ChatUsageSnapshot;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.advisor.application.validation.AiAssistantRequestValidator;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.enums.AdvisorRequestState;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.infrastructure.adapter.AiTokenCounter;
import com.eduhub.advisor.infrastructure.adapter.OllamaChatModelCatalog;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.enrollment.domain.enums.MinimumExamScoreStatus;
import com.eduhub.shared.exception.BaseException;
import com.eduhub.shared.exception.ErrorCode;
import java.time.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.core.task.AsyncTaskExecutor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

/** Điều phối lượt SSE; không giữ transaction DB trong lúc model hoặc tool chạy. */
@Service
@Slf4j
public class AiAdvisorChatService {
    private static final String RAG_SOURCE_WARNING = "Không tìm thấy tài liệu học vụ phù hợp để đối chiếu.";
    private static final String HYBRID_SOURCE_WARNING =
            "Không tìm thấy tài liệu học vụ để đối chiếu phần giải thích quy chế. "
                    + "Bạn nên kiểm tra phần này với nguồn chính thức.";
    private static final int MAXIMUM_ACADEMIC_TEXT_CHARACTERS = 18000;
    private static final int MAXIMUM_KNOWLEDGE_TEXT_CHARACTERS = 20000;
    private static final String CAPABILITIES_MESSAGE =
            "Xin chào! Hiện tôi hỗ trợ tra cứu quy chế, xem tổng quan học vụ, tìm phương án GPA kỳ hiện tại, "
                    + "phân tích tiên quyết, tính điểm thi tối thiểu từ TP1/TP2 bạn nhập, đánh giá học tập "
                    + "và phân tích mục tiêu GPA tốt nghiệp. Bạn cần hỗ trợ nội dung nào?";
    private final AiAccessService accessService;
    private final AiAssistantRequestValidator requestValidator;
    private final ChatHistoryService historyService;
    private final AiAdvisorModelPort modelPort;
    private final AdvisorToolService toolService;
    private final AiUsageTelemetryPublisher usagePublisher;
    private final OllamaChatModelCatalog chatModelCatalog;
    private final AiQuestionRateLimiter rateLimiter;
    private final AiAdvisorProperties properties;
    private final AiRagProperties ragProperties;
    private final AiTokenCounter tokenCounter;
    private final Clock clock;
    private final AsyncTaskExecutor executor;
    private final TaskScheduler scheduler;
    private final Semaphore capacity;
    private final Map<UUID, AdvisorChatExecution> requestsById = new HashMap<>();
    private final Map<RequestIdentity, UUID> requestIdsByClientIdentity = new HashMap<>();
    private final Map<Long, AdvisorChatExecution> activeRequestsByUserId = new HashMap<>();

    public AiAdvisorChatService(
            AiAccessService accessService,
            AiAssistantRequestValidator requestValidator,
            ChatHistoryService historyService,
            AiAdvisorModelPort modelPort,
            AdvisorToolService toolService,
            AiUsageTelemetryPublisher usagePublisher,
            OllamaChatModelCatalog chatModelCatalog,
            AiQuestionRateLimiter rateLimiter,
            AiAdvisorProperties properties,
            AiRagProperties ragProperties,
            AiTokenCounter tokenCounter,
            Clock clock,
            @Qualifier("aiAdvisorExecutor") AsyncTaskExecutor executor,
            @Qualifier("aiAdvisorLifecycleScheduler") TaskScheduler scheduler,
            @Qualifier("aiAdvisorCapacity") Semaphore capacity) {
        this.accessService = accessService;
        this.requestValidator = requestValidator;
        this.historyService = historyService;
        this.modelPort = modelPort;
        this.toolService = toolService;
        this.usagePublisher = usagePublisher;
        this.chatModelCatalog = chatModelCatalog;
        this.rateLimiter = rateLimiter;
        this.properties = properties;
        this.ragProperties = ragProperties;
        this.tokenCounter = tokenCounter;
        this.clock = clock;
        this.executor = executor;
        this.scheduler = scheduler;
        this.capacity = capacity;
    }

    public AdvisorChatConfigResponse findChatConfig(Jwt principal) {
        accessService.requireStudent(principal);
        return chatModelCatalog.findChatConfig(properties.getDefaultChatModel(), properties.isThinkDefault());
    }

    public AdvisorChatExecution prepareChat(Jwt principal, AdvisorChatRequest request) {
        Long userId = accessService.requireStudent(principal).getId();
        requestValidator.validateRequest(request);
        String question = AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(request.getMessage()));
        // Ownership được kiểm tra trước khi mở SSE; model không có tham số User ID/Student ID.
        var conversation = historyService.loadConversation(userId, request.getSessionId());
        var identity = new RequestIdentity(userId, request.getClientRequestId());
        synchronized (this) {
            checkRequestAvailability(userId, identity);
        }
        // Ollama có thể phản hồi chậm. Kiểm tra model ngoài khóa registry và trước khi mở SSE.
        var chatModel = resolveChatModel(request.getModel());
        if (Boolean.TRUE.equals(request.getThink()) && !chatModel.supportsThinking()) {
            throw new AiAssistantException(
                    ErrorCode.VALIDATION_ERROR, "think", "Model đã chọn không hỗ trợ bật chế độ suy nghĩ");
        }
        boolean thinkingEnabled = chatModel.supportsThinking()
                && (request.getThink() != null ? request.getThink() : properties.isThinkDefault());
        synchronized (this) {
            checkRequestAvailability(userId, identity);
            if (!capacity.tryAcquire()) throw new AiAssistantException(ErrorCode.AI_ADVISOR_CAPACITY_EXCEEDED);
            try {
                rateLimiter.consumeQuestionAllowance(userId);
                var execution = new AdvisorChatExecution(
                        request.getClientRequestId(),
                        userId,
                        principal,
                        question,
                        conversation,
                        chatModel.name(),
                        thinkingEnabled,
                        properties,
                        tokenCounter,
                        clock);
                requestsById.put(execution.getRequestId(), execution);
                requestIdsByClientIdentity.put(identity, execution.getRequestId());
                activeRequestsByUserId.put(userId, execution);
                return execution;
            } catch (RuntimeException exception) {
                capacity.release();
                throw exception;
            }
        }
    }

    private AdvisorChatConfigResponse.ChatModelResponse resolveChatModel(String requestedModel) {
        if (requestedModel != null && requestedModel.isBlank()) {
            throw new AiAssistantException(ErrorCode.VALIDATION_ERROR, "model", "Model không được để trống");
        }
        String modelName = requestedModel == null ? properties.getDefaultChatModel() : requestedModel;
        return chatModelCatalog
                .findChatModel(modelName)
                .orElseThrow(() -> requestedModel == null
                        ? new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE)
                        : new AiAssistantException(
                                ErrorCode.VALIDATION_ERROR,
                                "model",
                                "Model chưa cài hoặc không phù hợp với trợ lý học vụ"));
    }

    private void checkRequestAvailability(Long userId, RequestIdentity identity) {
        // Kiểm tra trước và sau I/O để giữ mã lỗi request trùng và tránh nhận hai lượt cùng sinh viên.
        removeExpiredRequests();
        UUID previousRequestId = requestIdsByClientIdentity.get(identity);
        if (previousRequestId != null) throw conflictingRequest(previousRequestId);
        var active = activeRequestsByUserId.get(userId);
        if (active != null) throw conflictingRequest(active.getRequestId());
        if (activeRequestsByUserId.size() >= properties.getMaximumConcurrentRequests()
                || requestsById.size() >= properties.getMaximumTrackedRequests()
                || capacity.availablePermits() == 0)
            throw new AiAssistantException(ErrorCode.AI_ADVISOR_CAPACITY_EXCEEDED);
    }

    public void startChat(AdvisorChatExecution execution) {
        if (!execution.tryScheduleWorker()) return;
        try {
            execution.publish("agent.started", Map.of("clientRequestId", execution.getClientRequestId()));
            execution.addScheduledTask(
                    scheduler.schedule(() -> execution.limit(DEADLINE_STOP_REASON), execution.getDeadline()));
            execution.addScheduledTask(scheduler.scheduleWithFixedDelay(execution::heartbeat, Duration.ofSeconds(10)));
            executor.execute(() -> executeChat(execution));
        } catch (RuntimeException exception) {
            execution.fail(ErrorCode.AI_SERVICE_UNAVAILABLE.getCode());
            releaseActiveRequest(execution);
        }
    }

    private void executeChat(AdvisorChatExecution execution) {
        String processingStage = "CLASSIFY";
        try {
            // 1. Đăng ký worker thread và gọi AI Agent để xử lý câu hỏi.
            execution.registerWorkerThread();
            // Phân loại một lần trước khi chọn nhánh có dùng dữ liệu học vụ hoặc tra cứu tài liệu.
            var history = execution.getConversation().exchanges();
            var routing = modelPort.classify(execution, history);
            execution.checkCanContinue();
            processingStage = routing.action().name();
            execution.publishIntentClassified(routing.action());
            switch (routing.action()) {
                case ASK_CLARIFICATION -> completeAnswer(
                        execution, new AnswerContent(routing.directReplyText(), true), List.of());
                case OUT_OF_SCOPE -> completeAnswer(
                        execution, new AnswerContent(routing.directReplyText(), false), List.of());
                case RAG_ONLY -> {
                    var passages = searchAcademicKnowledgeWithProgress(execution, routing.searchQuery());
                    String modelAnswerText = passages.isEmpty()
                            ? ""
                            : modelPort.answerFromKnowledge(execution, routing.searchQuery(), passages);
                    processingStage = "VERIFY_AND_SAVE";
                    completeAnswerWithSources(execution, modelAnswerText, routing.action());
                }
                case RUN_AGENT -> {
                    String modelAnswerText = modelPort.answer(execution, history, routing.taskSummary());
                    processingStage = "VERIFY_AND_SAVE";
                    completeVerifiedAnswer(execution, modelAnswerText);
                }
                case HYBRID -> {
                    var passages = searchAcademicKnowledgeWithProgress(execution, routing.searchQuery());
                    // Kết quả tra cứu rỗng vẫn được chuyển cho Agent để tiếp tục dùng các tool học vụ.
                    String modelAnswerText =
                            modelPort.answerWithToolsAndKnowledge(execution, history, routing.taskSummary(), passages);
                    processingStage = "VERIFY_AND_SAVE";
                    completeAnswerWithSources(execution, modelAnswerText, routing.action());
                }
            }

            // 7. Xử lý trường hợp execution bị hủy hoặc vượt giới hạn.
        } catch (AdvisorExecutionStoppedException exception) {
            // Hủy/limit đã phát terminal; không lưu text dở hoặc phát thêm lỗi.

            // 8. Xử lý lỗi phát sinh và đánh dấu execution thất bại.
        } catch (RuntimeException exception) {
            int code = resolveChatErrorCode(exception);
            execution.fail(code);
            if (execution.getStatus().state() == AdvisorRequestState.FAILED) {
                var rootCause = NestedExceptionUtils.getMostSpecificCause(exception);
                log.warn(
                        "Lượt Advisor gặp lỗi: requestId={}, stage={}, errorCode={}, exceptionType={}, rootCauseType={}",
                        execution.getRequestId(),
                        processingStage,
                        code,
                        exception.getClass().getName(),
                        rootCause.getClass().getName());
            }

            // 9. Giải phóng suất thực thi và ghi log tổng kết request.
        } finally {
            finishWorkerExecution(execution);
        }
    }

    private List<KnowledgePassage> searchAcademicKnowledgeWithProgress(AdvisorChatExecution execution, String query) {
        String toolCallId = UUID.randomUUID().toString();
        execution.publishToolStarted(toolCallId, KNOWLEDGE_SEARCH_TOOL_NAME, KNOWLEDGE_SEARCH_DISPLAY_MESSAGE);
        List<KnowledgePassage> passages;
        try {
            passages = toolService.searchAcademicKnowledge(execution, query);
        } catch (AdvisorExecutionStoppedException stopped) {
            throw stopped;
        } catch (RuntimeException failure) {
            execution.publishToolFailed(toolCallId, KNOWLEDGE_SEARCH_TOOL_NAME, resolveChatErrorCode(failure));
            throw failure;
        }
        execution.publishToolCompleted(toolCallId, KNOWLEDGE_SEARCH_TOOL_NAME);
        return passages;
    }

    private int resolveChatErrorCode(RuntimeException exception) {
        return exception instanceof BaseException businessException
                ? businessException.getErrorCode().getCode()
                : ErrorCode.AI_SERVICE_UNAVAILABLE.getCode();
    }

    private void completeVerifiedAnswer(AdvisorChatExecution execution, String modelAnswerText) {
        execution.publish("agent.verifying", Map.of("displayMessage", "Đang tổng hợp các nguồn thông tin…"));
        var citedChunks = selectVerifiedCitations(execution, modelAnswerText);
        // 5. Xác định nội dung câu trả lời cuối cùng dựa trên dữ liệu đã xác minh.
        var answer = selectAnswerContent(execution, modelAnswerText, !citedChunks.isEmpty());
        answer = combineAcademicAnswers(execution, answer);
        if ((execution.getAcademicProgress() != null || execution.getGraduationGoal() != null)
                && !AiContentPolicy.hasCitationMarker(modelAnswerText)) {
            String comment = AiContentPolicy.normalizeAcademicComment(
                    modelAnswerText, properties.getMaximumSimulationCommentCharacters());
            if (comment != null)
                answer = new AnswerContent(
                        limitAcademicText(answer.content() + "\n\nNhận xét tư vấn: " + comment),
                        answer.clarification());
        }
        completeAnswer(execution, answer, citedChunks);
    }

    private void completeAnswerWithSources(
            AdvisorChatExecution execution, String modelAnswerText, AdvisorChatAction action) {
        execution.publish("agent.verifying", Map.of("displayMessage", "Đang tổng hợp các nguồn thông tin…"));
        var sourceChunks = execution.getRetrievedChunks();
        String explanation = sourceChunks.isEmpty()
                ? ""
                : AiContentPolicy.formatAnswerWithoutSourceMarkers(Objects.requireNonNullElse(modelAnswerText, ""))
                        .strip();
        boolean isHybrid = action == AdvisorChatAction.HYBRID;
        var answerWithoutSources = new AnswerContent(ragProperties.getFallbackMessage(), false);
        String content = explanation;
        if (isHybrid && hasAcademicAnswer(execution)) {
            // Chỉ dùng kết quả công cụ để dựng phần học vụ, rồi ghép lời giải thích đã stream cho lịch sử.
            answerWithoutSources = combineAcademicAnswers(execution, selectAnswerContent(execution, "", false));
            content = explanation.isEmpty()
                    ? answerWithoutSources.content()
                    : answerWithoutSources.content() + "\n\n" + explanation;
        } else if (sourceChunks.isEmpty()) {
            content = answerWithoutSources.content();
        } else if (explanation.isEmpty()) {
            content = "Mình chưa nhận được nội dung trả lời từ AI.";
        } else if (isHybrid && isSafeClarification(explanation)) {
            answerWithoutSources = new AnswerContent(explanation, true);
        }
        // Payload giữ phần có thể lưu độc lập để dùng nếu các nguồn mất hiệu lực trước commit.
        var payload = buildMessagePayload(execution, answerWithoutSources);
        String proposedContent = content;
        String sourceWarning = isHybrid ? HYBRID_SOURCE_WARNING : RAG_SOURCE_WARNING;
        execution.complete(() -> historyService.recordExchange(
                execution.getPrincipal(),
                execution.getConversation(),
                execution.getQuestion(),
                proposedContent,
                sourceChunks,
                payload,
                sourceWarning));
    }

    private boolean hasAcademicAnswer(AdvisorChatExecution execution) {
        return execution.getAcademicProfile() != null
                || execution.getGpaGoal() != null
                || execution.hasAttemptedGpaGoalSearch()
                || execution.getPrerequisiteImpact() != null
                || execution.hasAttemptedPrerequisiteAnalysis()
                || execution.getExamScore() != null
                || execution.hasAttemptedExamScoreCalculation()
                || execution.getAcademicProgress() != null
                || execution.hasAttemptedAcademicProgressQuery()
                || execution.getGraduationGoal() != null
                || execution.hasAttemptedGraduationGoalAnalysis();
    }

    private void completeAnswer(
            AdvisorChatExecution execution, AnswerContent answer, List<RetrievedChunk> citedChunks) {
        var payload = buildMessagePayload(execution, answer);
        // 6. Hoàn tất execution và lưu câu trả lời đã xác minh vào lịch sử hội thoại.
        execution.complete(() -> payload == null
                ? historyService.recordExchange(
                        execution.getPrincipal(),
                        execution.getConversation(),
                        execution.getQuestion(),
                        answer.content(),
                        citedChunks)
                : historyService.recordExchange(
                        execution.getPrincipal(),
                        execution.getConversation(),
                        execution.getQuestion(),
                        answer.content(),
                        citedChunks,
                        payload));
    }

    private List<RetrievedChunk> selectVerifiedCitations(AdvisorChatExecution execution, String modelAnswerText) {
        // 2. Thu thập các tài liệu học vụ đã được cung cấp cho AI.
        var suppliedChunks = execution.getRetrievedChunks();
        var suppliedChunkIds =
                suppliedChunks.stream().map(RetrievedChunk::chunkId).collect(Collectors.toSet());
        // 3. Kiểm tra tính hợp lệ của câu trả lời và các nguồn trích dẫn.
        if (modelAnswerText == null || modelAnswerText.length() > MAXIMUM_KNOWLEDGE_TEXT_CHARACTERS) return List.of();
        var citedChunkIds = AiContentPolicy.findVerifiedCitationIds(modelAnswerText, suppliedChunkIds);
        // 4. Lọc các tài liệu thực sự được AI trích dẫn hợp lệ.
        return suppliedChunks.stream()
                .filter(chunk -> citedChunkIds.contains(chunk.chunkId()))
                .toList();
    }

    private AnswerContent selectAnswerContent(
            AdvisorChatExecution execution, String modelAnswerText, boolean hasValidKnowledgeAnswer) {
        boolean isClarification = isSafeClarification(modelAnswerText);
        if (execution.getGpaGoal() != null)
            return new AnswerContent(
                    renderGpaGoal(execution.getGpaGoal()),
                    execution.getGpaGoal().status() == GpaGoalStatus.NEEDS_CLARIFICATION);
        if (execution.hasAttemptedGpaGoalSearch())
            return new AnswerContent(
                    "Chưa thể xác minh phương án GPA kỳ hiện tại. "
                            + "Hãy kiểm tra kỳ học/dữ liệu khả dụng rồi yêu cầu tính lại; chưa có căn cứ kết luận không thể đạt.",
                    false);
        if (isClarification) return new AnswerContent(AiContentPolicy.redactPromptText(modelAnswerText), true);
        if (execution.getAcademicProfile() != null) {
            // Chỉ template BE phát số liệu cá nhân; text model không được tự thêm GPA/tín chỉ.
            return new AnswerContent(renderAcademicProfile(execution.getAcademicProfile()), false);
        }
        // Sử dụng câu trả lời của AI nếu nội dung và trích dẫn hợp lệ.
        if (hasValidKnowledgeAnswer)
            return new AnswerContent(AiContentPolicy.formatAnswerWithoutSourceMarkers(modelAnswerText), false);
        // Xử lý trường hợp AI chưa thực thi bất kỳ Tool nào.
        if (execution.getStatus().toolCalls() == 0) {
            // Chỉ nhận câu hỏi làm rõ không chứa số khi chưa có bằng chứng; còn lại giới thiệu capability thật.
            return new AnswerContent(CAPABILITIES_MESSAGE, false);
        }
        // Sử dụng câu trả lời fallback khi không có đủ bằng chứng hợp lệ.
        return new AnswerContent(ragProperties.getFallbackMessage(), false);
    }

    private AnswerContent combineAcademicAnswers(AdvisorChatExecution execution, AnswerContent answer) {
        boolean hasPrerequisiteAnswer =
                execution.getPrerequisiteImpact() != null || execution.hasAttemptedPrerequisiteAnalysis();
        boolean hasExamAnswer = execution.getExamScore() != null || execution.hasAttemptedExamScoreCalculation();
        boolean hasProgressAnswer =
                execution.getAcademicProgress() != null || execution.hasAttemptedAcademicProgressQuery();
        boolean hasGraduationAnswer =
                execution.getGraduationGoal() != null || execution.hasAttemptedGraduationGoalAnalysis();
        if (!hasPrerequisiteAnswer && !hasExamAnswer && !hasProgressAnswer && !hasGraduationAnswer) return answer;
        var academicSections = new ArrayList<String>();
        boolean hasGpaAnswer = execution.getGpaGoal() != null || execution.hasAttemptedGpaGoalSearch();
        if (hasGpaAnswer) academicSections.add(answer.content());
        boolean isClarification = hasGpaAnswer && answer.clarification();
        if (hasPrerequisiteAnswer) {
            var prerequisiteImpact = execution.getPrerequisiteImpact();
            academicSections.add(
                    prerequisiteImpact == null
                            ? "Chưa thể xác minh phân tích tiên quyết từ dữ liệu hiện hành."
                            : renderPrerequisiteImpact(prerequisiteImpact));
            isClarification |= prerequisiteImpact != null
                    && prerequisiteImpact.status() == PrerequisiteAnalysisStatus.NEEDS_CLARIFICATION;
        }
        if (hasExamAnswer) {
            var examScore = execution.getExamScore();
            academicSections.add(
                    examScore == null
                            ? "Chưa thể xác minh điểm thi tối thiểu theo thang điểm hiện hành."
                            : renderExamScore(examScore));
            isClarification |= examScore != null && examScore.status() == MinimumExamScoreStatus.NEEDS_CLARIFICATION;
        }
        if (hasProgressAnswer)
            academicSections.add(
                    execution.getAcademicProgress() == null
                            ? "Chưa thể xác minh diễn biến học tập từ dữ liệu hiện hành."
                            : renderAcademicProgress(execution.getAcademicProgress()));
        if (hasGraduationAnswer) {
            var graduation = execution.getGraduationGoal();
            academicSections.add(
                    graduation == null
                            ? "Chưa thể xác minh mục tiêu GPA tốt nghiệp."
                            : renderGraduationGoal(graduation));
            isClarification |= graduation != null
                    && (graduation.status() == GraduationGoalStatus.NEEDS_CLARIFICATION
                            || graduation.status() == GraduationGoalStatus.TARGET_NOT_SET);
        }
        return new AnswerContent(limitAcademicText(String.join("\n\n", academicSections)), isClarification);
    }

    private String limitAcademicText(String content) {
        if (content.length() <= MAXIMUM_ACADEMIC_TEXT_CHARACTERS) return content;
        int end = content.offsetByCodePoints(
                0, Math.min(MAXIMUM_ACADEMIC_TEXT_CHARACTERS, content.codePointCount(0, content.length())));
        return content.substring(0, end) + "\nXem đầy đủ các hàng và chuỗi môn trong bảng kết quả.";
    }

    private AdvisorMessagePayloadResponse buildMessagePayload(AdvisorChatExecution execution, AnswerContent answer) {
        boolean hasPrerequisiteAnswer =
                execution.getPrerequisiteImpact() != null || execution.hasAttemptedPrerequisiteAnalysis();
        boolean hasExamAnswer = execution.getExamScore() != null || execution.hasAttemptedExamScoreCalculation();
        if (execution.getGpaGoal() == null
                && execution.getAcademicProfile() == null
                && !answer.clarification()
                && !hasPrerequisiteAnswer
                && !hasExamAnswer
                && execution.getAcademicProgress() == null
                && !execution.hasAttemptedAcademicProgressQuery()
                && execution.getGraduationGoal() == null
                && !execution.hasAttemptedGraduationGoalAnalysis()) return null;
        return new AdvisorMessagePayloadResponse(
                AdvisorMessagePayloadResponse.SCHEMA_VERSION,
                AdvisorMessagePayloadResponse.TYPE,
                answer.content(),
                answer.clarification(),
                execution.getAcademicProfile(),
                execution.getGpaGoal(),
                execution.getPrerequisiteImpact(),
                execution.getExamScore(),
                execution.getAcademicProgress(),
                execution.getGraduationGoal());
    }

    private void finishWorkerExecution(AdvisorChatExecution execution) {
        try {
            var status = execution.getStatus();
            log.info(
                    "Lượt Advisor kết thúc: requestId={}, actorId={}, state={}, modelCalls={}, toolCalls={}, reservedTokens={}, stopReason={}, errorCode={}",
                    status.requestId(),
                    execution.getUserId(),
                    status.state(),
                    status.modelCalls(),
                    status.toolCalls(),
                    status.reservedTokens(),
                    status.stopReason(),
                    status.errorCode());
            enqueueChatUsage(execution.snapshotChatUsage());
        } finally {
            // Giữ suất đến khi worker thực sự dừng; cancel SDK có thể chưa giải phóng I/O ngay.
            releaseActiveRequest(execution);
        }
    }

    private void enqueueChatUsage(ChatUsageSnapshot chatUsage) {
        if (chatUsage == null) return;
        // Hủy hoặc quá hạn có thể ngắt worker. Khôi phục cờ ngắt sau lần ghi outbox.
        boolean wasInterrupted = Thread.interrupted();
        try {
            usagePublisher.publishChatUsage(chatUsage);
        } catch (RuntimeException exception) {
            log.warn(
                    "Không lưu được usage Advisor vào outbox: requestId={}, errorType={}",
                    chatUsage.requestId(),
                    exception.getClass().getSimpleName());
        } finally {
            if (wasInterrupted) Thread.currentThread().interrupt();
        }
    }

    public AdvisorRequestStatusResponse findRequestStatus(Jwt principal, UUID requestId) {
        return requireOwnedExecution(principal, requestId).getStatus();
    }

    public AdvisorRequestStatusResponse cancelRequest(Jwt principal, UUID requestId) {
        var execution = requireOwnedExecution(principal, requestId);
        execution.cancel("USER_REQUEST");
        return execution.getStatus();
    }

    private AdvisorChatExecution requireOwnedExecution(Jwt principal, UUID requestId) {
        Long userId = accessService.requireStudent(principal).getId();
        synchronized (this) {
            removeExpiredRequests();
            var execution = requestsById.get(requestId);
            if (execution == null || !execution.getUserId().equals(userId))
                throw new AiAssistantException(ErrorCode.AI_CHAT_REQUEST_NOT_FOUND);
            return execution;
        }
    }

    private synchronized void releaseActiveRequest(AdvisorChatExecution execution) {
        if (activeRequestsByUserId.remove(execution.getUserId(), execution)) capacity.release();
    }

    private void removeExpiredRequests() {
        // TODO(ADVISOR_REQUEST_PERSISTENCE): lưu trạng thái/idempotency bền để phục hồi sau restart.
        //  Runtime hiện giới hạn số bản ghi/thời gian; restart hoặc hết retention thì request không còn tra cứu được.
        var iterator = requestsById.values().iterator();
        while (iterator.hasNext()) {
            var execution = iterator.next();
            var status = execution.getStatus();
            if (!activeRequestsByUserId.containsValue(execution)
                    && status.finishedAt() != null
                    && !status.finishedAt()
                            .plus(properties.getRequestRetention())
                            .isAfter(LocalDateTime.now(clock))) {
                iterator.remove();
                requestIdsByClientIdentity.remove(
                        new RequestIdentity(execution.getUserId(), execution.getClientRequestId()));
            }
        }
    }

    private AiAssistantException conflictingRequest(UUID requestId) {
        return new AiAssistantException(ErrorCode.AI_CHAT_REQUEST_CONFLICT, "requestId", requestId.toString());
    }

    private boolean isSafeClarification(String modelAnswerText) {
        return modelAnswerText != null
                && !modelAnswerText.isBlank()
                && modelAnswerText.length() <= 2000
                && modelAnswerText.strip().endsWith("?")
                && modelAnswerText.codePoints().noneMatch(Character::isDigit)
                && !modelAnswerText.contains("<")
                && !modelAnswerText.contains(">")
                && !modelAnswerText.contains("```")
                && !AiContentPolicy.hasCitationMarker(modelAnswerText);
    }

    private record RequestIdentity(Long userId, UUID clientRequestId) {}

    private record AnswerContent(String content, boolean clarification) {}
}
