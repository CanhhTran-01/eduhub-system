package com.eduhub.advisor.infrastructure.adapter;

import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.EXAM_SCORE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GPA_GOAL_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.GRADUATION_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PREREQUISITE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROFILE_TOOL;
import static com.eduhub.advisor.infrastructure.adapter.AcademicAdvisorTools.PROGRESS_TOOL;

import com.eduhub.academic.api.dto.request.GpaGoalRequest;
import com.eduhub.academic.api.dto.request.GpaGoalRequest.CourseGradeConditionRequest;
import com.eduhub.academic.api.dto.request.GraduationGoalRequest;
import com.eduhub.academic.api.dto.request.PrerequisiteImpactRequest;
import com.eduhub.academic.domain.enums.CourseGradeComparison;
import com.eduhub.academic.domain.enums.PrerequisiteAnalysisScope;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Kiểm tra và chuẩn hóa dữ liệu JSON do model cung cấp trước khi Spring AI gọi tool. */
@Component
@RequiredArgsConstructor
class AdvisorToolArguments {
    private static final int MAXIMUM_GPA_ARGUMENT_CHARACTERS = 400000;
    private static final int MAXIMUM_PREREQUISITE_ARGUMENT_CHARACTERS = 40000;

    private final ObjectMapper objectMapper;

    String normalizeToolArguments(String toolName, String arguments) {
        if (arguments == null
                || arguments.length()
                        > (GPA_GOAL_TOOL.equals(toolName)
                                ? MAXIMUM_GPA_ARGUMENT_CHARACTERS
                                : PREREQUISITE_TOOL.equals(toolName) || GRADUATION_TOOL.equals(toolName)
                                        ? MAXIMUM_PREREQUISITE_ARGUMENT_CHARACTERS
                                        : 5000)) throw new IllegalArgumentException();
        var parsedArguments = objectMapper.readTree(arguments);
        if (!parsedArguments.isObject()) throw new IllegalArgumentException();
        // PROFILE_TOOL không nhận tham số, KNOWLEDGE_SEARCH_TOOL_NAME yêu cầu query hợp lệ.
        if (PROFILE_TOOL.equals(toolName) || PROGRESS_TOOL.equals(toolName)) {
            if (!parsedArguments.isEmpty()) throw new IllegalArgumentException();
            return "{}";
        }
        if (GPA_GOAL_TOOL.equals(toolName)) return canonicalGpaArguments(parsedArguments);
        if (PREREQUISITE_TOOL.equals(toolName)) return canonicalPrerequisiteArguments(parsedArguments);
        if (EXAM_SCORE_TOOL.equals(toolName)) return canonicalExamArguments(parsedArguments);
        if (GRADUATION_TOOL.equals(toolName)) return canonicalGraduationArguments(parsedArguments);
        if (parsedArguments.size() != 1
                || !parsedArguments.has("query")
                || !parsedArguments.get("query").isString()) throw new IllegalArgumentException();
        String query = parsedArguments.get("query").asString();
        if (query.isBlank() || query.length() > 2000) throw new IllegalArgumentException();
        query = AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(query));
        return objectMapper.writeValueAsString(Map.of("query", query));
    }

    private String canonicalGpaArguments(JsonNode arguments) {
        if (arguments.size() != 2
                || !arguments.has("conditionChanges")
                || !arguments.has("resetConditions")
                || !arguments.get("resetConditions").isBoolean()) throw new IllegalArgumentException();
        var requestedConditions = arguments.get("conditionChanges");
        if (!requestedConditions.isArray() || requestedConditions.size() > GpaGoalRequest.MAXIMUM_CONDITIONS)
            throw new IllegalArgumentException();
        var conditions = new ArrayList<CourseGradeConditionRequest>();
        for (var condition : requestedConditions) {
            conditions.add(parseGpaCondition(condition));
        }
        return objectMapper.writeValueAsString(Map.of(
                "conditionChanges",
                conditions,
                "resetConditions",
                arguments.get("resetConditions").booleanValue()));
    }

    private void validateConditionCourseIdentity(JsonNode condition) {
        var reference = condition.get("courseReference");
        if (reference != null
                && !reference.isNull()
                && (!reference.isString() || reference.asString().length() > 255)) throw new IllegalArgumentException();
        var enrollmentId = condition.get("enrollmentId");
        if (enrollmentId != null
                && !enrollmentId.isNull()
                && (!enrollmentId.isIntegralNumber()
                        || !enrollmentId.canConvertToLong()
                        || enrollmentId.longValue() <= 0)) throw new IllegalArgumentException();
        if ((enrollmentId == null || enrollmentId.isNull())
                && (reference == null
                        || !reference.isString()
                        || reference.asString().isBlank())) throw new IllegalArgumentException();
    }

    private CourseGradeConditionRequest parseGpaCondition(JsonNode condition) {
        if (!condition.isObject()) throw new IllegalArgumentException();
        for (String property : condition.propertyNames()) {
            if (!Set.of("courseReference", "enrollmentId", "comparison", "gradeLetter")
                    .contains(property)) throw new IllegalArgumentException();
        }
        validateConditionCourseIdentity(condition);
        var reference = condition.get("courseReference");
        var enrollmentId = condition.get("enrollmentId");
        var comparison = condition.get("comparison");
        if (comparison == null || !comparison.isString()) throw new IllegalArgumentException();
        var relation = CourseGradeComparison.valueOf(comparison.asString());
        var letter = condition.get("gradeLetter");
        if (letter != null
                && !letter.isNull()
                && (!letter.isString() || letter.asString().length() > 10)) throw new IllegalArgumentException();
        if (relation != CourseGradeComparison.REMOVE
                && (letter == null || !letter.isString() || letter.asString().isBlank()))
            throw new IllegalArgumentException();
        return new CourseGradeConditionRequest(
                reference == null || reference.isNull()
                        ? null
                        : AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())),
                enrollmentId == null || enrollmentId.isNull() ? null : enrollmentId.longValue(),
                relation,
                letter == null || letter.isNull()
                        ? null
                        : letter.asString().strip().toUpperCase(Locale.ROOT));
    }

    private String canonicalGraduationArguments(JsonNode arguments) {
        if (arguments.size() != 3
                || !arguments.has("electiveCourseReferences")
                || !arguments.get("electiveCourseReferences").isArray()
                || arguments.get("electiveCourseReferences").size() > GraduationGoalRequest.MAXIMUM_ELECTIVE_REFERENCES
                || !arguments.has("electiveSelectionConfirmed")
                || !arguments.get("electiveSelectionConfirmed").isBoolean()
                || !arguments.has("resetPlan")
                || !arguments.get("resetPlan").isBoolean()) throw new IllegalArgumentException();
        var references = new ArrayList<String>();
        for (var reference : arguments.get("electiveCourseReferences")) {
            if (!reference.isString()
                    || reference.asString().isBlank()
                    || reference.asString().length() > 255) throw new IllegalArgumentException();
            references.add(AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())));
        }
        return objectMapper.writeValueAsString(Map.of(
                "electiveCourseReferences",
                references,
                "electiveSelectionConfirmed",
                arguments.get("electiveSelectionConfirmed").booleanValue(),
                "resetPlan",
                arguments.get("resetPlan").booleanValue()));
    }

    private String canonicalPrerequisiteArguments(JsonNode arguments) {
        if (arguments.size() != 2
                || !arguments.has("scope")
                || !arguments.get("scope").isString()
                || !arguments.has("courseReferences")
                || !arguments.get("courseReferences").isArray()
                || arguments.get("courseReferences").size() > PrerequisiteImpactRequest.MAXIMUM_COURSE_REFERENCES)
            throw new IllegalArgumentException();
        var scope = PrerequisiteAnalysisScope.valueOf(arguments.get("scope").asString());
        var references = new ArrayList<String>();
        for (var reference : arguments.get("courseReferences")) {
            if (!reference.isString()
                    || reference.asString().isBlank()
                    || reference.asString().length() > 255) throw new IllegalArgumentException();
            references.add(AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(reference.asString())));
        }
        if (scope == PrerequisiteAnalysisScope.SEMESTER_OVERVIEW && !references.isEmpty())
            throw new IllegalArgumentException();
        return objectMapper.writeValueAsString(Map.of("scope", scope, "courseReferences", references));
    }

    private String canonicalExamArguments(JsonNode arguments) {
        for (String field : arguments.propertyNames())
            if (!Set.of("componentScore1", "componentScore2", "targetGradeLetter", "resetInputs")
                    .contains(field)) throw new IllegalArgumentException();
        if (!arguments.has("resetInputs") || !arguments.get("resetInputs").isBoolean())
            throw new IllegalArgumentException();
        var canonical = new LinkedHashMap<String, Object>();
        var targetLetter = arguments.get("targetGradeLetter");
        if (targetLetter != null
                && !targetLetter.isNull()
                && (!targetLetter.isString() || targetLetter.asString().length() > 10))
            throw new IllegalArgumentException();
        canonical.put(
                "targetGradeLetter",
                targetLetter == null || targetLetter.isNull()
                        ? null
                        : AiContentPolicy.redactPromptText(AiContentPolicy.normalizeQuestion(targetLetter.asString())));
        for (String field : List.of("componentScore1", "componentScore2")) {
            var score = arguments.get(field);
            if (score != null && !score.isNull() && !score.isNumber()) throw new IllegalArgumentException();
            canonical.put(field, score == null || score.isNull() ? null : score.decimalValue());
        }
        canonical.put("resetInputs", arguments.get("resetInputs").booleanValue());
        return objectMapper.writeValueAsString(canonical);
    }
}
