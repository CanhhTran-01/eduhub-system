package com.eduhub.enrollment.application.service;

import static com.eduhub.shared.systemconfig.domain.enums.SystemConfigKey.*;

import com.eduhub.curriculum.api.dto.response.*;
import com.eduhub.curriculum.api.dto.response.CurriculumSubjectResponse;
import com.eduhub.curriculum.api.dto.response.SubjectResponse;
import com.eduhub.curriculum.api.dto.response.SubjectSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.curriculum.domain.enums.SubjectType;
import com.eduhub.enrollment.api.dto.request.RegisterModuleClassRequest;
import com.eduhub.enrollment.api.dto.response.*;
import com.eduhub.enrollment.api.dto.response.EnrollmentRegistrationOptionsResponse;
import com.eduhub.enrollment.api.dto.response.EnrollmentRegistrationResponse;
import com.eduhub.enrollment.api.dto.response.EnrollmentResponse;
import com.eduhub.enrollment.api.dto.response.EnrollmentScopeResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationPageResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationPageResponse.RegisteredClassResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationPageResponse.RegistrationClassResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationPageResponse.RegistrationSemesterResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationPageResponse.RegistrationSubjectResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationScheduleOptionsResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationScheduleOptionsResponse.ScheduleOptionClassResponse;
import com.eduhub.enrollment.api.dto.response.StudentRegistrationScheduleOptionsResponse.ScheduleOptionSubjectResponse;
import com.eduhub.enrollment.application.exception.EnrollmentException;
import com.eduhub.enrollment.domain.enums.EnrollmentStatus;
import com.eduhub.enrollment.domain.enums.RegistrationPeriodStatus;
import com.eduhub.enrollment.domain.model.Enrollment;
import com.eduhub.enrollment.domain.policy.EnrollmentRegistrationPolicy;
import com.eduhub.enrollment.domain.repository.EnrollmentRepository;
import com.eduhub.enrollment.infrastructure.config.EnrollmentRegistrationSettings;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.api.dto.response.EnrollmentStudentResponse;
import com.eduhub.people.application.facade.PeopleFacade;
import com.eduhub.people.domain.enums.StudentActivityStatus;
import com.eduhub.scheduling.api.dto.response.*;
import com.eduhub.scheduling.api.dto.response.ModuleClassResponse;
import com.eduhub.scheduling.api.dto.response.SemesterResponse;
import com.eduhub.scheduling.application.facade.SchedulingFacade;
import com.eduhub.scheduling.domain.enums.ModuleClassStatus;
import com.eduhub.shared.common.FieldErrorDetail;
import com.eduhub.shared.exception.ErrorCode;
import com.eduhub.shared.systemconfig.api.dto.response.SystemConfigSnapshotResponse;
import com.eduhub.shared.systemconfig.application.service.SystemConfigService;
import jakarta.validation.Validator;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Slf4j
public class EnrollmentApplicationService {
    private static final Pattern SEMESTER_CODE = Pattern.compile("^HK_?([1-9][0-9]*)_([0-9]{4})_([0-9]{4})$");
    private final EnrollmentRepository enrollmentRepository;
    private final IdentityFacade identityFacade;
    private final PeopleFacade.Enrollment peopleFacade;
    private final CurriculumFacade.Catalog curriculumCatalog;
    private final CurriculumFacade.Registration curriculumRegistration;
    private final SchedulingFacade.Registration schedulingFacade;
    private final EnrollmentRegistrationSettings settings;
    private final SystemConfigService systemConfigService;
    private final Clock clock;
    private final Validator requestValidator;

    @Transactional
    public StudentRegistrationPageResponse findRegistrationPage(Jwt principal) {
        var student = requireRegistrationStudent(principal);
        var today = today();
        var latestSemester = schedulingFacade.findLatestSemesterForRegistrationPage(today);
        if (latestSemester.isEmpty())
            return new StudentRegistrationPageResponse(
                    RegistrationPeriodStatus.NO_PERIOD,
                    null,
                    null,
                    null,
                    null,
                    List.of(),
                    scope(),
                    List.of(),
                    List.of(),
                    List.of());

        var semester = latestSemester.get();
        var status = resolveRegistrationPeriodStatus(semester, today);
        var history = enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId());
        var semesterEnrollments = history.stream()
                .filter(enrollment -> semester.getId().equals(enrollment.getSemesterId()))
                .filter(enrollment -> status == RegistrationPeriodStatus.CLOSED
                        ? EnrollmentRegistrationPolicy.isRegistrationResult(enrollment)
                        : EnrollmentRegistrationPolicy.isActiveRegistration(enrollment))
                .toList();
        var subjectOptions = status == RegistrationPeriodStatus.CLOSED
                ? new RegistrationSubjectOptions(List.of(), List.of())
                : findRegistrationSubjectOptions(student, semester, history);
        Map<Long, Long> enrollmentIdsByClassId = status == RegistrationPeriodStatus.CLOSED
                ? Map.of()
                : semesterEnrollments.stream()
                        .collect(Collectors.toMap(Enrollment::getModuleClassId, Enrollment::getId));

        List<RegisteredClassResponse> registeredClasses = loadRegisteredClassResponses(semesterEnrollments);
        var creditConfiguration = systemConfigService.getSnapshot();
        int registeredCredits =
                semesterEnrollments.stream().mapToInt(Enrollment::getCredits).sum();
        return new StudentRegistrationPageResponse(
                status,
                new RegistrationSemesterResponse(
                        semester.getId(),
                        semester.getSemesterName(),
                        semester.getRegistrationStart(),
                        semester.getRegistrationEnd()),
                registeredCredits,
                creditConfiguration.getInteger(ENROLLMENT_MINIMUM_CREDITS),
                creditConfiguration.getInteger(ENROLLMENT_MAXIMUM_CREDITS),
                warnings(registeredCredits, creditConfiguration),
                scope(),
                subjectOptions.neededSubjects().stream()
                        .map(subject -> toRegistrationSubjectResponse(subject, enrollmentIdsByClassId))
                        .toList(),
                subjectOptions.advanceSubjects().stream()
                        .map(subject -> toRegistrationSubjectResponse(subject, enrollmentIdsByClassId))
                        .toList(),
                registeredClasses);
    }

    private List<RegisteredClassResponse> loadRegisteredClassResponses(List<Enrollment> semesterEnrollments) {
        // Tra theo ID lớp đã đăng ký để lấy được giảng viên kể cả khi lớp nằm ngoài hai nhóm gợi ý.
        var lecturerNamesByClassId = schedulingFacade.findLecturerNamesByModuleClassIds(
                semesterEnrollments.stream().map(Enrollment::getModuleClassId).collect(Collectors.toSet()));
        return semesterEnrollments.stream()
                .map(enrollment -> new RegisteredClassResponse(
                        enrollment.getId(),
                        enrollment.getSubjectId(),
                        enrollment.getSubjectCode(),
                        enrollment.getSubjectName(),
                        enrollment.getModuleClassId(),
                        enrollment.getModuleClassCode(),
                        enrollment.getCredits(),
                        lecturerNamesByClassId.get(enrollment.getModuleClassId())))
                .toList();
    }

    @Transactional
    public StudentRegistrationScheduleOptionsResponse findRegistrationScheduleOptions(Jwt principal) {
        var student = requireRegistrationStudent(principal);
        var today = today();
        var latestSemester = schedulingFacade.findLatestSemesterForRegistrationPage(today);
        if (latestSemester.isEmpty())
            return new StudentRegistrationScheduleOptionsResponse(null, null, null, List.of(), List.of());

        var semester = latestSemester.get();
        var status = resolveRegistrationPeriodStatus(semester, today);
        var subjectOptions = status == RegistrationPeriodStatus.CLOSED
                ? new RegistrationSubjectOptions(List.of(), List.of())
                : findRegistrationSubjectOptions(
                        student,
                        semester,
                        enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId()));
        var creditConfiguration = systemConfigService.getSnapshot();
        return new StudentRegistrationScheduleOptionsResponse(
                semester.getId(),
                creditConfiguration.getInteger(ENROLLMENT_MINIMUM_CREDITS),
                creditConfiguration.getInteger(ENROLLMENT_MAXIMUM_CREDITS),
                subjectOptions.neededSubjects().stream()
                        .map(this::toScheduleOptionSubjectResponse)
                        .toList(),
                subjectOptions.advanceSubjects().stream()
                        .map(this::toScheduleOptionSubjectResponse)
                        .toList());
    }

    private RegistrationSubjectOptions findRegistrationSubjectOptions(
            EnrollmentStudentResponse student, SemesterResponse semester, List<Enrollment> history) {
        var curriculum = requireCurriculum(student);
        var passedSubjectIds = EnrollmentRegistrationPolicy.passedSubjectIds(history);
        var failedSubjectIds = EnrollmentRegistrationPolicy.failedSubjectIds(history);
        var otherSemesterSubjectIds = history.stream()
                .filter(EnrollmentRegistrationPolicy::isActiveRegistration)
                .filter(enrollment -> !semester.getId().equals(enrollment.getSemesterId()))
                .map(Enrollment::getSubjectId)
                .collect(Collectors.toSet());
        // Dùng kỳ của đợt đăng ký để tính lộ trình, kể cả khi sinh viên đang học một kỳ khác.
        var semesterKey = parseSemesterCode(semester.getSemesterCode());
        long programSemester = EnrollmentRegistrationPolicy.programSemester(
                semesterKey.academicYear(), semesterKey.semesterNumber(), student.admissionYear());
        var candidateSubjects = curriculum.getSubjects().stream()
                .filter(subject -> !passedSubjectIds.contains(subject.getSubjectId())
                        && !otherSemesterSubjectIds.contains(subject.getSubjectId()))
                .filter(subject ->
                        isNeededSubject(subject, programSemester, failedSubjectIds.contains(subject.getSubjectId()))
                                || EnrollmentRegistrationPolicy.isAdvanceSubject(
                                        subject.getRecommendSemester(), programSemester))
                .toList();
        var classesBySubjectId = schedulingFacade
                .findOpenClasses(
                        semester.getId(),
                        candidateSubjects.stream()
                                .map(CurriculumSubjectResponse::getSubjectId)
                                .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.groupingBy(ModuleClassResponse::getSubjectId));
        var subjectsById = findRegistrationSubjectsById(classesBySubjectId.keySet());
        List<RegistrationSubjectOption> neededSubjects = new ArrayList<>();
        List<RegistrationSubjectOption> advanceSubjects = new ArrayList<>();
        for (var candidate : candidateSubjects) {
            Long subjectId = candidate.getSubjectId();
            var openClasses = classesBySubjectId.get(subjectId);
            if (openClasses == null) continue;
            var subject = subjectsById.get(subjectId);
            var missing = missingPrerequisites(subject, passedSubjectIds);
            boolean needed = isNeededSubject(candidate, programSemester, failedSubjectIds.contains(subjectId));
            if (!needed && !missing.isEmpty()) continue;
            var suggestedSubject =
                    new RegistrationSubjectOption(subject, candidate.getSubjectType(), missing, openClasses);
            (needed ? neededSubjects : advanceSubjects).add(suggestedSubject);
        }

        return new RegistrationSubjectOptions(neededSubjects, advanceSubjects);
    }

    private record RegistrationSubjectOptions(
            List<RegistrationSubjectOption> neededSubjects, List<RegistrationSubjectOption> advanceSubjects) {}

    private record RegistrationSubjectOption(
            SubjectResponse subject,
            SubjectType subjectType,
            List<SubjectSimpleResponse> missingPrerequisites,
            List<ModuleClassResponse> classes) {}

    private RegistrationSubjectResponse toRegistrationSubjectResponse(
            RegistrationSubjectOption subjectOption, Map<Long, Long> enrollmentIdsByClassId) {
        var subject = subjectOption.subject();
        var classes = subjectOption.classes().stream()
                .map(moduleClass -> toRegistrationClass(moduleClass, enrollmentIdsByClassId.get(moduleClass.getId())))
                .toList();
        return new RegistrationSubjectResponse(
                subject.getId(),
                subject.getSubjectCode(),
                subject.getSubjectName(),
                subject.getCredits(),
                subjectOption.subjectType(),
                subjectOption.missingPrerequisites().isEmpty(),
                subjectOption.missingPrerequisites(),
                classes);
    }

    private ScheduleOptionSubjectResponse toScheduleOptionSubjectResponse(RegistrationSubjectOption subjectOption) {
        var subject = subjectOption.subject();
        var classes = subjectOption.classes().stream()
                .map(moduleClass -> new ScheduleOptionClassResponse(
                        moduleClass.getId(),
                        moduleClass.getModuleClassCode(),
                        calculateRemainingSeats(moduleClass),
                        moduleClass.getSchedules()))
                .toList();
        return new ScheduleOptionSubjectResponse(
                subject.getId(), subject.getSubjectCode(), subject.getSubjectName(), subject.getCredits(), classes);
    }

    private RegistrationClassResponse toRegistrationClass(ModuleClassResponse moduleClass, Long enrollmentId) {
        return new RegistrationClassResponse(
                moduleClass.getId(),
                moduleClass.getModuleClassCode(),
                moduleClass.getLecturerName(),
                calculateRemainingSeats(moduleClass),
                enrollmentId);
    }

    private int calculateRemainingSeats(ModuleClassResponse moduleClass) {
        return Math.max(0, moduleClass.getMaxCapacity() - moduleClass.getCurrentSize());
    }

    private RegistrationPeriodStatus resolveRegistrationPeriodStatus(SemesterResponse semester, LocalDate today) {
        return EnrollmentRegistrationPolicy.resolveRegistrationPeriodStatus(
                semester.getRegistrationStart(),
                semester.getRegistrationEnd(),
                Boolean.TRUE.equals(semester.getIsLocked()),
                today);
    }

    private EnrollmentStudentResponse requireRegistrationStudent(Jwt principal) {
        var student = peopleFacade.findStudentByUserId(requireCurrentUser(principal));
        requireEligibleStudent(student);
        return student;
    }

    @Transactional
    public EnrollmentRegistrationOptionsResponse findSemesterRegistrationOptions(Jwt principal, Long semesterId) {

        // TODO: giai đoạn này chỉ là đăng ký môn lần đầu. Học lại và học cải thiện là nghiệp vụ riêng, làm sau.

        Long userId = requireCurrentUser(principal);
        var creditConfiguration = systemConfigService.getSnapshot();

        var student = peopleFacade.findStudentByUserId(userId);
        requireEligibleStudent(student);

        var semester = schedulingFacade.findSemester(semesterId);
        boolean allowed = !Boolean.TRUE.equals(semester.getIsLocked())
                && !today().isBefore(semester.getRegistrationStart())
                && !today().isAfter(semester.getRegistrationEnd());

        var curriculumSubjectIds = requireCurriculum(student).getSubjects().stream()
                .map(CurriculumSubjectResponse::getSubjectId)
                .collect(Collectors.toSet());
        var classes = schedulingFacade.findOpenClasses(semesterId, curriculumSubjectIds);

        var history = enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId());
        var passedSubjectIds = EnrollmentRegistrationPolicy.passedSubjectIds(history);
        int registeredCredits = EnrollmentRegistrationPolicy.registeredCredits(history, semesterId);

        var subjectsById = findRegistrationSubjectsById(
                classes.stream().map(ModuleClassResponse::getSubjectId).collect(Collectors.toSet()));

        return new EnrollmentRegistrationOptionsResponse(
                semesterId,
                allowed,
                registeredCredits,
                creditConfiguration.getInteger(ENROLLMENT_MINIMUM_CREDITS),
                creditConfiguration.getInteger(ENROLLMENT_MAXIMUM_CREDITS),
                warnings(registeredCredits, creditConfiguration),
                scope(),
                classes.stream()
                        .map(moduleClass -> {
                            var missing = missingPrerequisites(
                                    subjectsById.get(moduleClass.getSubjectId()), passedSubjectIds);
                            return new EnrollmentRegistrationOptionsResponse.RegistrationClassResponse(
                                    moduleClass, missing.isEmpty(), missing);
                        })
                        .toList(),
                history.stream()
                        .filter(enrollment -> enrollment.getSemesterId().equals(semesterId))
                        .map(enrollment -> toResponse(enrollment, student))
                        .toList());
    }

    @Transactional
    public EnrollmentRegistrationResponse registerModuleClass(Jwt principal, RegisterModuleClassRequest request) {
        Long userId = requireCurrentUser(principal);
        var creditConfiguration = systemConfigService.getSnapshot();
        Long moduleClassId = requireRequestedModuleClassId(request);
        Long semesterId = schedulingFacade.findSemesterIdByModuleClassId(moduleClassId);

        // Không tải Student/ModuleClass trước khi chờ khóa: kỳ (đọc) → sinh viên → lớp → môn.
        var semester = schedulingFacade.lockSemester(semesterId);
        requireRegistrationWindow(semester);
        var student = peopleFacade.lockStudentByUserId(userId);
        requireEligibleStudent(student);
        var moduleClass = schedulingFacade.lockModuleClass(moduleClassId);
        requireOpenClass(moduleClass, semesterId);

        var history = enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId());
        var existingRegistration = history.stream()
                .filter(EnrollmentRegistrationPolicy::isActiveRegistration)
                .filter(enrollment -> enrollment.getModuleClassId().equals(moduleClass.getId()))
                .findFirst();
        if (existingRegistration.isPresent()) {
            return registrationResponse(existingRegistration.get(), student, history, creditConfiguration);
        }
        var semesterKey = parseSemesterCode(semester.getSemesterCode());
        var subject = requireAvailableSubject(student, moduleClass, semesterKey, history);
        requireConflictFreeSchedule(moduleClass, history);

        requireCreditsAndAvailableSeat(moduleClass, subject, history, creditConfiguration);

        // Chờ khóa lớp hoặc môn có thể qua ngày đóng đăng ký.
        requireRegistrationWindow(semester);
        var enrollment = createEnrollment(student, moduleClass, semesterKey, semesterId, subject);

        // Hai thao tác tham gia cùng transaction; lỗi unique/commit hoàn tác cả lượt đăng ký lẫn chỗ đã giữ.
        schedulingFacade.reserveSeat(moduleClass.getId());
        enrollmentRepository.saveAndFlush(enrollment);

        var updatedHistory = new ArrayList<>(history);
        updatedHistory.add(enrollment);

        // TODO(AUDIT_LOG): Ghi actor, lượt học và thay đổi sĩ số sau commit khi có hạ tầng audit.
        log.info(
                "Đăng ký học phần: actorId={}, studentId={}, moduleClassId={}, enrollmentId={}",
                userId,
                student.studentId(),
                moduleClass.getId(),
                enrollment.getId());
        return registrationResponse(enrollment, student, updatedHistory, creditConfiguration);
    }

    private Long requireRequestedModuleClassId(RegisterModuleClassRequest request) {
        if (request == null || !requestValidator.validate(request).isEmpty()) {
            throw new EnrollmentException(ErrorCode.VALIDATION_ERROR);
        }
        return request.getModuleClassId();
    }

    private void requireCreditsAndAvailableSeat(
            ModuleClassResponse moduleClass,
            SubjectResponse subject,
            List<Enrollment> history,
            SystemConfigSnapshotResponse creditConfiguration) {
        int registeredCredits = EnrollmentRegistrationPolicy.registeredCredits(history, moduleClass.getSemesterId());
        EnrollmentRegistrationPolicy.requireWithinCreditLimit(
                registeredCredits, subject.getCredits(), creditConfiguration.getInteger(ENROLLMENT_MAXIMUM_CREDITS));
        if (moduleClass.getCurrentSize() >= moduleClass.getMaxCapacity()) {
            throw new EnrollmentException(ErrorCode.CAPACITY_FULL);
        }
    }

    @Transactional
    public EnrollmentRegistrationResponse dropEnrollment(Jwt principal, Long enrollmentId) {
        Long userId = requireCurrentUser(principal);
        var creditConfiguration = systemConfigService.getSnapshot();

        // Chỉ đọc danh tính để xác định chủ sở hữu; không tải Enrollment trước khi khóa sinh viên.
        var studentIdentity = peopleFacade.findStudentByUserId(userId);

        Long semesterId = enrollmentRepository
                .findSemesterIdByIdAndStudentId(enrollmentId, studentIdentity.studentId())
                .orElseThrow(() -> new EnrollmentException(ErrorCode.ENROLLMENT_NOT_FOUND));
        var semester = schedulingFacade.lockSemester(semesterId);
        requireRegistrationWindow(semester);

        var student = peopleFacade.lockStudentByUserId(userId);
        requireEligibleStudent(student);

        // Sau khóa mới nạp Enrollment và kiểm tra lại chủ sở hữu
        var enrollment = enrollmentRepository
                .findByIdAndStudentIdAndDeletedFalse(enrollmentId, student.studentId())
                .orElseThrow(() -> new EnrollmentException(ErrorCode.ENROLLMENT_NOT_FOUND));
        if (enrollment.getStatus() == EnrollmentStatus.DROPPED)
            return registrationResponse(
                    enrollment,
                    student,
                    enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId()),
                    creditConfiguration);

        if (enrollment.getStatus() != EnrollmentStatus.REGISTERED)
            throw new EnrollmentException(ErrorCode.ENROLLMENT_CLASS_NOT_OPEN);

        var moduleClass = schedulingFacade.lockModuleClass(enrollment.getModuleClassId());
        requireOpenClass(moduleClass, semesterId);
        requireRegistrationWindow(semester);

        enrollment.drop(LocalDateTime.now(clock), currentAuditTimestamp());
        schedulingFacade.releaseSeat(moduleClass.getId());

        enrollmentRepository.flush();

        // TODO(AUDIT_LOG): Ghi hủy đăng ký sau commit; lượt DROPPED vẫn được giữ cho nguồn lịch sử.
        log.info(
                "Hủy đăng ký: actorId={}, studentId={}, moduleClassId={}, enrollmentId={}",
                userId,
                student.studentId(),
                moduleClass.getId(),
                enrollmentId);

        return registrationResponse(
                enrollment,
                student,
                enrollmentRepository.findAllByStudentIdOrderByRegisteredAtAscIdAsc(student.studentId()),
                creditConfiguration);
    }

    private CurriculumResponse requireCurriculum(EnrollmentStudentResponse student) {
        if (student.majorId() == null || student.cohortId() == null || student.trainingType() == null)
            throw new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);

        return curriculumCatalog
                .findCurriculum(student.majorId(), student.cohortId(), student.trainingType())
                .orElseThrow(() -> new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE));
    }

    private Map<Long, SubjectResponse> findRegistrationSubjectsById(Set<Long> subjectIds) {
        if (subjectIds.isEmpty()) return Map.of();
        return curriculumRegistration.requireRegistrationSubjects(subjectIds).stream()
                .collect(Collectors.toMap(SubjectResponse::getId, subject -> subject));
    }

    private boolean isNeededSubject(CurriculumSubjectResponse subject, long programSemester, boolean hasFailedAttempt) {
        return EnrollmentRegistrationPolicy.isNeededSubject(
                subject.getRecommendSemester(),
                programSemester,
                subject.getSubjectType() == SubjectType.REQUIRED,
                hasFailedAttempt);
    }

    private List<SubjectSimpleResponse> missingPrerequisites(SubjectResponse subject, Set<Long> passedSubjectIds) {
        return subject.getPrerequisites().stream()
                .filter(prerequisite -> !passedSubjectIds.contains(prerequisite.getId()))
                .toList();
    }

    private void requireEligibleStudent(EnrollmentStudentResponse student) {
        if (student.activityStatus() != StudentActivityStatus.STUDYING)
            throw new EnrollmentException(ErrorCode.ENROLLMENT_STUDENT_INELIGIBLE);
        if (student.admissionYear() == null) throw new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);
        if (student.admissionYear() < settings.getFirstSupportedAdmissionYear())
            throw new EnrollmentException(
                    ErrorCode.ENROLLMENT_SCOPE_UNSUPPORTED,
                    List.of(new FieldErrorDetail("cohortId", settings.getScopeNotice())));
        // TODO(ENROLLMENT_LEGACY_HISTORY): sau khi chuyển dữ liệu từ hệ thống cũ; không suy lịch sử rỗng là chưa học.
        // TODO(ACADEMIC_WARNING_EVALUATION): hiện chỉ hồ sơ STUDYING được thao tác.
    }

    private void requireRegistrationWindow(SemesterResponse semester) {
        EnrollmentRegistrationPolicy.requireRegistrationWindow(
                semester.getRegistrationStart(),
                semester.getRegistrationEnd(),
                Boolean.TRUE.equals(semester.getIsLocked()),
                today());
    }

    private void requireOpenClass(ModuleClassResponse moduleClass, Long semesterId) {
        if (!semesterId.equals(moduleClass.getSemesterId()) || moduleClass.getStatus() != ModuleClassStatus.OPEN)
            throw new EnrollmentException(ErrorCode.ENROLLMENT_CLASS_NOT_OPEN);
        if (moduleClass.getLecturerId() == null || moduleClass.getSchedules().isEmpty())
            throw new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);
    }

    private Long requireCurrentUser(Jwt principal) {
        if (principal == null) throw new EnrollmentException(ErrorCode.UNAUTHENTICATED);
        return identityFacade.requireCurrentUser(principal).getId();
    }

    private EnrollmentRegistrationResponse registrationResponse(
            Enrollment enrollment,
            EnrollmentStudentResponse student,
            List<Enrollment> history,
            SystemConfigSnapshotResponse creditConfiguration) {
        int credits = EnrollmentRegistrationPolicy.registeredCredits(history, enrollment.getSemesterId());
        return new EnrollmentRegistrationResponse(
                toResponse(enrollment, student),
                credits,
                creditConfiguration.getInteger(ENROLLMENT_MINIMUM_CREDITS),
                creditConfiguration.getInteger(ENROLLMENT_MAXIMUM_CREDITS),
                warnings(credits, creditConfiguration),
                scope());
    }

    private EnrollmentResponse toResponse(Enrollment enrollment, EnrollmentStudentResponse student) {
        return EnrollmentResponse.builder()
                .id(enrollment.getId())
                .studentId(student.studentId())
                .studentCode(student.studentCode())
                .studentName(student.fullName())
                .moduleClassId(enrollment.getModuleClassId())
                .moduleClassCode(enrollment.getModuleClassCode())
                .semesterId(enrollment.getSemesterId())
                .subjectId(enrollment.getSubjectId())
                .subjectCode(enrollment.getSubjectCode())
                .subjectName(enrollment.getSubjectName())
                .credits(enrollment.getCredits())
                .registeredAt(enrollment.getRegisteredAt())
                .droppedAt(enrollment.getDroppedAt())
                .status(enrollment.getStatus().name())
                .componentScore1(enrollment.getComponentScore1())
                .componentScore2(enrollment.getComponentScore2())
                .processScore(enrollment.getProcessScore())
                .finalExamScore(enrollment.getFinalExamScore())
                .courseScore10(enrollment.getCourseScore10())
                .courseScoreLetter(enrollment.getCourseScoreLetter())
                .courseScore4(enrollment.getCourseScore4())
                .gradePublishedAt(enrollment.getGradePublishedAt())
                .gradeLockAt(enrollment.getGradeLockAt())
                .gradeLocked(enrollment.isGradeLocked(LocalDateTime.now(clock)))
                .build();
    }

    private List<String> warnings(int credits, SystemConfigSnapshotResponse creditConfiguration) {
        return EnrollmentRegistrationPolicy.minimumCreditWarnings(
                credits, creditConfiguration.getInteger(ENROLLMENT_MINIMUM_CREDITS));
    }

    private EnrollmentScopeResponse scope() {
        return new EnrollmentScopeResponse(settings.getFirstSupportedAdmissionYear(), settings.getScopeNotice());
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }

    private LocalDateTime currentAuditTimestamp() {
        return LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private SubjectResponse requireAvailableSubject(
            EnrollmentStudentResponse student,
            ModuleClassResponse moduleClass,
            EnrollmentSemester semesterKey,
            List<Enrollment> history) {
        var curriculumSubject = requireCurriculum(student).getSubjects().stream()
                .filter(subject -> subject.getSubjectId().equals(moduleClass.getSubjectId()))
                .findFirst()
                .orElseThrow(() -> new EnrollmentException(ErrorCode.ENROLLMENT_SUBJECT_NOT_IN_CURRICULUM));

        EnrollmentRegistrationPolicy.requireSubjectAvailable(moduleClass.getSubjectId(), history);
        long programSemester = EnrollmentRegistrationPolicy.programSemester(
                semesterKey.academicYear(), semesterKey.semesterNumber(), student.admissionYear());
        boolean hasFailedAttempt =
                EnrollmentRegistrationPolicy.failedSubjectIds(history).contains(moduleClass.getSubjectId());
        if (!isNeededSubject(curriculumSubject, programSemester, hasFailedAttempt)
                && !EnrollmentRegistrationPolicy.isAdvanceSubject(
                        curriculumSubject.getRecommendSemester(), programSemester))
            throw new EnrollmentException(ErrorCode.ENROLLMENT_SUBJECT_OUTSIDE_REGISTRATION_PLAN);

        var subject = curriculumRegistration
                .requireRegistrationSubjects(Set.of(moduleClass.getSubjectId()))
                .getFirst();
        requirePrerequisites(subject, history);
        return subject;
    }

    private void requirePrerequisites(SubjectResponse subject, List<Enrollment> history) {
        // Chỉ kết quả đã đạt mới thỏa tiên quyết; lượt đang học không được dùng thay kết quả.
        var missing = missingPrerequisites(subject, EnrollmentRegistrationPolicy.passedSubjectIds(history));
        if (!missing.isEmpty()) {
            throw new EnrollmentException(
                    ErrorCode.PREREQUISITE_NOT_MET,
                    missing.stream()
                            .map(prerequisite -> new FieldErrorDetail(
                                    "prerequisites[" + prerequisite.getId() + "]",
                                    "Chưa đạt " + prerequisite.getSubjectCode() + " - "
                                            + prerequisite.getSubjectName()))
                            .toList());
        }
    }

    private void requireConflictFreeSchedule(ModuleClassResponse moduleClass, List<Enrollment> history) {
        var registeredClassIds = history.stream()
                .filter(EnrollmentRegistrationPolicy::isActiveRegistration)
                .map(Enrollment::getModuleClassId)
                .collect(Collectors.toSet());
        var conflicts = schedulingFacade.findScheduleConflicts(moduleClass.getId(), registeredClassIds);
        if (!conflicts.isEmpty())
            throw new EnrollmentException(
                    ErrorCode.ENROLLMENT_SCHEDULE_CONFLICT,
                    conflicts.stream()
                            .map(conflict -> new FieldErrorDetail(
                                    "moduleClassId",
                                    "Trùng lớp "
                                            + conflict.moduleClassCode() + " ngày " + conflict.date() + ", tiết "
                                            + conflict.lessonOrderStart() + "–" + conflict.lessonOrderEnd()))
                            .toList());
    }

    private Enrollment createEnrollment(
            EnrollmentStudentResponse student,
            ModuleClassResponse moduleClass,
            EnrollmentSemester semesterKey,
            Long semesterId,
            SubjectResponse subject) {
        var registeredAt = LocalDateTime.now(clock);
        var enrollment = Enrollment.builder()
                .studentId(student.studentId())
                .moduleClassId(moduleClass.getId())
                .subjectId(subject.getId())
                .semesterId(semesterId)
                .subjectCode(subject.getSubjectCode())
                .subjectName(subject.getSubjectName())
                .moduleClassCode(moduleClass.getModuleClassCode())
                .academicYearStart(semesterKey.academicYear())
                .semesterNumber(semesterKey.semesterNumber())
                .credits(subject.getCredits())
                .registeredAt(registeredAt)
                .status(EnrollmentStatus.REGISTERED)
                .build();
        // Mốc đăng ký là giờ Việt Nam; metadata audit được lưu độc lập theo UTC.
        enrollment.setCreatedAt(currentAuditTimestamp());
        enrollment.setUpdatedAt(enrollment.getCreatedAt());

        return enrollment;
    }

    private EnrollmentSemester parseSemesterCode(String semesterCode) {
        if (semesterCode == null) throw new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);
        var semesterMatcher = SEMESTER_CODE.matcher(semesterCode);
        if (!semesterMatcher.matches()) throw new EnrollmentException(ErrorCode.ENROLLMENT_DATA_INCOMPLETE);
        return new EnrollmentSemester(
                Integer.parseInt(semesterMatcher.group(2)), Integer.parseInt(semesterMatcher.group(1)));
    }

    private record EnrollmentSemester(int academicYear, int semesterNumber) {}
}
