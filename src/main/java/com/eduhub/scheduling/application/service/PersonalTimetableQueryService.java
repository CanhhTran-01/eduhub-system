package com.eduhub.scheduling.application.service;

import com.eduhub.curriculum.api.dto.response.SubjectSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.enrollment.api.dto.response.StudentLearningHistoryResponse;
import com.eduhub.enrollment.application.facade.EnrollmentFacade;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.people.api.dto.response.LecturerDetailResponse;
import com.eduhub.people.application.facade.PeopleFacade;
import com.eduhub.scheduling.api.dto.request.ModuleClassWeeklyTimetableRequest;
import com.eduhub.scheduling.api.dto.request.WeeklyTimetableRequest;
import com.eduhub.scheduling.api.dto.response.*;
import com.eduhub.scheduling.api.dto.response.ClassScheduleResponse;
import com.eduhub.scheduling.api.dto.response.ModuleClassSimpleResponse;
import com.eduhub.scheduling.api.dto.response.WeeklyTimetableResponse;
import com.eduhub.scheduling.api.dto.response.WeeklyTimetableResponse.WeeklySessionResponse;
import com.eduhub.scheduling.api.mapper.ModuleClassResponseMapper;
import com.eduhub.scheduling.api.mapper.SemesterResponseMapper;
import com.eduhub.scheduling.application.exception.TimetableException;
import com.eduhub.scheduling.application.specification.ModuleClassSpecification;
import com.eduhub.scheduling.application.validation.SchedulingRequestValidator;
import com.eduhub.scheduling.domain.model.*;
import com.eduhub.scheduling.domain.model.ModuleClass;
import com.eduhub.scheduling.domain.model.Semester;
import com.eduhub.scheduling.domain.model.TimetableProblem.ExistingSession;
import com.eduhub.scheduling.domain.policy.TimetablePolicy;
import com.eduhub.scheduling.domain.repository.*;
import com.eduhub.scheduling.domain.repository.ModuleClassRepository;
import com.eduhub.scheduling.domain.repository.SemesterRepository;
import com.eduhub.shared.common.FieldErrorDetail;
import com.eduhub.shared.exception.ErrorCode;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class PersonalTimetableQueryService {
    private final IdentityFacade identityFacade;
    private final PeopleFacade.Enrollment studentFacade;
    private final PeopleFacade.Scheduling lecturerFacade;
    private final EnrollmentFacade.StudentRecords studentRecords;
    private final CurriculumFacade.ClassOpening curriculumFacade;
    private final SemesterRepository semesterRepository;
    private final ModuleClassRepository moduleClassRepository;
    private final ClassScheduleQueryService classScheduleQueryService;
    private final Clock clock;
    private final SchedulingRequestValidator requestValidator;

    public WeeklyTimetableResponse findPersonalTimetableForStudent(
            Jwt principal, Long semesterId, WeeklyTimetableRequest request) {
        Long userId = requireCurrentUser(principal);
        var semester = requireSemesterAndWeek(semesterId, request);
        var student = studentFacade.findStudentByUserId(userId);
        var enrolledClassIds = studentRecords.findLearningHistory(student.studentId()).enrollments().stream()
                .filter(enrollment -> enrollment.semesterId().equals(semesterId))
                .map(StudentLearningHistoryResponse.LearningRecordResponse::moduleClassId)
                .collect(Collectors.toSet());
        return loadTimetable(
                semester,
                request.getWeekStartDate(),
                ModuleClassSpecification.matchesStudentTimetable(semesterId, enrolledClassIds));
    }

    public WeeklyTimetableResponse findPersonalTimetableForLecturer(
            Jwt principal, Long semesterId, WeeklyTimetableRequest request) {
        Long userId = requireCurrentUser(principal);
        var semester = requireSemesterAndWeek(semesterId, request);
        Long lecturerId = lecturerFacade
                .findLecturerIdByUserId(userId)
                .orElseThrow(() -> new TimetableException(ErrorCode.LECTURER_NOT_FOUND));
        return loadTimetable(
                semester,
                request.getWeekStartDate(),
                ModuleClassSpecification.matchesRosterCriteria(semesterId, lecturerId, null, Set.of()));
    }

    public WeeklyTimetableResponse findModuleClassTimetable(
            Jwt principal, Long semesterId, ModuleClassWeeklyTimetableRequest request) {
        requireCurrentUser(principal);
        var semester = requireSemesterAndWeek(semesterId, request);
        if (!requestValidator.isValidField(request, "moduleClassCode"))
            throw new TimetableException(
                    ErrorCode.VALIDATION_ERROR,
                    List.of(new FieldErrorDetail("moduleClassCode", "Cần nhập mã lớp học phần")));

        // Lọc kỳ và mã ngay tại truy vấn; chỉ xét tuần trống sau khi đã tìm thấy đúng lớp.
        var matchingClasses = moduleClassRepository.findAll(
                ModuleClassSpecification.matchesModuleClassTimetable(semesterId, request.getModuleClassCode()),
                Sort.by("id"));
        if (matchingClasses.isEmpty())
            throw new TimetableException(
                    ErrorCode.MODULE_CLASS_NOT_FOUND,
                    List.of(new FieldErrorDetail("moduleClassCode", "Không tìm thấy lớp học phần trong kỳ đã chọn")));
        return buildWeeklyTimetable(semester, request.getWeekStartDate(), matchingClasses);
    }

    private WeeklyTimetableResponse loadTimetable(
            Semester semester, LocalDate weekStartDate, Specification<ModuleClass> scope) {
        // Phạm vi được áp dụng ngay tại query; tập đăng ký rỗng không được biến thành toàn kỳ.
        var classes = moduleClassRepository.findAll(scope, Sort.by("id"));
        return buildWeeklyTimetable(semester, weekStartDate, classes);
    }

    private WeeklyTimetableResponse buildWeeklyTimetable(
            Semester semester, LocalDate weekStartDate, List<ModuleClass> classes) {
        var subjectsById = loadSubjectsById(classes);
        var lecturerNamesById = loadLecturerNamesById(classes);
        var schedulesByClassId = classScheduleQueryService.findSchedulesByClassIds(
                classes.stream().map(ModuleClass::getId).toList());
        var sessions = new ArrayList<WeeklySessionResponse>();
        var unscheduledClasses = new ArrayList<ModuleClassSimpleResponse>();
        LocalDate weekEndDate = weekStartDate.plusDays(6);
        LocalDate fromDate = weekStartDate.isBefore(semester.getStartDate()) ? semester.getStartDate() : weekStartDate;
        LocalDate toDate = weekEndDate.isAfter(semester.getEndDate()) ? semester.getEndDate() : weekEndDate;
        for (var moduleClass : classes) {
            var schedules = schedulesByClassId.getOrDefault(moduleClass.getId(), List.of());
            // Xét lịch toàn kỳ trước khi lọc tuần: tuần nghỉ không làm lớp trở thành chưa xếp lịch.
            if (schedules.isEmpty())
                unscheduledClasses.add(
                        ModuleClassResponseMapper.toSimpleResponse(moduleClass, subjectsById, lecturerNamesById));
            addClassSessions(
                    moduleClass,
                    schedules,
                    subjectsById.get(moduleClass.getSubjectId()),
                    lecturerNamesById,
                    fromDate,
                    toDate,
                    sessions);
        }
        sessions.sort(Comparator.comparing(WeeklySessionResponse::date)
                .thenComparingInt(WeeklySessionResponse::lessonOrderStart)
                .thenComparing(WeeklySessionResponse::moduleClassId)
                .thenComparing(WeeklySessionResponse::scheduleId));
        return new WeeklyTimetableResponse(
                SemesterResponseMapper.toResponse(semester, LocalDate.now(clock)),
                weekStartDate,
                weekEndDate,
                List.copyOf(sessions),
                List.copyOf(unscheduledClasses));
    }

    private Long requireCurrentUser(Jwt principal) {
        if (principal == null) throw new TimetableException(ErrorCode.UNAUTHENTICATED);
        if (!AccessTokenPurpose.ACCESS.name().equals(principal.getClaim(AccessTokenPurpose.CLAIM_NAME)))
            throw new TimetableException(ErrorCode.FIRST_LOGIN_REQUIRED);
        return identityFacade.requireCurrentUser(principal).getId();
    }

    private Semester requireSemesterAndWeek(Long semesterId, WeeklyTimetableRequest request) {
        if (semesterId == null || semesterId <= 0 || request == null || !request.hasSupportedWeekStartDate())
            throw new TimetableException(ErrorCode.VALIDATION_ERROR);
        var semester = semesterRepository
                .findByIdAndDeletedFalse(semesterId)
                .orElseThrow(() -> new TimetableException(ErrorCode.SEMESTER_NOT_FOUND));
        if (request.getWeekStartDate().isAfter(semester.getEndDate())
                || request.getWeekStartDate().plusDays(6).isBefore(semester.getStartDate()))
            throw new TimetableException(ErrorCode.VALIDATION_ERROR);
        return semester;
    }

    private Map<Long, SubjectSimpleResponse> loadSubjectsById(List<ModuleClass> classes) {
        var subjectsById = classes.isEmpty()
                ? Map.<Long, SubjectSimpleResponse>of()
                : curriculumFacade
                        .findSubjectsByIds(classes.stream()
                                .map(moduleClass -> moduleClass.getSubjectId())
                                .collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(SubjectSimpleResponse::getId, subject -> subject));
        return subjectsById;
    }

    private Map<Long, String> loadLecturerNamesById(List<ModuleClass> classes) {
        var lecturerIds = classes.stream()
                .filter(moduleClass -> moduleClass.getLecturerId() != null)
                .map(moduleClass -> moduleClass.getLecturerId())
                .collect(Collectors.toSet());
        var lecturerNamesById = lecturerIds.isEmpty()
                ? Map.<Long, String>of()
                : lecturerFacade.findLecturersByIds(lecturerIds).stream()
                        .collect(Collectors.toMap(LecturerDetailResponse::getId, LecturerDetailResponse::getFullName));
        return lecturerNamesById;
    }

    private void addClassSessions(
            ModuleClass moduleClass,
            List<ClassScheduleResponse> schedules,
            SubjectSimpleResponse subject,
            Map<Long, String> lecturerNamesById,
            LocalDate fromDate,
            LocalDate toDate,
            List<WeeklySessionResponse> sessions) {
        Long lecturerId = moduleClass.getLecturerId();
        for (var schedule : schedules) {
            var recurringSession = new ExistingSession(
                    schedule.getId(),
                    moduleClass.getId(),
                    lecturerId,
                    schedule.getRoomId(),
                    schedule.getDayOfWeek(),
                    schedule.getLessonOrderStart(),
                    schedule.getLessonOrderEnd(),
                    schedule.getStartDate(),
                    schedule.getEndDate());
            for (var date : TimetablePolicy.occurrenceDatesBetween(recurringSession, fromDate, toDate)) {
                sessions.add(toWeeklySession(moduleClass, subject, lecturerId, lecturerNamesById, schedule, date));
            }
        }
    }

    private WeeklySessionResponse toWeeklySession(
            ModuleClass moduleClass,
            SubjectSimpleResponse subject,
            Long lecturerId,
            Map<Long, String> lecturerNamesById,
            ClassScheduleResponse schedule,
            LocalDate date) {
        return new WeeklySessionResponse(
                schedule.getId(),
                moduleClass.getId(),
                moduleClass.getModuleClassCode(),
                moduleClass.getSubjectId(),
                subject == null ? null : subject.getSubjectCode(),
                subject == null ? null : subject.getSubjectName(),
                lecturerId,
                lecturerId == null ? null : lecturerNamesById.get(lecturerId),
                date,
                schedule.getDayOfWeek(),
                schedule.getLessonOrderStart(),
                schedule.getLessonOrderEnd(),
                schedule.getShift(),
                schedule.getStartTime(),
                schedule.getEndTime(),
                schedule.getRoomId(),
                schedule.getRoomCode(),
                schedule.getBuildingCode(),
                schedule.getRoomNumber());
    }
}
