package com.eduhub.advisor.application.service;

import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.AdvisorAcademicProfileResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.advisor.api.dto.response.*;
import com.eduhub.advisor.api.dto.response.AdvisorEventResponse;
import com.eduhub.advisor.api.dto.response.AdvisorRequestStatusResponse;
import com.eduhub.advisor.api.dto.response.ChatResponse;
import com.eduhub.advisor.application.port.KnowledgeChunkPort.RetrievedChunk;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.enums.AdvisorRequestState;
import com.eduhub.advisor.infrastructure.adapter.AiTokenCounter;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.time.*;
import java.util.*;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;
import lombok.Getter;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Một lượt Agent: ngân sách, kết quả tool và lifecycle nằm riêng theo request.
 * Cùng một khóa bảo vệ hủy và chốt lịch sử, không giữ khóa này trong lúc gọi model hoặc tool.
 */
public final class AdvisorChatExecution {
    static final String DEADLINE_STOP_REASON = "DEADLINE";

    // Định danh request và thông tin người dùng
    @Getter
    private final UUID requestId = UUID.randomUUID();

    @Getter
    private final UUID clientRequestId;

    @Getter
    private final Long userId;

    @Getter
    private final Jwt principal;

    // Câu hỏi và ngữ cảnh hội thoại
    @Getter
    private final String question;

    @Getter
    private final ChatHistoryService.ConversationContext conversation;

    // Cấu hình và các dependency hỗ trợ
    @Getter
    private final String chatModel;

    @Getter
    private final boolean thinkingEnabled;

    private final AiAdvisorProperties properties;
    private final AiTokenCounter tokenCounter;
    private final Clock clock;

    // Thời gian bắt đầu và thời hạn xử lý request
    private final Instant startedInstant;

    @Getter
    private final Instant deadline;

    // Theo dõi tool call trùng lặp và lưu dữ liệu truy xuất
    private final Map<String, Integer> identicalToolCalls = new HashMap<>();
    private final Map<Long, RetrievedChunk> retrievedChunksById = new LinkedHashMap<>();

    // Quản lý các tác vụ được lên lịch
    private final List<ScheduledFuture<?>> scheduledTasks = new ArrayList<>();

    // Quản lý vòng đời, trạng thái kết thúc và lỗi của request
    private AdvisorRequestState state = AdvisorRequestState.RUNNING;
    private Instant finishedInstant;
    private String stopReason;
    private Integer errorCode;

    // Theo dõi thứ tự sự kiện, số lần gọi model, tool và ngân sách token
    private long sequence;
    private int modelCalls;
    private int toolCalls;
    private boolean hasToolResultsSinceLastModelCall;
    private int reservedTokens;

    private final List<ModelUsage> reportedChatModelUsages = new ArrayList<>();
    private final List<StartedToolCall> startedToolCalls = new ArrayList<>();
    private boolean chatModelTimedOut;
    private IntentClassificationCall intentClassificationCall;
    private IntentClassificationUsage intentClassificationUsage;
    private boolean intentClassificationPublished;
    private String streamedOpening = "";
    private String streamedHandoff = "";
    private String streamedAnswerPreview = "";
    private final List<String> completedAnswerPreviews = new ArrayList<>();

    // Lưu hồ sơ học tập và phản hồi của AI
    private AdvisorAcademicProfileResponse academicProfile;
    private GpaGoalResponse gpaGoal;
    private GpaGoalResponse gpaContext;
    private boolean gpaGoalAttempted;
    private PrerequisiteImpactResponse prerequisiteImpact;
    private PrerequisiteImpactResponse prerequisiteContext;
    private boolean prerequisiteAnalysisAttempted;
    private MinimumExamScoreResponse examScore;
    private MinimumExamScoreResponse examScoreContext;
    private boolean examScoreCalculationAttempted;
    private AcademicProgressResponse academicProgress;
    private boolean academicProgressAttempted;
    private GraduationGoalResponse graduationGoal;
    private GraduationGoalResponse graduationContext;
    private boolean graduationGoalAttempted;
    private ChatResponse response;

    // Quản lý SSE streaming và trạng thái kết nối với client
    private EventWriter eventWriter;
    private Runnable completeOutput;
    private boolean disconnected;
    private boolean hasAnswerPreview;

    // Quản lý luồng thực thi và trạng thái lên lịch của worker
    private Thread workerThread;
    private boolean workerScheduled;

    public AdvisorChatExecution(
            UUID clientRequestId,
            Long userId,
            Jwt principal,
            String question,
            ChatHistoryService.ConversationContext conversation,
            String chatModel,
            boolean thinkingEnabled,
            AiAdvisorProperties properties,
            AiTokenCounter tokenCounter,
            Clock clock) {
        this.clientRequestId = clientRequestId;
        this.userId = userId;
        this.principal = principal;
        this.question = question;
        this.conversation = conversation;
        this.chatModel = chatModel;
        this.thinkingEnabled = thinkingEnabled;
        this.properties = properties;
        this.tokenCounter = tokenCounter;
        this.clock = clock;
        this.startedInstant = clock.instant();
        this.deadline = startedInstant.plus(properties.getExecutionTimeout());
    }

    public ZonedDateTime getStartedAt() {
        return startedInstant.atZone(clock.getZone());
    }

    public long getRemainingMillis() {
        return Math.max(1L, Duration.between(clock.instant(), deadline).toMillis());
    }

    public synchronized boolean isRunning() {
        return state == AdvisorRequestState.RUNNING;
    }

    public synchronized boolean shouldOfferTools() {
        return modelCalls + 1 < properties.getMaximumModelCalls();
    }

    public int getMaximumOutputTokens() {
        return properties.getMaximumOutputTokens();
    }

    public synchronized AdvisorAcademicProfileResponse getAcademicProfile() {
        return academicProfile;
    }

    public synchronized AcademicProgressResponse getAcademicProgress() {
        return academicProgress;
    }

    public synchronized AcademicProgressResponse getAcademicProgressContext() {
        return academicProgress == null ? conversation.latestAcademicProgress() : academicProgress;
    }

    public synchronized void beginAcademicProgressQuery() {
        checkCanContinue();
        academicProgressAttempted = true;
        academicProgress = null;
    }

    public synchronized boolean hasAttemptedAcademicProgressQuery() {
        return academicProgressAttempted;
    }

    public synchronized void recordAcademicProgress(AcademicProgressResponse progress) {
        checkCanContinue();
        academicProgress = progress;
    }

    public synchronized GraduationGoalResponse getGraduationGoal() {
        return graduationGoal;
    }

    public synchronized GraduationGoalResponse getGraduationContext() {
        return graduationContext == null ? conversation.latestGraduationGoal() : graduationContext;
    }

    public synchronized void beginGraduationGoalAnalysis() {
        checkCanContinue();
        graduationGoalAttempted = true;
        graduationGoal = null;
    }

    public synchronized boolean hasAttemptedGraduationGoalAnalysis() {
        return graduationGoalAttempted;
    }

    public synchronized void recordGraduationGoal(GraduationGoalResponse goal) {
        checkCanContinue();
        graduationGoal = goal;
        graduationContext = goal;
    }

    public synchronized GpaGoalResponse getGpaGoal() {
        return gpaGoal;
    }

    public synchronized GpaGoalResponse getGpaContext() {
        return gpaContext == null ? conversation.latestGpaGoal() : gpaContext;
    }

    public synchronized void beginGpaGoalSearch() {
        checkCanContinue();
        gpaGoalAttempted = true;
        // Lần tìm mới lỗi không được phát phương án thành công của lần gọi trước như kết quả yêu cầu mới.
        gpaGoal = null;
    }

    public synchronized boolean hasAttemptedGpaGoalSearch() {
        return gpaGoalAttempted;
    }

    public synchronized PrerequisiteImpactResponse getPrerequisiteImpact() {
        return prerequisiteImpact;
    }

    public synchronized PrerequisiteImpactResponse getPrerequisiteContext() {
        return prerequisiteContext == null ? conversation.latestPrerequisiteImpact() : prerequisiteContext;
    }

    public synchronized void beginPrerequisiteAnalysis() {
        checkCanContinue();
        prerequisiteAnalysisAttempted = true;
        prerequisiteImpact = null;
    }

    public synchronized boolean hasAttemptedPrerequisiteAnalysis() {
        return prerequisiteAnalysisAttempted;
    }

    public synchronized void recordPrerequisiteImpact(PrerequisiteImpactResponse response) {
        checkCanContinue();
        prerequisiteImpact = response;
        prerequisiteContext = response;
    }

    public synchronized MinimumExamScoreResponse getExamScore() {
        return examScore;
    }

    public synchronized MinimumExamScoreResponse getExamScoreContext() {
        return examScoreContext == null ? conversation.latestExamScore() : examScoreContext;
    }

    public synchronized void beginExamScoreCalculation() {
        checkCanContinue();
        examScoreCalculationAttempted = true;
        examScore = null;
    }

    public synchronized boolean hasAttemptedExamScoreCalculation() {
        return examScoreCalculationAttempted;
    }

    public synchronized void recordExamScore(MinimumExamScoreResponse response) {
        checkCanContinue();
        examScore = response;
        examScoreContext = response;
    }

    public synchronized List<RetrievedChunk> getRetrievedChunks() {
        return List.copyOf(retrievedChunksById.values());
    }

    public synchronized void connect(EventWriter writer, Runnable outputCompletion) {
        if (eventWriter != null) throw new IllegalStateException("Lượt chat đã có kết nối");
        eventWriter = writer;
        completeOutput = outputCompletion;
    }

    /**
     * Đăng ký thread hiện tại làm worker của lượt chat này, để cancel/limit có thể interrupt khi cần.
     * Phải gọi từ chính worker thread (không phải thread Tomcat) và kiểm tra ngay trạng thái,
     * vì lượt chat có thể đã bị hủy hoặc quá hạn trong lúc chờ trong hàng đợi của executor.
     */
    public synchronized void registerWorkerThread() {
        workerThread = Thread.currentThread();
        checkCanContinue();
    }

    public synchronized boolean tryScheduleWorker() {
        if (workerScheduled) return false;
        workerScheduled = true;
        return true;
    }

    public synchronized void addScheduledTask(ScheduledFuture<?> task) {
        if (state == AdvisorRequestState.RUNNING) scheduledTasks.add(task);
        else task.cancel(false);
    }

    public synchronized void checkCanContinue() {
        if (state != AdvisorRequestState.RUNNING) throw new AdvisorExecutionStoppedException();
        if (!clock.instant().isBefore(deadline)) {
            limit(DEADLINE_STOP_REASON);
            throw new AdvisorExecutionStoppedException();
        }
        if (Thread.currentThread().isInterrupted()) {
            cancel("INTERRUPTED");
            throw new AdvisorExecutionStoppedException();
        }
    }

    public synchronized void beforeModelCall(String serializedContext) {
        beforeModelCall(serializedContext, getMaximumOutputTokens());
    }

    public synchronized void beforeModelCall(String serializedContext, int maximumOutputTokens) {
        reserveModelCall(serializedContext, maximumOutputTokens);
    }

    public synchronized void beforeIntentClassificationCall(
            String model, String serializedContext, int maximumOutputTokens) {
        reserveModelCall(serializedContext, maximumOutputTokens);
        intentClassificationCall = new IntentClassificationCall(model);
    }

    public synchronized void publishIntentClassified(AdvisorChatAction action) {
        if (intentClassificationPublished) return;
        String displayMessage =
                switch (action) {
                    case RAG_ONLY, RUN_AGENT, HYBRID -> "Đã xác định yêu cầu";
                    case ASK_CLARIFICATION, OUT_OF_SCOPE -> null;
                };
        if (displayMessage == null) return;
        // Adapter có thể đã phát bước này trước khi model sinh xong lời chuyển giao.
        publish("agent.intent_classified", Map.of("displayMessage", displayMessage));
        intentClassificationPublished = true;
    }

    private void reserveModelCall(String serializedContext, int maximumOutputTokens) {
        checkCanContinue();
        int estimatedInputTokens = tokenCounter.countTokens(serializedContext) + 512;
        long reservation = (long) estimatedInputTokens + maximumOutputTokens;
        if (modelCalls >= properties.getMaximumModelCalls()
                || estimatedInputTokens > properties.getMaximumContextTokens()
                || (long) reservedTokens + reservation > properties.getMaximumTotalTokens()) {
            limit("MODEL_OR_TOKEN_BUDGET");
            throw new AdvisorExecutionStoppedException();
        }
        // Một vòng có thể trả kết quả từ nhiều tool. Chỉ báo tổng hợp khi sắp chuyển lại cho model.
        if (hasToolResultsSinceLastModelCall) {
            publish("agent.synthesizing", Map.of("displayMessage", "Đang tổng hợp câu trả lời"));
            hasToolResultsSinceLastModelCall = false;
        }
        // Dự phòng toàn bộ output mỗi vòng; không hoàn lại theo usage thiếu để tránh tăng ngân sách ngầm.
        modelCalls++;
        reservedTokens += (int) reservation;
    }

    public synchronized void recordModelUsage(ModelUsage usage) {
        // Phản hồi của model đến sau khi lượt bị hủy vẫn có thể chứa số token đã dùng.
        if (intentClassificationCall != null) intentClassificationCall.reportedUsage = usage;
        else reportedChatModelUsages.add(usage);
    }

    public synchronized void recordModelTimeout() {
        if (intentClassificationCall != null) intentClassificationCall.timedOut = true;
        else chatModelTimedOut = true;
    }

    public boolean recordModelTimeoutIfPresent(Throwable failure) {
        // Lỗi quá hạn có thể nằm trong nguyên nhân do client gọi model bọc lại.
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof HttpTimeoutException
                    || cause instanceof SocketTimeoutException
                    || cause instanceof TimeoutException) {
                recordModelTimeout();
                return true;
            }
        }
        return false;
    }

    public synchronized void finishIntentClassification(boolean hasValidDecision) {
        var call = intentClassificationCall;
        AdvisorRequestState classificationState =
                hasValidDecision ? AdvisorRequestState.COMPLETED : isRunning() ? AdvisorRequestState.FAILED : state;
        String classificationStopReason =
                switch (classificationState) {
                    case COMPLETED -> "COMPLETED";
                    case FAILED -> "ERROR";
                    default -> stopReason;
                };
        // Chốt trước các bước trả lời để kết quả của chúng không thay đổi số liệu phân loại.
        intentClassificationUsage = new IntentClassificationUsage(
                UUID.randomUUID(),
                call.model,
                clock.instant(),
                classificationState,
                classificationStopReason,
                call.timedOut,
                Duration.ofNanos(System.nanoTime() - call.startedNanos).toMillis(),
                call.reportedUsage);
        intentClassificationCall = null;
    }

    synchronized ChatUsageSnapshot snapshotChatUsage() {
        if (modelCalls == 0 || finishedInstant == null) return null;
        int chatModelCalls = modelCalls - (intentClassificationUsage == null ? 0 : 1);
        return new ChatUsageSnapshot(
                requestId,
                userId,
                chatModel,
                thinkingEnabled,
                finishedInstant,
                state,
                stopReason,
                errorCode,
                chatModelCalls,
                toolCalls,
                chatModelTimedOut,
                List.copyOf(reportedChatModelUsages),
                List.copyOf(startedToolCalls),
                intentClassificationUsage);
    }

    public synchronized void startTool(String toolCallId, String toolName, String canonicalArguments, String label) {
        checkCanContinue();
        String signature = toolName + ":" + canonicalArguments;
        int identicalCount = identicalToolCalls.getOrDefault(signature, 0);
        if (toolCalls >= properties.getMaximumToolCalls()
                || identicalCount >= properties.getMaximumIdenticalToolCalls()) {
            limit("TOOL_BUDGET");
            throw new AdvisorExecutionStoppedException();
        }
        toolCalls++;
        identicalToolCalls.put(signature, identicalCount + 1);
        publishToolStarted(toolCallId, toolName, label);
    }

    public synchronized void recordToolCallStarted(String toolName) {
        // Chốt giờ ngay trước khi chạy callback để lượt lỗi hoặc hủy vẫn giữ mốc bắt đầu thực tế.
        startedToolCalls.add(new StartedToolCall(UUID.randomUUID(), toolName, clock.instant()));
    }

    public synchronized void completeTool(String toolCallId, String toolName) {
        publishToolCompleted(toolCallId, toolName);
        hasToolResultsSinceLastModelCall = true;
    }

    public synchronized void failTool(String toolCallId, String toolName, int code) {
        publishToolFailed(toolCallId, toolName, code);
        hasToolResultsSinceLastModelCall = true;
    }

    // Tra cứu trực tiếp dùng cùng các event tiến trình, còn ngân sách tool chỉ tính lần gọi của model.
    void publishToolStarted(String toolCallId, String toolName, String label) {
        publish("tool.started", Map.of("toolCallId", toolCallId, "toolName", toolName, "displayMessage", label));
    }

    void publishToolCompleted(String toolCallId, String toolName) {
        publish("tool.completed", Map.of("toolCallId", toolCallId, "toolName", toolName));
    }

    void publishToolFailed(String toolCallId, String toolName, int code) {
        publish(
                "tool.failed",
                Map.of(
                        "toolCallId",
                        toolCallId,
                        "toolName",
                        toolName,
                        "code",
                        code,
                        "displayMessage",
                        "Không thể lấy dữ liệu cho công cụ này."));
    }

    public synchronized void recordAcademicProfile(AdvisorAcademicProfileResponse profile) {
        checkCanContinue();
        academicProfile = profile;
    }

    public synchronized void recordGpaGoal(GpaGoalResponse goal) {
        checkCanContinue();
        gpaGoal = goal;
        gpaContext = goal;
    }

    public synchronized void recordKnowledgeChunks(List<RetrievedChunk> chunks) {
        checkCanContinue();
        chunks.forEach(chunk -> retrievedChunksById.put(chunk.chunkId(), chunk));
    }

    public synchronized void publish(String eventName, Object payload) {
        checkCanContinue();
        if ("text.preview".equals(eventName)) hasAnswerPreview = true;
        writeEvent(eventName, payload);
        checkCanContinue();
    }

    public synchronized void publishIntentPreview(String displayMessage, String text, boolean replace) {
        publish("agent.intent_preview", Map.of("displayMessage", displayMessage, "text", text, "replace", replace));
        if (intentClassificationPublished) streamedHandoff = displayMessage;
        else streamedOpening = displayMessage;
    }

    public synchronized String publishTextPreview(String draftText, String publishedText) {
        if (draftText.equals(publishedText)) return publishedText;
        boolean replace = !draftText.startsWith(publishedText);
        String text = replace ? draftText : draftText.substring(publishedText.length());
        publish("text.preview", Map.of("text", text, "replace", replace));
        // Khi model chuyển sang gọi tool, FE đóng đoạn đang sinh và giữ phần chữ đã hiện.
        if (draftText.isEmpty() && !publishedText.isBlank()) completedAnswerPreviews.add(publishedText);
        streamedAnswerPreview = draftText;
        return draftText;
    }

    synchronized DisplayPreview getDisplayPreview() {
        return new DisplayPreview(
                streamedOpening, streamedHandoff, List.copyOf(completedAnswerPreviews), streamedAnswerPreview);
    }

    public synchronized void heartbeat() {
        if (isRunning()) writeEvent("agent.heartbeat", Map.of());
    }

    public synchronized void complete(Supplier<ChatResponse> saveExchange) {
        checkCanContinue();
        // Nếu chốt lưu đã bắt đầu, yêu cầu hủy chờ cùng khóa và nhận trạng thái cuối;
        // nếu hủy thắng trước đó, supplier không được gọi và không có lượt trả lời thành công muộn.
        response = saveExchange.get();
        state = AdvisorRequestState.COMPLETED;
        finishedInstant = clock.instant();
        stopReason = "COMPLETED";
        cancelScheduledTasks();
        if (hasAnswerPreview
                && response.getPayload() != null
                && response.getPayload().sourceWarning() != null) {
            // Nguồn có thể mất hiệu lực khi chốt lượt. Thay phần xem trước bằng nội dung đã lưu.
            writeEvent("text.preview", Map.of("text", response.getContent(), "replace", true));
        }
        ChatCompletionEvents.emitAnswerEvents(response, academicProfile, this::writeEvent);
        writeEvent("agent.completed", response);
        closeOutput();
    }

    public synchronized void cancel(String reason) {
        finish(AdvisorRequestState.CANCELLED, "agent.cancelled", reason, null);
    }

    public synchronized void limit(String reason) {
        finish(AdvisorRequestState.LIMIT_REACHED, "agent.limit_reached", reason, null);
    }

    public synchronized void fail(int code) {
        finish(AdvisorRequestState.FAILED, "agent.error", "ERROR", code);
    }

    public synchronized void disconnect() {
        disconnected = true;
        cancel("DISCONNECTED");
    }

    private void finish(AdvisorRequestState terminalState, String eventName, String reason, Integer code) {
        if (!isRunning()) return;
        state = terminalState;
        stopReason = reason;
        errorCode = code;
        finishedInstant = clock.instant();
        cancelScheduledTasks();
        writeEvent(
                eventName,
                code == null
                        ? Map.of("reason", reason)
                        : Map.of("reason", reason, "code", code, "message", "Không thể hoàn tất lượt trợ lý này."));
        closeOutput();
        if (workerThread != null && workerThread != Thread.currentThread()) workerThread.interrupt();
    }

    private void writeEvent(String eventName, Object payload) {
        if (eventWriter == null || disconnected) return;
        String sessionId = response != null
                ? response.getSessionId()
                : conversation.sessionId() == null
                        ? null
                        : conversation.sessionId().toString();
        try {
            eventWriter.write(eventName, new AdvisorEventResponse(requestId, sessionId, ++sequence, payload));
        } catch (IOException | IllegalStateException exception) {
            // Servlet xử lý lỗi ghi kết nối; không phát thêm terminal lên kết nối đã mất.
            disconnected = true;
            cancel("DISCONNECTED");
        }
    }

    private void closeOutput() {
        if (completeOutput != null && !disconnected) completeOutput.run();
    }

    private void cancelScheduledTasks() {
        scheduledTasks.forEach(task -> task.cancel(false));
        scheduledTasks.clear();
    }

    public synchronized AdvisorRequestStatusResponse getStatus() {
        String sessionId = response != null
                ? response.getSessionId()
                : conversation.sessionId() == null
                        ? null
                        : conversation.sessionId().toString();
        return new AdvisorRequestStatusResponse(
                requestId,
                clientRequestId,
                sessionId,
                state,
                LocalDateTime.ofInstant(startedInstant, clock.getZone()),
                finishedInstant == null ? null : LocalDateTime.ofInstant(finishedInstant, clock.getZone()),
                sequence,
                modelCalls,
                toolCalls,
                reservedTokens,
                stopReason,
                errorCode,
                response,
                academicProfile);
    }

    public record ModelUsage(
            Integer promptTokens, Integer completionTokens, Duration totalDuration, Duration evalDuration) {}

    record StartedToolCall(UUID eventId, String toolName, Instant occurredAt) {}

    record DisplayPreview(String opening, String handoff, List<String> completedAnswers, String answer) {
        String completeWith(String verifiedAnswer, boolean canKeepAnswerPreview) {
            var paragraphs = new ArrayList<String>();
            if (!opening.isBlank()) paragraphs.add(opening);
            if (!handoff.isBlank()) paragraphs.add(handoff);
            // Dùng lời đáp đã xác minh khi phần xem trước bị thay vì nguồn không còn khả dụng.
            if (canKeepAnswerPreview && (!completedAnswers.isEmpty() || !answer.isBlank())) {
                paragraphs.addAll(completedAnswers);
                if (!answer.isBlank()) paragraphs.add(answer);
            } else {
                paragraphs.add(verifiedAnswer);
            }
            return String.join("\n\n", paragraphs);
        }
    }

    private static final class IntentClassificationCall {
        private final String model;
        private final long startedNanos = System.nanoTime();
        private ModelUsage reportedUsage;
        private boolean timedOut;

        private IntentClassificationCall(String model) {
            this.model = model;
        }
    }

    record IntentClassificationUsage(
            UUID eventId,
            String model,
            Instant finishedAt,
            AdvisorRequestState state,
            String stopReason,
            boolean modelTimedOut,
            long elapsedMillis,
            ModelUsage reportedUsage) {}

    record ChatUsageSnapshot(
            UUID requestId,
            Long userId,
            String model,
            boolean thinkingEnabled,
            Instant finishedAt,
            AdvisorRequestState state,
            String stopReason,
            Integer errorCode,
            int chatModelCalls,
            int toolCalls,
            boolean chatModelTimedOut,
            List<ModelUsage> reportedChatModelUsages,
            List<StartedToolCall> startedToolCalls,
            IntentClassificationUsage intentClassificationUsage) {}

    @FunctionalInterface
    public interface EventWriter {
        void write(String eventName, AdvisorEventResponse event) throws IOException;
    }

    /** Tín hiệu điều khiển nội bộ, không chuyển stack trace hoặc nguyên nhân provider sang SSE. */
    public static final class AdvisorExecutionStoppedException extends RuntimeException {
        public AdvisorExecutionStoppedException() {
            super(null, null, false, false);
        }
    }
}
