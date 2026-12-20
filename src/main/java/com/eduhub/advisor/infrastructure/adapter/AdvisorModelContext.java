package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.advisor.application.exception.AiAssistantConfigurationException;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.ollama.api.OllamaChatOptions;
import org.springframework.ai.ollama.api.ThinkOption.ThinkBoolean;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Dựng ngữ cảnh, cấu hình prompt và nội dung chính xác dùng để tính ngân sách model. */
@Component
@RequiredArgsConstructor
class AdvisorModelContext {
    private static final int MAXIMUM_PROGRESS_SEMESTERS_IN_CONTEXT = 12;
    private static final int MAXIMUM_FAILED_COURSES_IN_CONTEXT = 50;
    private static final int MAXIMUM_ELECTIVES_IN_CONTEXT = 100;

    private final ObjectMapper objectMapper;

    Map<String, Object> createQuestionContext(AdvisorChatExecution execution) {
        var startedAt = execution.getStartedAt();
        var context = new LinkedHashMap<String, Object>();
        context.put("question", execution.getQuestion());
        context.put("currentDate", startedAt.toLocalDate().toString());
        context.put("timeZone", startedAt.getZone().getId());
        return context;
    }

    Prompt createOllamaPrompt(
            ChatModel chatModel,
            List<Message> messages,
            String modelName,
            boolean thinkingEnabled,
            int maximumOutputTokens,
            List<ToolCallback> toolCallbacks) {
        if (!(chatModel.getOptions() instanceof OllamaChatOptions configuredOptions)) {
            throw new AiAssistantConfigurationException("ChatModel của Advisor phải cung cấp OllamaChatOptions");
        }
        // Giữ cấu hình Ollama như kích thước cửa sổ. Spring AI dùng nguyên options đã có trong Prompt.
        var options = configuredOptions
                .mutate()
                .model(modelName)
                .thinkOption(new ThinkBoolean(thinkingEnabled))
                .temperature(0.0)
                .maxTokens(maximumOutputTokens)
                .toolCallbacks(toolCallbacks)
                .format(null)
                .build();
        return new Prompt(messages, options);
    }

    String serializeBudgetContext(List<Message> messages, List<ToolCallback> tools) {
        var contextText = new StringBuilder();
        for (var message : messages) {
            contextText
                    .append(message.getMessageType())
                    .append(':')
                    .append(message.getText())
                    .append('\n');
            if (message instanceof AssistantMessage assistant)
                contextText.append(objectMapper.writeValueAsString(assistant.getToolCalls()));
            if (message instanceof ToolResponseMessage toolResponse)
                contextText.append(objectMapper.writeValueAsString(toolResponse.getResponses()));
        }
        tools.forEach(tool -> contextText.append(objectMapper.writeValueAsString(tool.getToolDefinition())));
        return contextText.toString();
    }

    Map<String, Object> summarizeAcademicProgress(AcademicProgressResponse progress) {
        if (progress == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("historyComplete", progress.historyComplete());
        context.put("cumulativeGpa", progress.cumulativeGpa());
        context.put("accumulatedCredits", progress.accumulatedCredits());
        context.put("creditsToRequirement", progress.creditsToRequirement());
        context.put("latestFailedCredits", progress.latestFailedCredits());
        context.put("observedRetakenSubjectCount", progress.observedRetakenSubjectCount());
        context.put("completedSemesterGpaChange", progress.completedSemesterGpaChange());
        context.put("semesterCount", progress.semesters().size());
        context.put("latestFailedCourseCount", progress.latestFailedCourses().size());
        context.put(
                "semesters",
                progress.semesters().stream()
                        .limit(MAXIMUM_PROGRESS_SEMESTERS_IN_CONTEXT)
                        .toList());
        context.put(
                "latestFailedCourses",
                progress.latestFailedCourses().stream()
                        .limit(MAXIMUM_FAILED_COURSES_IN_CONTEXT)
                        .toList());
        context.put("calculatedAt", progress.calculatedAt());
        context.put("scopeNotice", progress.scopeNotice());
        context.put("message", progress.message());
        return context;
    }

    Map<String, Object> summarizeGraduationGoal(GraduationGoalResponse goal) {
        if (goal == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", goal.status());
        context.put("curriculumId", goal.curriculumId());
        context.put("targetGpa", goal.targetGpa());
        context.put("electiveCourseReferences", goal.electiveCourseReferences());
        context.put("electiveSelectionConfirmed", goal.electiveSelectionConfirmed());
        context.put("pendingElectiveCourseReferences", goal.pendingElectiveCourseReferences());
        context.put(
                "availableElectiveCourses",
                goal.availableElectiveCourses().stream()
                        .limit(MAXIMUM_ELECTIVES_IN_CONTEXT)
                        .toList());
        context.put("remainingCourseCount", goal.remainingCourses().size());
        context.put("remainingCredits", goal.remainingCredits());
        context.put("requiredAverageGrade4", goal.requiredAverageGrade4());
        context.put("maximumPossibleGpa", goal.maximumPossibleGpa());
        context.put("meetsTargetAtMaximum", goal.meetsTargetAtMaximum());
        context.put("calculatedAt", goal.calculatedAt());
        context.put("scopeNotice", goal.scopeNotice());
        context.put("message", goal.message());
        return context;
    }

    Map<String, Object> summarizeGpaGoal(GpaGoalResponse goal) {
        if (goal == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", goal.status());
        context.put("semester", goal.snapshot() == null ? null : goal.snapshot().semester());
        context.put("conditions", goal.conditions());
        context.put("pendingConditions", goal.pendingConditions());
        context.put("calculatedAt", goal.calculatedAt());
        context.put("message", goal.message());
        return context;
    }

    Map<String, Object> summarizePrerequisiteImpact(PrerequisiteImpactResponse response) {
        if (response == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", response.status());
        context.put("scope", response.scope());
        context.put("semester", response.semester());
        context.put("courseReferences", response.courseReferences());
        context.put("pendingCourseReferences", response.pendingCourseReferences());
        context.put("historyComplete", response.historyComplete());
        context.put("graphComplete", response.graphComplete());
        context.put("prerequisiteStatus", response.prerequisiteStatus());
        context.put("impactStatus", response.impactStatus());
        context.put(
                "subjects",
                response.courses().stream()
                        .map(course -> Map.of(
                                "subject",
                                course.subject(),
                                "directImpactCount",
                                course.directImpacts().size(),
                                "indirectImpactCount",
                                course.indirectImpacts().size(),
                                "failureAssumptionApplicable",
                                course.failureAssumptionApplicable()))
                        .toList());
        context.put("calculatedAt", response.calculatedAt());
        context.put("message", response.message());
        return context;
    }

    Map<String, Object> summarizeExamScore(MinimumExamScoreResponse response) {
        if (response == null) return null;
        var context = new LinkedHashMap<String, Object>();
        context.put("status", response.status());
        context.put("componentScore1", response.componentScore1());
        context.put("componentScore2", response.componentScore2());
        context.put("targetGradeLetter", response.targetGradeLetter());
        context.put("processScore", response.processScore());
        context.put("minimumExamScore", response.minimumExamScore());
        context.put("minimumExamScoreTwoDecimals", response.minimumExamScoreTwoDecimals());
        context.put("maximumCourseScore10", response.maximumCourseScore10());
        context.put("calculatedAt", response.calculatedAt());
        context.put("message", response.message());
        return context;
    }
}
