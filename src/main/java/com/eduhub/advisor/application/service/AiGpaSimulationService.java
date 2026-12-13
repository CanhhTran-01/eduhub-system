package com.eduhub.advisor.application.service;

import com.eduhub.academic.api.dto.request.GpaSimulationRequest;
import com.eduhub.academic.api.dto.response.GpaSimulationPreviewResponse;
import com.eduhub.academic.api.dto.response.GpaSimulationSnapshotResponse;
import com.eduhub.academic.application.facade.AcademicFacade;
import com.eduhub.advisor.api.dto.response.GpaSimulationCommentResponse;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort;
import com.eduhub.advisor.infrastructure.adapter.AiTokenCounter;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.shared.exception.BaseException;
import com.eduhub.shared.exception.ErrorCode;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** Use-case popup độc lập chat: không mở transaction qua model và không ghi hội thoại. */
@Service
public class AiGpaSimulationService {
    private static final int INPUT_TOKEN_MARGIN = 512;
    private final AiAccessService accessService;
    private final AcademicFacade.GpaSimulation academicFacade;
    private final AiAdvisorModelPort modelPort;
    private final AiQuestionRateLimiter rateLimiter;
    private final AiTokenCounter tokenCounter;
    private final AiAdvisorProperties properties;
    private final ObjectMapper objectMapper;
    private final Executor executor;
    private final Semaphore capacity;

    public interface SimulationCommentListener {
        void onPreview(GpaSimulationPreviewResponse preview, String summary);

        void onText(String text);

        void onComplete();

        void onError(ErrorCode error);
    }

    private record PreparedComment(
            Long userId, GpaSimulationPreviewResponse preview, String verifiedJson, long deadline) {}

    private record CommentContext(
            BigDecimal semesterGpa,
            BigDecimal cumulativeGpa,
            BigDecimal semesterTargetGpa,
            Boolean meetsSemesterTarget,
            boolean historyComplete,
            List<CourseCommentContext> courses) {}

    private record CourseCommentContext(
            String subjectName, int credits, boolean hasPublishedGrade, BigDecimal grade4) {}

    public AiGpaSimulationService(
            AiAccessService accessService,
            AcademicFacade.GpaSimulation academicFacade,
            AiAdvisorModelPort modelPort,
            AiQuestionRateLimiter rateLimiter,
            AiTokenCounter tokenCounter,
            AiAdvisorProperties properties,
            ObjectMapper objectMapper,
            @Qualifier("aiAdvisorExecutor") Executor executor,
            @Qualifier("aiAdvisorCapacity") Semaphore capacity) {
        this.accessService = accessService;
        this.academicFacade = academicFacade;
        this.modelPort = modelPort;
        this.rateLimiter = rateLimiter;
        this.tokenCounter = tokenCounter;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.executor = executor;
        this.capacity = capacity;
    }

    public GpaSimulationSnapshotResponse findMySnapshot(Jwt principal) {
        accessService.requireStudent(principal);
        return academicFacade.findMySnapshot(principal);
    }

    public GpaSimulationPreviewResponse previewMyGpa(Jwt principal, GpaSimulationRequest request) {
        accessService.requireStudent(principal);
        return academicFacade.previewMyGpa(principal, request);
    }

    public GpaSimulationCommentResponse analyzeMySimulation(Jwt principal, GpaSimulationRequest request) {
        var prepared = prepareComment(principal, request);
        var task = submitCommentTask(() -> {
            consumeCommentAllowance(prepared);
            return modelPort.commentOnSimulation(prepared.verifiedJson());
        });
        String comment = awaitComment(task, prepared.deadline());
        return new GpaSimulationCommentResponse(
                prepared.preview(), renderVerifiedSummary(prepared.preview()) + comment);
    }

    public Future<?> streamMySimulation(
            Jwt principal, GpaSimulationRequest request, SimulationCommentListener listener) {
        var prepared = prepareComment(principal, request);
        return submitCommentTask(() -> {
            try {
                consumeCommentAllowance(prepared);
                listener.onPreview(prepared.preview(), renderVerifiedSummary(prepared.preview()));
                modelPort.streamSimulationComment(
                        prepared.verifiedJson(), remainingTime(prepared.deadline()), listener::onText);
                listener.onComplete();
            } catch (RuntimeException exception) {
                var error = exception instanceof BaseException businessException
                        ? businessException.getErrorCode()
                        : ErrorCode.AI_SERVICE_UNAVAILABLE;
                listener.onError(error);
            }
            return null;
        });
    }

    private PreparedComment prepareComment(Jwt principal, GpaSimulationRequest request) {
        Long userId = accessService.requireStudent(principal).getId();
        long deadline = System.nanoTime() + properties.getExecutionTimeout().toNanos();
        // Xác minh và kết thúc snapshot transaction trước khi chi quota hoặc gọi model.
        var preview = academicFacade.previewMyGpa(principal, request);
        String prompt = properties.requireWhatIfCommentatorPrompt();
        String verifiedJson = serializeSimulationContext(preview);
        validateCommentBudget(prompt, verifiedJson, deadline);
        return new PreparedComment(userId, preview, verifiedJson, deadline);
    }

    private void consumeCommentAllowance(PreparedComment prepared) {
        remainingTime(prepared.deadline());
        rateLimiter.consumeQuestionAllowance(prepared.userId());
    }

    private Duration remainingTime(long deadline) {
        long remainingNanos = deadline - System.nanoTime();
        if (remainingNanos <= 0) throw unavailable();
        return Duration.ofNanos(remainingNanos);
    }

    private String serializeSimulationContext(GpaSimulationPreviewResponse preview) {
        return objectMapper.writeValueAsString(new CommentContext(
                preview.semesterGpa(),
                preview.cumulativeGpa(),
                preview.semesterTargetGpa(),
                preview.meetsSemesterTarget(),
                preview.historyComplete(),
                preview.courses().stream()
                        .map(course -> new CourseCommentContext(
                                course.subjectName(), course.credits(), course.hasPublishedGrade(), course.grade4()))
                        .toList()));
    }

    private void validateCommentBudget(String prompt, String verifiedJson, long deadline) {
        long inputTokens = (long) tokenCounter.countTokens(prompt + verifiedJson) + INPUT_TOKEN_MARGIN;
        if (inputTokens > properties.getMaximumContextTokens()
                || inputTokens + properties.getMaximumOutputTokens() > properties.getMaximumTotalTokens()
                || System.nanoTime() >= deadline) throw unavailable();
    }

    private <T> FutureTask<T> submitCommentTask(Callable<T> commentWork) {
        if (!capacity.tryAcquire()) throw new AiAssistantException(ErrorCode.AI_ADVISOR_CAPACITY_EXCEEDED);
        var task = new FutureTask<>(commentWork);
        try {
            // Dùng chung pool hữu hạn, không có hàng chờ với chat. Worker vẫn chiếm suất nếu SDK chưa thoát sau hủy.
            executor.execute(() -> {
                try {
                    task.run();
                } finally {
                    capacity.release();
                }
            });
        } catch (RejectedExecutionException exception) {
            capacity.release();
            throw new AiAssistantException(ErrorCode.AI_ADVISOR_CAPACITY_EXCEEDED);
        }
        return task;
    }

    private String awaitComment(FutureTask<String> task, long deadline) {
        try {
            return task.get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
        } catch (TimeoutException exception) {
            task.cancel(true);
            throw unavailable();
        } catch (InterruptedException exception) {
            task.cancel(true);
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (ExecutionException exception) {
            if (exception.getCause() instanceof AiAssistantException advisorException) throw advisorException;
            throw unavailable();
        }
    }

    private String renderVerifiedSummary(GpaSimulationPreviewResponse preview) {
        var summary = new StringBuilder();
        if (preview.semesterGpa() == null) summary.append("Kỳ được chọn chưa có tín chỉ để tính GPA. ");
        else
            summary.append("GPA học kỳ trong giả định là ")
                    .append(preview.semesterGpa().toPlainString())
                    .append(". ");
        if (preview.cumulativeGpa() != null)
            summary.append("GPA tích lũy đến cuối kỳ là ")
                    .append(preview.cumulativeGpa().toPlainString())
                    .append(". ");
        else if (!preview.historyComplete()) summary.append("Chưa đủ lịch sử để kết luận GPA tích lũy. ");
        if (preview.meetsSemesterTarget() != null) {
            summary.append(
                            Boolean.TRUE.equals(preview.meetsSemesterTarget())
                                    ? "Giả định đạt mục tiêu kỳ "
                                    : "Giả định chưa đạt mục tiêu kỳ ")
                    .append(preview.semesterTargetGpa().toPlainString())
                    .append(". ");
        } else if (preview.semesterTargetGpa() == null)
            summary.append("Bạn chưa đặt mục tiêu GPA kỳ; hãy cập nhật trong hồ sơ cá nhân. ");
        return summary.toString();
    }

    private AiAssistantException unavailable() {
        return new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
    }
}
