package com.eduhub.advisor.application.service;

import com.eduhub.academic.api.dto.request.GpaGoalRequest;
import com.eduhub.academic.api.dto.request.GpaGoalRequest.CourseGradeConditionRequest;
import com.eduhub.academic.api.dto.request.GraduationGoalRequest;
import com.eduhub.academic.api.dto.request.PrerequisiteImpactRequest;
import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.AdvisorAcademicProfileResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GpaSimulationSnapshotResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.academic.application.facade.AcademicFacade;
import com.eduhub.academic.domain.enums.GpaGoalStatus;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisScope;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.enrollment.api.dto.request.MinimumExamScoreRequest;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import com.eduhub.enrollment.application.facade.EnrollmentFacade;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;

/** Capability đọc/tính dùng principal trong execution phía server, không nhận danh tính từ arguments của model. */
@Service
@RequiredArgsConstructor
public class AdvisorToolService {
    public static final String ADVISOR_REQUEST_ID_LOG_KEY = "advisorRequestId";
    public static final String KNOWLEDGE_SEARCH_TOOL_NAME = "searchAcademicKnowledge";
    public static final String KNOWLEDGE_SEARCH_DISPLAY_MESSAGE = "Đang tra cứu tài liệu học vụ…";

    private final AiAccessService accessService;
    private final AcademicFacade.Advisor academicFacade;
    private final AcademicKnowledgeSearchService knowledgeSearchService;
    private final AcademicFacade.GpaSimulation gpaSimulationFacade;
    private final AcademicFacade.Prerequisites prerequisiteFacade;
    private final EnrollmentFacade.ExamScore examScoreFacade;

    public AdvisorAcademicProfileResponse getAcademicProfile(AdvisorChatExecution execution) {
        accessService.requireStudent(execution.getPrincipal());
        var profile = academicFacade.findMyAcademicProfile(execution.getPrincipal());
        execution.recordAcademicProfile(profile);
        return profile;
    }

    public AcademicProgressResponse getAcademicProgress(AdvisorChatExecution execution) {
        accessService.requireStudent(execution.getPrincipal());
        execution.beginAcademicProgressQuery();
        var progress = academicFacade.findMyAcademicProgress(execution.getPrincipal());
        execution.recordAcademicProgress(progress);
        return progress;
    }

    public GraduationGoalResponse analyzeGraduationGoal(
            AdvisorChatExecution execution,
            List<String> electiveCourseReferences,
            boolean electiveSelectionConfirmed,
            boolean resetPlan) {
        accessService.requireStudent(execution.getPrincipal());
        var previous = execution.getGraduationContext();
        execution.beginGraduationGoalAnalysis();
        boolean keepsPreviousSelection = !resetPlan && previous != null && electiveCourseReferences.isEmpty();
        // Chỉ kế thừa lựa chọn người dùng, không dùng GPA/cận từ history thay dữ liệu hiện hành.
        var effectiveReferences = keepsPreviousSelection
                ? previous.pendingElectiveCourseReferences().isEmpty()
                        ? previous.electiveCourseReferences()
                        : previous.pendingElectiveCourseReferences()
                : electiveCourseReferences;
        var request = new GraduationGoalRequest(
                !resetPlan && previous != null ? previous.curriculumId() : null,
                effectiveReferences,
                electiveSelectionConfirmed || (keepsPreviousSelection && previous.electiveSelectionConfirmed()));
        var goal = academicFacade.analyzeMyGraduationGoal(execution.getPrincipal(), request);
        execution.recordGraduationGoal(goal);
        return goal;
    }

    public PrerequisiteImpactResponse analyzePrerequisiteImpact(
            AdvisorChatExecution execution, PrerequisiteAnalysisScope scope, List<String> courseReferences) {
        accessService.requireStudent(execution.getPrincipal());
        execution.beginPrerequisiteAnalysis();
        var response = prerequisiteFacade.analyzeMyPrerequisites(
                execution.getPrincipal(), new PrerequisiteImpactRequest(scope, courseReferences));
        execution.recordPrerequisiteImpact(response);
        return response;
    }

    public MinimumExamScoreResponse solveExamScore(
            AdvisorChatExecution execution,
            BigDecimal componentScore1,
            BigDecimal componentScore2,
            String targetGradeLetter,
            boolean resetInputs) {
        accessService.requireStudent(execution.getPrincipal());
        var previous = execution.getExamScoreContext();
        execution.beginExamScoreCalculation();
        // Đủ hai điểm bắt đầu phép tính mới. Chỉ kế thừa đầu vào còn thiếu khi người dùng hỏi tiếp.
        boolean canInherit = !resetInputs && previous != null && (componentScore1 == null || componentScore2 == null);
        // Ưu tiên mục tiêu trong câu hỏi hiện tại để bản tóm tắt hoặc tham số của model không làm đổi dấu cộng.
        String requestedGradeLetter = AiContentPolicy.findExplicitExamTargetGradeLetter(execution.getQuestion());
        if (requestedGradeLetter == null) requestedGradeLetter = targetGradeLetter;
        if (requestedGradeLetter == null && canInherit) requestedGradeLetter = previous.targetGradeLetter();
        var request = new MinimumExamScoreRequest(
                componentScore1 != null ? componentScore1 : canInherit ? previous.componentScore1() : null,
                componentScore2 != null ? componentScore2 : canInherit ? previous.componentScore2() : null,
                requestedGradeLetter);
        var response = examScoreFacade.solveMinimumExamScore(request);
        execution.recordExamScore(response);
        return response;
    }

    public GpaGoalResponse solveGpaGoal(
            AdvisorChatExecution execution,
            List<CourseGradeConditionRequest> conditionChanges,
            boolean resetConditions) {
        accessService.requireStudent(execution.getPrincipal());
        execution.checkCanContinue();
        var previousGoal = execution.getGpaContext();
        execution.beginGpaGoalSearch();
        var snapshot = gpaSimulationFacade.findMySnapshot(execution.getPrincipal());
        GpaGoalResponse goal;
        if (!resetConditions
                && previousGoal != null
                && !snapshot.semester()
                        .getId()
                        .equals(previousGoal.snapshot().semester().getId())) {
            goal = buildSemesterChangeClarification(snapshot, previousGoal, conditionChanges);
        } else {
            var existingConditions = resetConditions || previousGoal == null
                    ? List.<CourseGradeConditionRequest>of()
                    : previousGoal.conditions();
            // Khi chỉ yêu cầu tính lại sau cập nhật Profile, giữ cả điều kiện đang chờ của lượt trước.
            var effectiveChanges = !resetConditions && previousGoal != null && conditionChanges.isEmpty()
                    ? previousGoal.pendingConditions()
                    : conditionChanges;
            goal = gpaSimulationFacade.solveMyGpaGoal(
                    execution.getPrincipal(),
                    new GpaGoalRequest(snapshot.snapshotRef(), existingConditions, effectiveChanges));
        }
        execution.recordGpaGoal(goal);
        return goal;
    }

    private GpaGoalResponse buildSemesterChangeClarification(
            GpaSimulationSnapshotResponse snapshot,
            GpaGoalResponse previousGoal,
            List<CourseGradeConditionRequest> conditionChanges) {
        return GpaGoalResponse.builder()
                .status(GpaGoalStatus.NEEDS_CLARIFICATION)
                .snapshot(snapshot)
                .conditions(List.of())
                .pendingConditions(conditionChanges)
                .calculatedAt(snapshot.observedAt())
                .message("Kết quả trước thuộc kỳ "
                        + previousGoal.snapshot().semester().getSemesterName()
                        + "; phép tính mới chỉ chạy ở kỳ "
                        + snapshot.semester().getSemesterName()
                        + ". Bạn muốn bắt đầu phương án cho kỳ hiện tại với các điều kiện nào?")
                .build();
    }

    public List<KnowledgePassage> searchAcademicKnowledge(AdvisorChatExecution execution, String query) {
        accessService.requireStudent(execution.getPrincipal());
        execution.checkCanContinue();
        // Gắn mã lượt vào các log truy xuất và dọn MDC trước khi worker xử lý lượt khác.
        try (var requestLogContext = MDC.putCloseable(
                ADVISOR_REQUEST_ID_LOG_KEY, execution.getRequestId().toString())) {
            var chunks = knowledgeSearchService.findRelevantKnowledge(query);
            execution.recordKnowledgeChunks(chunks);
            return chunks.stream()
                    .map(chunk -> new KnowledgePassage(
                            "K" + chunk.chunkId(),
                            chunk.chunkId(),
                            chunk.sourceTitle(),
                            chunk.pageNumber(),
                            chunk.effectiveDate(),
                            AiContentPolicy.redactPromptText(chunk.content())))
                    .toList();
        }
    }

    public record KnowledgePassage(
            String referenceCode,
            Long chunkId,
            String sourceTitle,
            Integer pageNumber,
            LocalDate effectiveDate,
            String content) {}
}
