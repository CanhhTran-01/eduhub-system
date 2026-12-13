package com.eduhub.advisor.infrastructure.adapter;

import com.eduhub.academic.api.dto.request.GpaGoalRequest.CourseGradeConditionRequest;
import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.AdvisorAcademicProfileResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisScope;
import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorToolService;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import java.math.BigDecimal;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

/**
 * Khai báo các tool học vụ cho Spring AI. Mỗi lượt chat tạo một instance riêng để giữ execution và principal
 * phía server, không đưa chúng vào tham số do model cung cấp hoặc chia sẻ giữa các sinh viên.
 */
@RequiredArgsConstructor
public final class AcademicAdvisorTools {
    static final String PROFILE_TOOL = "getAcademicProfile";
    static final String GPA_GOAL_TOOL = "solveGpaGoal";
    static final String PREREQUISITE_TOOL = "analyzePrerequisiteImpact";
    static final String EXAM_SCORE_TOOL = "solveExamScore";
    static final String PROGRESS_TOOL = "getAcademicProgress";
    static final String GRADUATION_TOOL = "analyzeGraduationGoal";

    private final AdvisorToolService toolService;
    private final AdvisorChatExecution execution;

    @Tool(
            name = PROFILE_TOOL,
            description =
                    "Read existing GPA, credits, saved goals, and history completeness when the student asks to see their figures.")
    public AdvisorAcademicProfileResponse getAcademicProfile() {
        return toolService.getAcademicProfile(execution);
    }

    @Tool(
            name = PROGRESS_TOOL,
            description =
                    "Assess actual semester GPAs, credits, latest failed attempts, and counts of courses with multiple attempts. "
                            + "Distinguish missing grades from incomplete history; trends require complete history and two ended, fully graded semesters.")
    public AcademicProgressResponse getAcademicProgress() {
        return toolService.getAcademicProgress(execution);
    }

    @Tool(
            name = GRADUATION_TOOL,
            description =
                    "Analyze the student's saved graduation GPA goal and whether the remaining plan can reach it. "
                            + "This tool reads the saved goal and academic record itself. With no new elective input, call with "
                            + "electiveCourseReferences=[], electiveSelectionConfirmed=false and resetPlan=false. "
                            + "Returns the required average and GPA upper bound, replacing old attempts on retakes. "
                            + "Never auto-select electives. Plan-specific GPA only: no guarantee of elective groups, certificates, "
                            + "equivalencies, course offerings, or graduation eligibility. Missing credits are not the GPA denominator.")
    public GraduationGoalResponse analyzeGraduationGoal(
            @ToolParam(
                            description =
                                    "Full elective codes/names; changes replace the set. [] preserves prior selections if resetPlan=false, otherwise starts empty.")
                    List<String> electiveCourseReferences,
            @ToolParam(
                            description =
                                    "true only after the student explicitly confirms the entire elective set, including [].")
                    boolean electiveSelectionConfirmed,
            @ToolParam(
                            description =
                                    "true only when the student requests discarding the old elective plan or starting over.")
                    boolean resetPlan) {
        return toolService.analyzeGraduationGoal(
                execution, electiveCourseReferences, electiveSelectionConfirmed, resetPlan);
    }

    @Tool(
            name = PREREQUISITE_TOOL,
            description =
                    "Analyze prerequisites and failure impact from actual records. Requests about all courses this semester, "
                            + "including follow-ups confirming the whole semester, are ready for SEMESTER_OVERVIEW with courseReferences=[]. "
                            + "Call it without asking for confirmation or course codes; the backend loads the registrations. "
                            + "COURSE_IMPACT is for selected courses in the curriculum or current semester, including unregistered ones. Separate pre-semester "
                            + "eligibility from direct/indirect failure impacts; passed results stay valid and stop propagation. "
                            + "No semester-wide F assumptions, GPA-condition changes, or claims of semester delays.")
    public PrerequisiteImpactResponse analyzePrerequisiteImpact(
            @ToolParam(
                            description =
                                    "SEMESTER_OVERVIEW for all registered courses this semester; COURSE_IMPACT for selected courses.")
                    PrerequisiteAnalysisScope scope,
            @ToolParam(
                            description =
                                    "SEMESTER_OVERVIEW: [] is the complete input. COURSE_IMPACT: course codes or names from the latest request or relevant history.")
                    List<String> courseReferences) {
        return toolService.analyzePrerequisiteImpact(execution, scope, courseReferences);
    }

    @Tool(
            name = EXAM_SCORE_TOOL,
            description = "Calculate trial process score and minimum final exam scores (KTHP, thi hết môn) from entered TP1 and TP2. "
                    + "A request for điểm thi qua môn asks for the minimum final exam score needed to pass. "
                    + "Without a target letter, return the thresholds for all configured grade bands. "
                    + "For a specific target letter, return only that threshold. A course name is unnecessary. "
                    + "Ask for missing scores; never infer or fetch grades. Backend verifies the rounding and reachability. "
                    + "For an explicit follow-up on the last calculation, pass only changed inputs.")
    public MinimumExamScoreResponse solveExamScore(
            @ToolParam(
                            description = "TP1: number 0..10, up to 3 decimals; null if missing or unchanged.",
                            required = false)
                    BigDecimal componentScore1,
            @ToolParam(
                            description =
                                    "TP2 (điểm giữa kỳ, điểm kiểm tra giữa kỳ or giữa kì), weighted 0.7 in the process score. "
                                            + "Number 0..10, up to 3 decimals. Use null if missing or unchanged.",
                            required = false)
                    BigDecimal componentScore2,
            @ToolParam(
                            description =
                                    "Copy the exact target grade from the current question, including its plus sign. "
                                            + "A and A+, B and B+, C and C+, D and D+ are distinct. The current question takes priority over the summary and history. "
                                            + "Omit for a new calculation across all bands or when the previous target is unchanged in a follow-up.",
                            required = false)
                    String targetGradeLetter,
            @ToolParam(
                            description =
                                    "True for a fresh calculation; false only when the user follows up on the prior calculation.")
                    boolean resetInputs) {
        return toolService.solveExamScore(execution, componentScore1, componentScore2, targetGradeLetter, resetInputs);
    }

    @Tool(
            name = GPA_GOAL_TOOL,
            description =
                    "Find a current-semester GPA plan for the saved Profile goal; backend loads semester/courses/scale. "
                            + "Use for planning even if the existing profile figures were already read. "
                            + "Send all new conditions together; changes replace that course's prior conditions while other courses persist. "
                            + "For clarification, resend all pendingConditions, changing only clarified parts. Never adopt solver-proposed grades as conditions. "
                            + "SOLVED with optimal=false is feasible, but optimality is unproven. SEARCH_LIMIT_REACHED is unresolved.")
    public GpaGoalResponse solveGpaGoal(
            @ToolParam(
                            description =
                                    "Changes using courseReference (code/name), backend-supplied enrollmentId only, comparison, gradeLetter. "
                                            + "EXACT=exact grade; AT_MOST/AT_LEAST=upper/lower bound; REMOVE=drop conditions (no gradeLetter); "
                                            + "UNSPECIFIED=ambiguous 'get B'. [] preserves conditions.")
                    List<CourseGradeConditionRequest> conditionChanges,
            @ToolParam(
                            description =
                                    "true only when the student requests clearing all conditions or restarting the current semester.")
                    boolean resetConditions) {
        return toolService.solveGpaGoal(execution, conditionChanges, resetConditions);
    }

    @Tool(
            name = AdvisorToolService.KNOWLEDGE_SEARCH_TOOL_NAME,
            description =
                    "Retrieve academic regulations, procedures, or general formulas with citation references. Reuse current-turn passages when sufficient.")
    public List<KnowledgePassage> searchAcademicKnowledge(
            @ToolParam(
                            description =
                                    "Complete contextual question, nonblank, at most 2000 characters. Keep distinct academic terms and requested document references; clarify missing subjects first.")
                    String query) {
        return toolService.searchAcademicKnowledge(execution, query);
    }
}
