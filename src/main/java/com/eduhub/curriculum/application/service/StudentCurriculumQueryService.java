package com.eduhub.curriculum.application.service;

import com.eduhub.curriculum.api.dto.response.CurriculumResponse;
import com.eduhub.curriculum.api.dto.response.CurriculumSubjectResponse;
import com.eduhub.curriculum.api.dto.response.StudentCurriculumResponse;
import com.eduhub.curriculum.api.dto.response.StudentCurriculumResponse.PlannedSemesterResponse;
import com.eduhub.curriculum.api.dto.response.StudentCurriculumResponse.PlannedSubjectResponse;
import com.eduhub.curriculum.api.dto.response.SubjectPrerequisitesResponse;
import com.eduhub.curriculum.api.dto.response.SubjectSimpleResponse;
import com.eduhub.curriculum.application.exception.StudentCurriculumException;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.curriculum.domain.enums.TrainingType;
import com.eduhub.curriculum.domain.model.Subject;
import com.eduhub.curriculum.domain.model.SubjectPrerequisite;
import com.eduhub.curriculum.domain.repository.SubjectPrerequisiteRepository;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.people.application.facade.PeopleFacade;
import com.eduhub.shared.exception.ErrorCode;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class StudentCurriculumQueryService {
    private final IdentityFacade identityFacade;
    private final PeopleFacade.Enrollment peopleFacade;
    private final CurriculumFacade.Catalog curriculumCatalog;
    private final SubjectPrerequisiteRepository prerequisiteRepository;

    public StudentCurriculumResponse findMyCurriculum(Jwt principal) {
        if (principal == null) throw new StudentCurriculumException(ErrorCode.UNAUTHENTICATED);
        if (!AccessTokenPurpose.ACCESS.name().equals(principal.getClaim(AccessTokenPurpose.CLAIM_NAME)))
            throw new StudentCurriculumException(ErrorCode.FIRST_LOGIN_REQUIRED);
        var currentUser = identityFacade.requireCurrentUser(principal);
        var student = peopleFacade.findStudentByUserId(currentUser.getId());
        return findCurriculum(student.majorId(), student.cohortId(), student.trainingType())
                .orElseThrow(() -> new StudentCurriculumException(ErrorCode.CURRICULUM_NOT_FOUND));
    }

    public Optional<StudentCurriculumResponse> findCurriculum(Long majorId, Long cohortId, TrainingType trainingType) {
        if (majorId == null || cohortId == null || trainingType == null) return Optional.empty();
        return curriculumCatalog.findCurriculum(majorId, cohortId, trainingType).map(this::buildCurriculumResponse);
    }

    private StudentCurriculumResponse buildCurriculumResponse(CurriculumResponse curriculum) {
        int durationSemesters = curriculum.getDurationSemesters();
        List<CurriculumSubjectResponse> curriculumSubjects = curriculum.getSubjects();
        requireValidSemesterRange(curriculumSubjects, durationSemesters);
        List<PlannedSemesterResponse> plannedSemesters = buildPlannedSemesters(curriculumSubjects, durationSemesters);
        return new StudentCurriculumResponse(
                curriculum.getId(),
                curriculum.getCurriculumCode(),
                curriculum.getCurriculumName(),
                curriculum.getMajorId(),
                curriculum.getMajorName(),
                curriculum.getCohortId(),
                curriculum.getCohortCode(),
                curriculum.getTrainingType(),
                durationSemesters,
                curriculum.getRequiredGraduationCredits(),
                curriculum.getTotalCredits(),
                plannedSemesters);
    }

    private void requireValidSemesterRange(List<CurriculumSubjectResponse> curriculumSubjects, int durationSemesters) {
        if (durationSemesters < 1
                || curriculumSubjects.stream()
                        .anyMatch(subject -> subject.getRecommendSemester() < 1
                                || subject.getRecommendSemester() > durationSemesters)) {
            throw new StudentCurriculumException(ErrorCode.CURRICULUM_DATA_INCOMPLETE);
        }
    }

    private List<PlannedSemesterResponse> buildPlannedSemesters(
            List<CurriculumSubjectResponse> curriculumSubjects, int durationSemesters) {
        var subjectsBySemester = curriculumSubjects.stream()
                .collect(Collectors.groupingBy(CurriculumSubjectResponse::getRecommendSemester));
        return IntStream.rangeClosed(1, durationSemesters)
                .mapToObj(semesterNumber -> new PlannedSemesterResponse(
                        semesterNumber,
                        subjectsBySemester.getOrDefault(semesterNumber, List.of()).stream()
                                .sorted(Comparator.comparing(CurriculumSubjectResponse::getSubjectCode))
                                .map(this::toPlannedSubjectResponse)
                                .toList()))
                .toList();
    }

    private PlannedSubjectResponse toPlannedSubjectResponse(CurriculumSubjectResponse subject) {
        return new PlannedSubjectResponse(
                subject.getSubjectId(),
                subject.getSubjectCode(),
                subject.getSubjectName(),
                subject.getCredits(),
                subject.getSubjectType());
    }

    public List<SubjectPrerequisitesResponse> findPrerequisitesBySubjectIds(Set<Long> subjectIds) {
        if (subjectIds.isEmpty()) return List.of();
        var prerequisitesBySubjectId = prerequisiteRepository.findAllBySubject_IdInAndDeletedFalse(subjectIds).stream()
                .collect(Collectors.groupingBy(link -> link.getSubject().getId()));
        // Chỉ đọc cạnh hiện hành, giữ cả môn tiên quyết lịch sử đã ngừng/ẩn như điều kiện đăng ký hiện có.
        return subjectIds.stream()
                .sorted()
                .map(subjectId -> new SubjectPrerequisitesResponse(
                        subjectId,
                        prerequisitesBySubjectId.getOrDefault(subjectId, List.of()).stream()
                                .map(SubjectPrerequisite::getPrerequisiteSubject)
                                .map(this::toPrerequisiteResponse)
                                .sorted(Comparator.comparing(SubjectSimpleResponse::getSubjectCode))
                                .toList()))
                .toList();
    }

    private SubjectSimpleResponse toPrerequisiteResponse(Subject prerequisite) {
        return SubjectSimpleResponse.builder()
                .id(prerequisite.getId())
                .subjectCode(prerequisite.getSubjectCode())
                .subjectName(prerequisite.getSubjectName())
                .credits(prerequisite.getCredits())
                .totalTeachingPeriods(prerequisite.getTotalTeachingPeriods())
                .build();
    }
}
