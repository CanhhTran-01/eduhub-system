package com.eduhub.academic.application.service;

import com.eduhub.academic.api.dto.response.*;
import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.StudentAcademicOverviewResponse;
import com.eduhub.academic.api.dto.response.StudentSemesterRegistrationResponse;
import com.eduhub.academic.api.dto.response.StudentTranscriptResponse;
import com.eduhub.academic.api.dto.response.StudentTranscriptResponse.*;
import com.eduhub.academic.application.exception.StudentAcademicException;
import com.eduhub.academic.domain.policy.AcademicPerformancePolicy;
import com.eduhub.academic.domain.policy.AcademicPerformancePolicy.GradedAttempt;
import com.eduhub.curriculum.api.dto.response.SubjectPrerequisitesResponse;
import com.eduhub.curriculum.api.dto.response.SubjectSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.enrollment.api.dto.response.StudentLearningHistoryResponse;
import com.eduhub.enrollment.api.dto.response.StudentLearningHistoryResponse.LearningRecordResponse;
import com.eduhub.enrollment.application.facade.EnrollmentFacade;
import com.eduhub.enrollment.domain.enums.EnrollmentStatus;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.identity.domain.enums.RoleName;
import com.eduhub.people.api.dto.response.StudentAcademicProfileResponse;
import com.eduhub.people.application.facade.PeopleFacade;
import com.eduhub.scheduling.api.dto.response.SemesterResponse;
import com.eduhub.scheduling.application.facade.SchedulingFacade;
import com.eduhub.shared.exception.ErrorCode;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class StudentAcademicQueryService {
    private final IdentityFacade identityFacade;
    private final PeopleFacade.Academic peopleFacade;
    private final EnrollmentFacade.StudentRecords studentRecords;
    private final CurriculumFacade.Academic curriculumFacade;
    private final SchedulingFacade.AcademicCalendar academicCalendar;
    private final Clock clock;

    public StudentAcademicOverviewResponse findMyAcademicOverview(Jwt principal) {
        StudentAcademicProfileResponse student = requireStudentProfile(principal);
        StudentLearningHistoryResponse history = studentRecords.findLearningHistory(student.studentId());
        Map<Long, SemesterResponse> semestersById = loadSemesters(history);
        var currentSemester = academicCalendar.findCurrentSemester().orElse(null);
        if (currentSemester != null) semestersById.put(currentSemester.getId(), currentSemester);
        var currentCourses = currentSemester == null
                ? List.<LearningRecordResponse>of()
                : history.enrollments().stream()
                        .filter(enrollment -> enrollment.semesterId().equals(currentSemester.getId()))
                        .toList();
        var currentGrades = gradedAttempts(currentCourses);
        var completedPeriodCourses = history.enrollments().stream()
                .filter(enrollment -> !semestersById
                        .get(enrollment.semesterId())
                        .getStartDate()
                        .isAfter(LocalDate.now(clock)))
                .toList();
        var latestGrades =
                AcademicPerformancePolicy.selectLatestAttemptsBySubject(gradedAttempts(completedPeriodCourses));
        var curriculum = curriculumFacade
                .findCurriculum(student.majorId(), student.cohortId(), student.trainingType())
                .orElse(null);

        // TODO: sau này sẽ có Scheduler xét/cập nhật cảnh báo theo quy chế, tại đây chỉ lấy dữ liệu ra
        return new StudentAcademicOverviewResponse(
                student,
                currentSemester,
                sortedSemesters(semestersById.values()),
                history.historyComplete() ? AcademicPerformancePolicy.calculateGpa(latestGrades) : null,
                AcademicPerformancePolicy.calculateGpa(currentGrades),
                history.historyComplete() ? AcademicPerformancePolicy.calculateAccumulatedCredits(latestGrades) : null,
                curriculum == null ? null : curriculum.requiredGraduationCredits(),
                currentSemester == null ? null : registeredCredits(currentCourses),
                currentCourses.size(),
                currentGrades.size(),
                history.historyComplete(),
                history.firstSupportedAdmissionYear(),
                history.scopeNotice());
    }

    /** Đọc diễn biến từ kết quả thật, loại kỳ tương lai và không xét cảnh báo trong thao tác đọc. */
    public AcademicProgressResponse findMyAcademicProgress(Jwt principal) {
        var student = requireStudentForProgress(principal);
        var history = studentRecords.findLearningHistory(student.studentId());
        var semestersById = loadSemesters(history);
        LocalDate today = LocalDate.now(clock);
        var observedCourses = history.enrollments().stream()
                .filter(course ->
                        !semestersById.get(course.semesterId()).getStartDate().isAfter(today))
                .toList();
        var semesterProgress = summarizeSemesterProgress(observedCourses, semestersById.values(), today);
        var latestGrades = AcademicPerformancePolicy.selectLatestAttemptsBySubject(gradedAttempts(observedCourses));
        var failedCourses = listFailedCoursesFromLatestAttempts(observedCourses, latestGrades);
        int retakenSubjects = AcademicPerformancePolicy.countSubjectsWithMultipleAttempts(
                observedCourses.stream().map(LearningRecordResponse::subjectId).toList());
        var completedSemesters = semesterProgress.stream()
                .filter(semester -> semester.ended() && semester.resultsComplete() && semester.semesterGpa() != null)
                .toList();
        // Không lấy GPA mới công bố một phần làm xu hướng của các kỳ đã hoàn tất.
        var gpaChange = AcademicPerformancePolicy.calculateCompletedSemesterGpaChange(
                history.historyComplete(),
                completedSemesters.stream()
                        .map(AcademicProgressResponse.SemesterProgressResponse::semesterGpa)
                        .toList());
        var curriculum = curriculumFacade
                .findCurriculum(student.majorId(), student.cohortId(), student.trainingType())
                .orElse(null);
        Integer requiredCredits = curriculum == null ? null : curriculum.requiredGraduationCredits();
        Integer accumulatedCredits =
                history.historyComplete() ? AcademicPerformancePolicy.calculateAccumulatedCredits(latestGrades) : null;
        return new AcademicProgressResponse(
                history.historyComplete(),
                history.scopeNotice(),
                history.historyComplete() ? AcademicPerformancePolicy.calculateGpa(latestGrades) : null,
                accumulatedCredits,
                requiredCredits,
                AcademicPerformancePolicy.calculateCreditsToRequirement(accumulatedCredits, requiredCredits),
                history.historyComplete() ? AcademicPerformancePolicy.calculateFailedCredits(latestGrades) : null,
                retakenSubjects,
                gpaChange,
                semesterProgress,
                failedCourses,
                LocalDateTime.now(clock),
                "Số liệu từ kết quả thật đang quản lý; kỳ chưa đủ điểm được đánh dấu riêng. "
                        + "Khoảng thiếu tín chỉ chỉ đối chiếu ngưỡng, không xác định kế hoạch còn lại hoặc kết luận cảnh báo/tốt nghiệp.");
    }

    private List<AcademicProgressResponse.SemesterProgressResponse> summarizeSemesterProgress(
            List<LearningRecordResponse> observedCourses, Collection<SemesterResponse> semesters, LocalDate today) {
        var coursesBySemester =
                observedCourses.stream().collect(Collectors.groupingBy(LearningRecordResponse::semesterId));
        return sortedSemesters(semesters).stream()
                .filter(semester -> coursesBySemester.containsKey(semester.getId()))
                .map(semester -> {
                    var courses = coursesBySemester.get(semester.getId());
                    var grades = gradedAttempts(courses);
                    return new AcademicProgressResponse.SemesterProgressResponse(
                            semester.getId(),
                            semester.getSemesterName(),
                            semester.getStartDate(),
                            semester.getEndDate().isBefore(today),
                            grades.size() == courses.size(),
                            courses.size(),
                            grades.size(),
                            registeredCredits(courses),
                            AcademicPerformancePolicy.calculateGradedCredits(grades),
                            AcademicPerformancePolicy.calculateGpa(grades));
                })
                .toList();
    }

    private List<AcademicProgressResponse.FailedCourseResponse> listFailedCoursesFromLatestAttempts(
            List<LearningRecordResponse> observedCourses, List<GradedAttempt> latestGrades) {
        var coursesByEnrollmentId = observedCourses.stream()
                .collect(Collectors.toMap(LearningRecordResponse::enrollmentId, Function.identity()));
        return latestGrades.stream()
                .filter(attempt -> !attempt.passed())
                .map(attempt -> coursesByEnrollmentId.get(attempt.enrollmentId()))
                .sorted(Comparator.comparing(LearningRecordResponse::subjectCode)
                        .thenComparing(LearningRecordResponse::enrollmentId))
                .map(course -> new AcademicProgressResponse.FailedCourseResponse(
                        course.enrollmentId(),
                        course.subjectId(),
                        course.subjectCode(),
                        course.subjectName(),
                        course.credits()))
                .toList();
    }

    public StudentTranscriptResponse findMyTranscript(Jwt principal, Long semesterId) {
        var student = requireStudentProfile(principal);
        var history = studentRecords.findLearningHistory(student.studentId());
        var semestersById = loadSemesters(history);
        if (semesterId != null) semestersById.put(semesterId, academicCalendar.findSemester(semesterId));
        var displayedCourses = history.enrollments().stream()
                .filter(enrollment -> semesterId == null || semesterId.equals(enrollment.semesterId()))
                .toList();
        var coursesBySemester =
                displayedCourses.stream().collect(Collectors.groupingBy(LearningRecordResponse::semesterId));
        var prerequisitesBySubject = curriculumFacade
                .findPrerequisitesBySubjectIds(displayedCourses.stream()
                        .map(LearningRecordResponse::subjectId)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(
                        SubjectPrerequisitesResponse::subjectId, SubjectPrerequisitesResponse::prerequisites));
        List<SemesterTranscriptResponse> groups = sortedSemesters(semestersById.values()).stream()
                .filter(semester -> semesterId == null
                        ? coursesBySemester.containsKey(semester.getId())
                        : semesterId.equals(semester.getId()))
                .map(semester -> toSemesterTranscript(
                        semester,
                        coursesBySemester.getOrDefault(semester.getId(), List.of()),
                        history,
                        semestersById,
                        prerequisitesBySubject))
                .toList();
        return new StudentTranscriptResponse(history.historyComplete(), history.scopeNotice(), groups);
    }

    public StudentSemesterRegistrationResponse findMySemesterRegistrations(Jwt principal, long semesterId) {
        var transcript = findMyTranscript(principal, semesterId);
        var semesterTranscript = transcript.semesters().getFirst();
        return new StudentSemesterRegistrationResponse(
                semesterTranscript.semester(),
                semesterTranscript.registeredCredits(),
                transcript.historyComplete(),
                transcript.scopeNotice(),
                semesterTranscript.courses());
    }

    private StudentAcademicProfileResponse requireStudentProfile(Jwt principal) {
        requireAccessPrincipal(principal);
        // Các truy vấn cá nhân luôn chọn hồ sơ theo User ID đã xác thực.
        return peopleFacade.findStudentByUserId(
                identityFacade.requireCurrentUser(principal).getId());
    }

    private StudentAcademicProfileResponse requireStudentForProgress(Jwt principal) {
        requireAccessPrincipal(principal);
        var user = identityFacade.requireCurrentUser(principal);
        if (!RoleName.STUDENT.name().equals(user.getRole())) throw new StudentAcademicException(ErrorCode.UNAUTHORIZED);
        return peopleFacade.findStudentByUserId(user.getId());
    }

    private void requireAccessPrincipal(Jwt principal) {
        if (principal == null) throw new StudentAcademicException(ErrorCode.UNAUTHENTICATED);
        if (!AccessTokenPurpose.ACCESS.name().equals(principal.getClaim(AccessTokenPurpose.CLAIM_NAME)))
            throw new StudentAcademicException(ErrorCode.FIRST_LOGIN_REQUIRED);
    }

    private Map<Long, SemesterResponse> loadSemesters(StudentLearningHistoryResponse history) {
        var semesterIds = history.enrollments().stream()
                .map(LearningRecordResponse::semesterId)
                .collect(Collectors.toSet());
        var semestersById = academicCalendar.findSemestersByIds(semesterIds).stream()
                .collect(Collectors.toMap(
                        SemesterResponse::getId, Function.identity(), (first, second) -> first, LinkedHashMap::new));
        if (semestersById.size() != semesterIds.size())
            throw new StudentAcademicException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);
        return semestersById;
    }

    private List<SemesterResponse> sortedSemesters(Collection<SemesterResponse> semesters) {
        return semesters.stream()
                .sorted(Comparator.comparing(SemesterResponse::getStartDate)
                        .reversed()
                        .thenComparing(SemesterResponse::getId, Comparator.reverseOrder()))
                .toList();
    }

    private int registeredCredits(List<LearningRecordResponse> courses) {
        // Lượt đạt/rớt vẫn là học phần đã đăng ký của kỳ; có điểm không làm tổng tín chỉ đăng ký giảm xuống.
        // Nguồn đọc đã loại lượt hủy và xóa mềm, tín chỉ luôn lấy snapshot của từng lượt học.
        return courses.stream().mapToInt(LearningRecordResponse::credits).sum();
    }

    private List<GradedAttempt> gradedAttempts(List<LearningRecordResponse> courses) {
        return courses.stream()
                .filter(enrollment -> enrollment.status() == EnrollmentStatus.COMPLETED
                        || enrollment.status() == EnrollmentStatus.FAILED)
                .filter(enrollment -> enrollment.courseScore4() != null)
                .map(enrollment -> new GradedAttempt(
                        enrollment.enrollmentId(),
                        enrollment.subjectId(),
                        enrollment.credits(),
                        enrollment.academicYearStart(),
                        enrollment.semesterNumber(),
                        enrollment.registeredAt(),
                        enrollment.courseScore4(),
                        enrollment.status() == EnrollmentStatus.COMPLETED))
                .toList();
    }

    private SemesterTranscriptResponse toSemesterTranscript(
            SemesterResponse semester,
            List<LearningRecordResponse> courses,
            StudentLearningHistoryResponse history,
            Map<Long, SemesterResponse> semestersById,
            Map<Long, List<SubjectSimpleResponse>> prerequisitesBySubject) {
        var grades = gradedAttempts(courses);
        // chỉ lọc lịch sử học tập tính đến học kỳ của semesterId, không lấy kì sau
        var historyThroughSemester = history.enrollments().stream()
                .filter(enrollment -> !semestersById
                        .get(enrollment.semesterId())
                        .getStartDate()
                        .isAfter(semester.getStartDate()))
                .toList();
        var latestGrades =
                AcademicPerformancePolicy.selectLatestAttemptsBySubject(gradedAttempts(historyThroughSemester));
        var academicCourses = courses.stream()
                .sorted(Comparator.comparing(LearningRecordResponse::subjectCode)
                        .thenComparing(LearningRecordResponse::enrollmentId))
                .map(enrollment -> toAcademicCourse(enrollment, history, prerequisitesBySubject))
                .toList();
        return new SemesterTranscriptResponse(
                semester,
                AcademicPerformancePolicy.calculateGpa(grades),
                history.historyComplete() ? AcademicPerformancePolicy.calculateGpa(latestGrades) : null,
                history.historyComplete() ? AcademicPerformancePolicy.calculateAccumulatedCredits(latestGrades) : null,
                registeredCredits(courses),
                grades.size(),
                academicCourses);
    }

    private AcademicCourseResponse toAcademicCourse(
            LearningRecordResponse enrollment,
            StudentLearningHistoryResponse history,
            Map<Long, List<SubjectSimpleResponse>> prerequisitesBySubject) {
        var prerequisites = prerequisitesBySubject.getOrDefault(enrollment.subjectId(), List.of()).stream()
                .map(subject -> new PrerequisiteResponse(
                        subject,
                        history.passedSubjectIds().contains(subject.getId())
                                ? Boolean.TRUE
                                : history.historyComplete() ? Boolean.FALSE : null))
                .toList();
        Boolean prerequisitesMet =
                prerequisites.stream().allMatch(prerequisite -> Boolean.TRUE.equals(prerequisite.passed()))
                        ? Boolean.TRUE
                        : history.historyComplete() ? Boolean.FALSE : null;
        return new AcademicCourseResponse(enrollment, prerequisitesMet, prerequisites);
    }
}
