package com.eduhub.advisor.infrastructure.adapter;

import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_DISPLAY_MESSAGE;
import static com.eduhub.advisor.application.service.AdvisorToolService.KNOWLEDGE_SEARCH_TOOL_NAME;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.EXAM_SCORE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GPA_GOAL_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GRADUATION_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PREREQUISITE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROFILE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROGRESS_TOOL;

import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.application.service.AdvisorToolService;
import com.eduhub.shared.exception.BaseException;
import com.eduhub.shared.exception.ErrorCode;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.ToolCallingManager;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.execution.ToolExecutionException;
import org.springframework.ai.tool.metadata.ToolMetadata;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

/** Đăng ký callback và thực thi tool theo hàng đợi, ngân sách và sự kiện riêng của từng lượt chat. */
@Component
@RequiredArgsConstructor
@Slf4j(topic = SpringAiAdvisorModelAdapter.MODEL_ADAPTER_LOG_CATEGORY)
class AdvisorToolExecution {
    private final AdvisorToolService toolService;
    private final AdvisorToolArguments toolArguments;
    private final AdvisorModelContext modelContext;
    private final ObjectMapper objectMapper;
    private final ToolCallingManager toolCallingManager =
            ToolCallingManager.builder().build();

    ToolSession startSession(AdvisorChatExecution execution) {
        return new ToolSession(execution);
    }

    final class ToolSession {
        private final AdvisorChatExecution execution;
        private final Deque<AssistantMessage.ToolCall> pendingCalls = new ArrayDeque<>();
        private final List<ToolCallback> toolCallbacks;

        private ToolSession(AdvisorChatExecution execution) {
            this.execution = execution;
            // 2. Khởi tạo hàng đợi Tool Call và đăng ký các Tool cho AI.
            this.toolCallbacks = Arrays.stream(ToolCallbacks.from(new AcademicAdvisorTools(toolService, execution)))
                    .<ToolCallback>map(toolCallback -> new AdvisorToolCallback(toolCallback, execution, pendingCalls))
                    .toList();
        }

        List<ToolCallback> getToolCallbacks() {
            return toolCallbacks;
        }

        List<Message> executeModelTools(Prompt prompt, ChatResponse modelResponse, boolean offerTools) {
            if (!offerTools) {
                execution.limit("MODEL_CALL_BUDGET");
                throw new AdvisorExecutionStoppedException();
            }
            queueToolCalls(modelResponse);
            // 9. Thực thi Tool, cập nhật context và quay lại vòng lặp Agent.
            // Giữ nguyên AssistantMessage và metadata từ provider, không dựng lại chỉ từ text/arguments.
            return toolCallingManager.executeToolCalls(prompt, modelResponse).conversationHistory();
        }

        private void queueToolCalls(ChatResponse modelResponse) {
            // 8. Trích xuất, kiểm tra và đưa các Tool Call hợp lệ vào hàng đợi.
            var toolGeneration = modelResponse.getResults().stream()
                    .filter(generation -> !generation.getOutput().getToolCalls().isEmpty())
                    .findFirst()
                    .orElseThrow();
            pendingCalls.clear();
            for (var call : toolGeneration.getOutput().getToolCalls()) {
                if (!Set.of(
                                PROFILE_TOOL,
                                KNOWLEDGE_SEARCH_TOOL_NAME,
                                GPA_GOAL_TOOL,
                                PREREQUISITE_TOOL,
                                EXAM_SCORE_TOOL,
                                PROGRESS_TOOL,
                                GRADUATION_TOOL)
                        .contains(call.name())) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);
                pendingCalls.add(call);
            }
        }
    }

    private String toolDisplayMessage(String toolName) {
        return switch (toolName) {
            case PROGRESS_TOOL -> "Đang tổng hợp kết quả và diễn biến học tập…";
            case GRADUATION_TOOL -> "Đang phân tích mục tiêu GPA tốt nghiệp…";
            case PREREQUISITE_TOOL -> "Đang phân tích tiên quyết và các môn bị ảnh hưởng…";
            case EXAM_SCORE_TOOL -> "Đang tính điểm thi tối thiểu theo TP1/TP2…";
            case GPA_GOAL_TOOL -> "Đang tìm phương án đạt mục tiêu GPA kỳ…";
            case KNOWLEDGE_SEARCH_TOOL_NAME -> KNOWLEDGE_SEARCH_DISPLAY_MESSAGE;
            default -> "Đang tra cứu hồ sơ học vụ cá nhân…";
        };
    }

    private final class AdvisorToolCallback implements ToolCallback {
        private final ToolCallback toolCallback;
        private final AdvisorChatExecution execution;
        private final Deque<AssistantMessage.ToolCall> pendingCalls;

        private AdvisorToolCallback(
                ToolCallback toolCallback,
                AdvisorChatExecution execution,
                Deque<AssistantMessage.ToolCall> pendingCalls) {
            this.toolCallback = toolCallback;
            this.execution = execution;
            this.pendingCalls = pendingCalls;
        }

        @Override
        public @NonNull ToolDefinition getToolDefinition() {
            return toolCallback.getToolDefinition();
        }

        @Override
        public @NonNull ToolMetadata getToolMetadata() {
            return toolCallback.getToolMetadata();
        }

        @Override
        public @NonNull String call(@NonNull String arguments) {
            // 1. Kiểm tra trạng thái thực thi và đối chiếu Tool Call với hàng đợi.
            execution.checkCanContinue();
            var call = pendingCalls.removeFirst();
            String toolName = getToolDefinition().name();
            if (!toolName.equals(call.name())) throw new AiAssistantException(ErrorCode.AI_SERVICE_UNAVAILABLE);

            // 2. Validate arguments do AI cung cấp theo schema của từng Tool.
            String canonicalArguments;
            try {
                canonicalArguments = toolArguments.normalizeToolArguments(toolName, arguments);
            } catch (RuntimeException exception) {
                // Chưa chạy tool khi validation bị từ chối, không phát trace giả.
                log.warn(
                        "Tham số tool Advisor không hợp lệ: requestId={}, toolName={}",
                        execution.getRequestId(),
                        toolName);
                return "{\"error\":{\"code\":1001,\"message\":\"Arguments không hợp lệ; chỉ dùng đúng schema tool.\"}}";
            }

            // 3. Chuẩn hóa thông tin Tool Call và ghi nhận sự kiện bắt đầu thực thi.
            // ID từ provider vẫn có thể thiếu ở runtime dù DTO của Spring AI khai báo non-null.
            String providerToolCallId = call.id();
            String traceCallId = StringUtils.hasText(providerToolCallId)
                    ? providerToolCallId
                    : UUID.randomUUID().toString();
            execution.startTool(traceCallId, toolName, canonicalArguments, toolDisplayMessage(toolName));
            return executeToolCall(traceCallId, toolName, canonicalArguments);
        }

        private String executeToolCall(String traceCallId, String toolName, String canonicalArguments) {
            // 4. Thực thi Tool tương ứng để lấy dữ liệu học vụ.
            try {
                execution.recordToolCallStarted(toolName);
                // 5. Kiểm tra trạng thái, serialize kết quả và ghi nhận Tool hoàn thành.
                String toolJson = toolCallback.call(canonicalArguments);
                execution.checkCanContinue();
                execution.completeTool(traceCallId, toolName);
                // Model chỉ cần đầu vào/kết luận để điều phối; bảng và chuỗi đầy đủ vẫn giữ trong execution cho FE/lịch
                // sử.
                if (PREREQUISITE_TOOL.equals(toolName) && execution.getPrerequisiteImpact() != null)
                    return objectMapper.writeValueAsString(
                            modelContext.summarizePrerequisiteImpact(execution.getPrerequisiteImpact()));
                if (EXAM_SCORE_TOOL.equals(toolName) && execution.getExamScore() != null)
                    return objectMapper.writeValueAsString(modelContext.summarizeExamScore(execution.getExamScore()));
                if (PROGRESS_TOOL.equals(toolName) && execution.getAcademicProgress() != null)
                    return objectMapper.writeValueAsString(
                            modelContext.summarizeAcademicProgress(execution.getAcademicProgress()));
                if (GRADUATION_TOOL.equals(toolName) && execution.getGraduationGoal() != null)
                    return objectMapper.writeValueAsString(
                            modelContext.summarizeGraduationGoal(execution.getGraduationGoal()));
                return toolJson;

                // 6. Lan truyền exception nếu Agent bị yêu cầu dừng thực thi.
            } catch (AdvisorExecutionStoppedException exception) {
                throw exception;

                // 7. Xử lý lỗi trong quá trình thực thi Tool và ghi nhận Tool thất bại.
            } catch (RuntimeException exception) {
                execution.checkCanContinue();
                return handleToolFailure(traceCallId, toolName, exception);
            }
        }

        private String handleToolFailure(String traceCallId, String toolName, RuntimeException exception) {
            // Spring AI bọc lỗi từ method @Tool; lấy lại nguyên nhân để giữ mã lỗi và quy tắc dừng hiện có.
            Throwable toolFailure = exception;
            while (toolFailure instanceof ToolExecutionException && toolFailure.getCause() != null) {
                toolFailure = toolFailure.getCause();
            }
            if (toolFailure instanceof AdvisorExecutionStoppedException stoppedException) throw stoppedException;
            int code = toolFailure instanceof BaseException businessException
                    ? businessException.getErrorCode().getCode()
                    : ErrorCode.AI_SERVICE_UNAVAILABLE.getCode();
            execution.failTool(traceCallId, toolName, code);

            // 8. Dừng Agent nếu gặp lỗi xác thực hoặc phân quyền.
            if (code == ErrorCode.UNAUTHENTICATED.getCode()
                    || code == ErrorCode.UNAUTHORIZED.getCode()
                    || code == ErrorCode.FIRST_LOGIN_REQUIRED.getCode())
                throw new AiAssistantException(ErrorCode.UNAUTHENTICATED);

            // 9. Trả thông tin lỗi cho AI để tránh suy đoán dữ liệu khi Tool thất bại.
            return objectMapper.writeValueAsString(Map.of(
                    "error", Map.of("code", code, "message", "Chưa lấy được dữ liệu, không được suy đoán kết quả.")));
        }
    }
}
