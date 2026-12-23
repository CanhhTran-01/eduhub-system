package com.eduhub.advisor.api.dto.response;

import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.AdvisorAcademicProfileResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;

/** Cùng một payload dùng khi lưu content TEXT, hoàn tất SSE và mở lại lịch sử. */
public record AdvisorMessagePayloadResponse(
        int schemaVersion,
        String type,
        String text,
        boolean clarification,
        AdvisorAcademicProfileResponse academicProfile,
        GpaGoalResponse gpaGoal,
        PrerequisiteImpactResponse prerequisiteImpact,
        MinimumExamScoreResponse examScore,
        AcademicProgressResponse academicProgress,
        GraduationGoalResponse graduationGoal,
        String sourceWarning,
        String displayText) {

    public static final int SCHEMA_VERSION = 3;
    public static final String TYPE = "eduhub.advisor.message";

    public AdvisorMessagePayloadResponse(
            int schemaVersion,
            String type,
            String text,
            boolean clarification,
            AdvisorAcademicProfileResponse academicProfile,
            GpaGoalResponse gpaGoal,
            PrerequisiteImpactResponse prerequisiteImpact,
            MinimumExamScoreResponse examScore,
            AcademicProgressResponse academicProgress,
            GraduationGoalResponse graduationGoal) {
        this(
                schemaVersion,
                type,
                text,
                clarification,
                academicProfile,
                gpaGoal,
                prerequisiteImpact,
                examScore,
                academicProgress,
                graduationGoal,
                null,
                null);
    }

    public AdvisorMessagePayloadResponse(
            int schemaVersion,
            String type,
            String text,
            boolean clarification,
            AdvisorAcademicProfileResponse academicProfile,
            GpaGoalResponse gpaGoal,
            PrerequisiteImpactResponse prerequisiteImpact,
            MinimumExamScoreResponse examScore) {
        this(
                schemaVersion,
                type,
                text,
                clarification,
                academicProfile,
                gpaGoal,
                prerequisiteImpact,
                examScore,
                null,
                null);
    }

    public AdvisorMessagePayloadResponse(
            int schemaVersion,
            String type,
            String text,
            boolean clarification,
            AdvisorAcademicProfileResponse academicProfile,
            GpaGoalResponse gpaGoal) {
        this(schemaVersion, type, text, clarification, academicProfile, gpaGoal, null, null);
    }

    public AdvisorMessagePayloadResponse withText(String text) {
        return withSavedText(text, sourceWarning, displayText);
    }

    public AdvisorMessagePayloadResponse withSavedText(String text, String sourceWarning, String displayText) {
        return new AdvisorMessagePayloadResponse(
                schemaVersion,
                type,
                text,
                clarification,
                academicProfile,
                gpaGoal,
                prerequisiteImpact,
                examScore,
                academicProgress,
                graduationGoal,
                sourceWarning,
                displayText);
    }
}
