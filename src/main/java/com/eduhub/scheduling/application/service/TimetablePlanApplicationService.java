package com.eduhub.scheduling.application.service;

import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.application.facade.PeopleFacade;
import com.eduhub.scheduling.api.dto.request.*;
import com.eduhub.scheduling.api.dto.request.ApplyTimetablePlanRequest;
import com.eduhub.scheduling.api.dto.request.CreateTimetablePlanRequest;
import com.eduhub.scheduling.api.dto.request.CreateTimetablePlanRequest.AdditionalSubject;
import com.eduhub.scheduling.api.dto.response.*;
import com.eduhub.scheduling.api.dto.response.TimetablePlanResponse;
import com.eduhub.scheduling.api.dto.response.TimetableResponse;
import com.eduhub.scheduling.api.mapper.TimetablePlanResponseMapper;
import com.eduhub.scheduling.application.exception.*;
import com.eduhub.scheduling.application.exception.RoomException;
import com.eduhub.scheduling.application.exception.SemesterException;
import com.eduhub.scheduling.application.exception.TimetableException;
import com.eduhub.scheduling.application.validation.SchedulingRequestValidator;
import com.eduhub.scheduling.domain.enums.*;
import com.eduhub.scheduling.domain.enums.ModuleClassStatus;
import com.eduhub.scheduling.domain.enums.RoomStatus;
import com.eduhub.scheduling.domain.enums.TimetablePlanState;
import com.eduhub.scheduling.domain.model.*;
import com.eduhub.scheduling.domain.policy.*;
import com.eduhub.scheduling.domain.policy.SemesterPolicy;
import com.eduhub.scheduling.domain.policy.TimetablePolicy;
import com.eduhub.scheduling.domain.repository.*;
import com.eduhub.scheduling.infrastructure.config.TimetablingSettings;
import com.eduhub.scheduling.infrastructure.persistence.TimetablePlanCodec;
import com.eduhub.shared.common.FieldErrorDetail;
import com.eduhub.shared.exception.ErrorCode;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class TimetablePlanApplicationService {
    private static final long WORKER_GRACE_PERIOD_SECONDS = 120;
    private final SemesterRepository semesterRepository;
    private final ModuleClassRepository moduleClassRepository;
    private final ClassScheduleRepository scheduleRepository;
    private final RoomRepository roomRepository;
    private final TimetablePlanRepository planRepository;
    private final TimetableSnapshotService snapshotService;
    private final TimetablePlanExecutionService executionService;
    private final ModuleClassApplicationService moduleClassService;
    private final PeopleFacade.Scheduling peopleFacade;
    private final CurriculumFacade.ClassOpening curriculumFacade;
    private final IdentityFacade identityFacade;
    private final TimetablePlanCodec codec;
    private final TimetablingSettings settings;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final Clock clock;
    private final SchedulingRequestValidator requestValidator;

    private LocalDateTime currentAuditTimestamp() {
        return LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    public record PlanCreated(Long planId) {}

    public record PlanStopRequested(Long planId) {}

    @Transactional
    public TimetablePlanResponse createPlan(Jwt principal, Long semesterId, CreateTimetablePlanRequest request) {

        requireCurrentUser(principal);

        var semester = lockSemester(semesterId);
        var historicalClasses = moduleClassRepository.findAllBySemester_IdOrderByIdAsc(semesterId);
        var classes = filterActiveClasses(historicalClasses);
        requireSchedulingAllowed(semester, classes);

        if (request == null) throw new TimetableException(ErrorCode.VALIDATION_ERROR);
        var requestViolations = requestValidator.findViolations(request);
        if (requestViolations.stream().anyMatch(violation -> "pinnedModuleClassIds"
                .equals(violation.getPropertyPath().iterator().next().getName())))
            throw new TimetableException(ErrorCode.VALIDATION_ERROR);

        executionService.expireInterruptedPlans();

        if (planRepository.existsByStateInAndDeletedFalse(TimetablePlanExecutionService.ACTIVE_STATES))
            throw new TimetableException(ErrorCode.TIMETABLE_SOLVER_BUSY);

        if (!requestViolations.isEmpty()) throw new TimetableException(ErrorCode.VALIDATION_ERROR);
        var draftRequest = buildDraftRequestForRun(semesterId, classes, request);
        var draftClasses = prepareDraftClasses(semester, historicalClasses, draftRequest, Set.of());
        if (draftClasses.isEmpty()
                && classes.stream().noneMatch(moduleClass -> moduleClass.getStatus() == ModuleClassStatus.UNSCHEDULED))
            throw new TimetableException(
                    ErrorCode.TIMETABLE_INVALID_INPUT,
                    List.of(new FieldErrorDetail("moduleClasses", "Kỳ không có lớp học phần mới cần xếp lịch")));
        var problem = snapshotService.loadSchedulingProblem(
                semester, Stream.concat(classes.stream(), draftClasses.stream()).toList());
        if (!problem.pinnedModuleClassIds().containsAll(request.getPinnedModuleClassIds()))
            throw new TimetableException(
                    ErrorCode.TIMETABLE_INVALID_INPUT,
                    List.of(new FieldErrorDetail(
                            "pinnedModuleClassIds", "Chỉ giữ cố định lớp có lịch chính thức trong kỳ")));
        requireSchedulingWindow(semester);
        return queuePlan(semesterId, problem);
    }

    private TimetablePlanResponse queuePlan(Long semesterId, TimetableProblem problem) {
        var plan = TimetablePlan.builder()
                .semesterId(semesterId)
                .state(TimetablePlanState.QUEUED)
                .inputFingerprint(codec.fingerprint(problem))
                .problemJson(codec.write(problem))
                .diagnosticsJson("[]")
                .expiresAt(LocalDateTime.now(clock)
                        .plusSeconds(settings.getSpentLimitSeconds() + WORKER_GRACE_PERIOD_SECONDS))
                .build();
        plan.setCreatedAt(currentAuditTimestamp());
        plan.setUpdatedAt(plan.getCreatedAt());
        planRepository.saveAndFlush(plan);
        // Tác vụ chỉ được gửi cho solver sau commit; rollback tạo phương án không được khởi chạy worker.
        eventPublisher.publishEvent(new PlanCreated(plan.getId()));
        return response(plan);
    }

    @Transactional(readOnly = true)
    public TimetablePlanResponse findPlan(Jwt principal, Long planId) {
        requireCurrentUser(principal);
        return response(requirePlan(planId));
    }

    @Transactional
    public TimetablePlanResponse stopPlan(Jwt principal, Long planId) {
        requireCurrentUser(principal);
        var plan = lockPlan(planId);
        if (plan.getState().isActive()) {
            plan.setState(TimetablePlanState.STOP_REQUESTED);
            plan.setUpdatedAt(currentAuditTimestamp());
            planRepository.flush();
            eventPublisher.publishEvent(new PlanStopRequested(planId));
        }
        return response(plan);
    }

    @Transactional
    public TimetablePlanResponse applyPlan(Jwt principal, Long planId, ApplyTimetablePlanRequest request) {
        requireCurrentUser(principal);
        // Chỉ đọc scalar trước khi chờ khóa, tránh dùng entity đã nằm trong persistence context từ trước.
        Long semesterId = planRepository
                .findSemesterIdById(planId)
                .orElseThrow(() -> new TimetableException(ErrorCode.TIMETABLE_PLAN_NOT_FOUND));
        var semester = lockSemester(semesterId);
        var plan = lockPlan(planId);
        if (plan.getState() == TimetablePlanState.APPLIED) return response(plan);
        if (!requestValidator.isValidRequest(request) || request.expectedRevision() != plan.getRevision())
            throw new TimetableException(ErrorCode.TIMETABLE_STALE_PLAN);
        if (!plan.getState().allowsApplying()
                || !Long.valueOf(0).equals(plan.getHardPenalty())
                || plan.getAllocationJson() == null) throw new TimetableException(ErrorCode.TIMETABLE_STATE_CONFLICT);
        var historicalClasses = moduleClassRepository.findAllBySemester_IdOrderByIdAsc(semesterId);
        var classes = filterActiveClasses(historicalClasses);
        requireSchedulingAllowed(semester, classes);
        for (var moduleClass : classes)
            moduleClassRepository
                    .findForUpdateByIdAndDeletedFalse(moduleClass.getId())
                    .orElseThrow();
        applyAllocationUnderLocks(semester, plan, historicalClasses, classes);
        plan.setState(TimetablePlanState.APPLIED);
        plan.setAppliedAt(LocalDateTime.now(clock));
        plan.setUpdatedAt(currentAuditTimestamp());
        planRepository.flush();
        // TODO(AUDIT_LOG): Ghi actor, phương án và thay đổi giảng viên/lịch sau commit khi có hạ tầng audit.
        return response(plan);
    }

    private void applyAllocationUnderLocks(
            Semester semester, TimetablePlan plan, List<ModuleClass> historicalClasses, List<ModuleClass> classes) {
        var allocation = codec.read(plan.getAllocationJson(), TimetableAllocation.class);
        var savedProblem = codec.read(plan.getProblemJson(), TimetableProblem.class);
        var previewedDraftRequirements = savedProblem.classes().stream()
                .filter(TimetableProblem.ClassRequirement::representsDraftClass)
                .toList();
        var subjectIds = Stream.concat(
                        classes.stream().map(ModuleClass::getSubjectId),
                        previewedDraftRequirements.stream().map(TimetableProblem.ClassRequirement::subjectId))
                .collect(Collectors.toCollection(TreeSet::new));
        var roomsById = lockAllocationResources(subjectIds, allocation);
        // Đọc lại nguồn lịch sau khi đã giữ khóa tài nguyên, tránh hai lớp khác nhau cùng chiếm một ca.
        var previewedDraftClassCodes = previewedDraftRequirements.stream()
                .map(TimetableProblem.ClassRequirement::moduleClassCode)
                .collect(Collectors.toSet());
        var draftClasses = prepareDraftClasses(
                semester, historicalClasses, buildDraftRequestFromProblem(savedProblem), previewedDraftClassCodes);
        var currentProblem = snapshotService.loadSchedulingProblem(
                semester, Stream.concat(classes.stream(), draftClasses.stream()).toList());
        requireCurrentAllocation(plan, currentProblem, allocation);
        requireLockedRoomCapacity(currentProblem, allocation, roomsById);
        // Chỉ ghi lịch và phân công của lớp chưa xếp; lịch và trạng thái đăng ký của lớp cũ được giữ nguyên.
        var unscheduledClasses = classes.stream()
                .filter(moduleClass -> !currentProblem.pinnedModuleClassIds().contains(moduleClass.getId()))
                .toList();
        // Chờ khóa tài nguyên có thể qua mốc mở đăng ký, nên kiểm tra lại ngay trước khi ghi.
        requireSchedulingWindow(semester);
        var persistedDrafts = persistDraftClasses(draftClasses);
        var appliedAllocation = remapAppliedPlan(plan, currentProblem, allocation, persistedDrafts.classIdsByDraftId());
        persistTeachingAssignments(
                Stream.concat(unscheduledClasses.stream(), persistedDrafts.classes().stream())
                        .toList(),
                appliedAllocation,
                roomsById);
    }

    @Transactional(readOnly = true)
    public TimetableResponse findTimetable(Jwt principal, Long semesterId) {
        requireCurrentUser(principal);
        semesterRepository
                .findByIdAndDeletedFalse(semesterId)
                .orElseThrow(() -> new SemesterException(ErrorCode.SEMESTER_NOT_FOUND));
        var plan = planRepository
                .findFirstBySemesterIdAndStateAndDeletedFalseOrderByAppliedAtDesc(
                        semesterId, TimetablePlanState.APPLIED)
                .orElse(null);
        var allocation = plan == null ? null : response(plan).allocation();
        return new TimetableResponse(
                semesterId,
                plan == null ? null : plan.getId(),
                allocation == null ? null : allocation.phaseOneStart(),
                allocation == null ? null : allocation.phaseOneEnd(),
                allocation == null ? null : allocation.phaseTwoStart(),
                allocation == null ? null : allocation.phaseTwoEnd(),
                allocation == null ? List.of() : allocation.subjects(),
                moduleClassService.findSemesterModuleClasses(semesterId));
    }

    private List<ModuleClass> filterActiveClasses(List<ModuleClass> historicalClasses) {
        return historicalClasses.stream()
                .filter(moduleClass ->
                        !moduleClass.isDeleted() && moduleClass.getStatus() != ModuleClassStatus.CANCELLED)
                .toList();
    }

    private CreateModuleClassesRequest buildDraftRequestForRun(
            Long semesterId, List<ModuleClass> classes, CreateTimetablePlanRequest request) {
        var additionalSubjects = request.getAdditionalSubjects();
        if (additionalSubjects == null) {
            additionalSubjects = inferAdditionalSubjects(semesterId, classes);
        }
        if (additionalSubjects.stream()
                        .mapToLong(AdditionalSubject::additionalClassCount)
                        .sum()
                > settings.getMaximumSessionsPerPlan())
            throw new TimetableException(
                    ErrorCode.TIMETABLE_INVALID_INPUT,
                    List.of(new FieldErrorDetail("additionalSubjects", "Số lớp dự kiến vượt giới hạn của một tác vụ")));

        var draftRequest = new CreateModuleClassesRequest();
        draftRequest.setSubjects(additionalSubjects.stream()
                .map(subject -> {
                    var subjectClasses = new SubjectClassesRequest();
                    subjectClasses.setSubjectId(subject.subjectId());
                    subjectClasses.setClasses(
                            Collections.nCopies(subject.additionalClassCount(), new CreateModuleClassRequest()));
                    return subjectClasses;
                })
                .toList());
        return draftRequest;
    }

    private List<AdditionalSubject> inferAdditionalSubjects(Long semesterId, List<ModuleClass> classes) {
        if (classes.stream().anyMatch(moduleClass -> moduleClass.getStatus() != ModuleClassStatus.UNSCHEDULED))
            return List.of();

        var additionalSubjects = moduleClassService.findSubjectsToOpen(semesterId).stream()
                .map(subject -> new AdditionalSubject(
                        subject.getSubjectId(),
                        Math.toIntExact(
                                Math.max(0L, subject.getRecommendedClassCount() - subject.getExistingClassCount()))))
                .filter(subject -> subject.additionalClassCount() > 0)
                .toList();
        // Các mục này được dựng bằng Java từ gợi ý mở lớp nên chưa đi qua validation của request HTTP.
        for (var subject : additionalSubjects) {
            requestValidator.requireValidRequest(subject, () -> new TimetableException(ErrorCode.VALIDATION_ERROR));
        }
        return additionalSubjects;
    }

    private CreateModuleClassesRequest buildDraftRequestFromProblem(TimetableProblem problem) {
        var draftSubjectsById = new LinkedHashMap<Long, SubjectClassesRequest>();
        for (var requirement : problem.classes()) {
            if (!requirement.representsDraftClass()) continue;
            var subjectClasses = draftSubjectsById.computeIfAbsent(requirement.subjectId(), subjectId -> {
                var subjectRequest = new SubjectClassesRequest();
                subjectRequest.setSubjectId(subjectId);
                subjectRequest.setClasses(new ArrayList<>());
                return subjectRequest;
            });
            var classRequest = new CreateModuleClassRequest();
            classRequest.setMaxCapacity(requirement.maxCapacity());
            subjectClasses.getClasses().add(classRequest);
        }
        var draftRequest = new CreateModuleClassesRequest();
        draftRequest.setSubjects(List.copyOf(draftSubjectsById.values()));
        return draftRequest;
    }

    private List<ModuleClass> prepareDraftClasses(
            Semester semester,
            List<ModuleClass> historicalClasses,
            CreateModuleClassesRequest draftRequest,
            Set<String> previewedDraftClassCodes) {
        if (draftRequest.getSubjects().isEmpty()) return List.of();
        var draftClasses = moduleClassService.prepareTimetableClasses(
                semester, draftRequest, historicalClasses, previewedDraftClassCodes);
        long draftId = -1L;
        for (var draftClass : draftClasses) draftClass.setId(draftId--);
        return draftClasses;
    }

    private PersistedDraftClasses persistDraftClasses(List<ModuleClass> draftClasses) {
        if (draftClasses.isEmpty()) return new PersistedDraftClasses(List.of(), Map.of());
        var draftIdsByClassCode =
                draftClasses.stream().collect(Collectors.toMap(ModuleClass::getModuleClassCode, ModuleClass::getId));
        // Chỉ bỏ ID tạm sau khi phương án đã qua kiểm tra dưới khóa của kỳ.
        draftClasses.forEach(draftClass -> draftClass.setId(null));
        var createdClasses = moduleClassRepository.saveAllAndFlush(draftClasses);
        var classIdsByDraftId = createdClasses.stream()
                .collect(Collectors.toMap(
                        moduleClass -> draftIdsByClassCode.get(moduleClass.getModuleClassCode()), ModuleClass::getId));
        return new PersistedDraftClasses(createdClasses, classIdsByDraftId);
    }

    private record PersistedDraftClasses(List<ModuleClass> classes, Map<Long, Long> classIdsByDraftId) {}

    private TimetableAllocation remapAppliedPlan(
            TimetablePlan plan,
            TimetableProblem problem,
            TimetableAllocation allocation,
            Map<Long, Long> classIdsByDraftId) {
        if (classIdsByDraftId.isEmpty()) return allocation;
        var appliedRequirements = problem.classes().stream()
                .map(requirement -> requirement.representsDraftClass()
                        ? requirement.withModuleClassId(classIdsByDraftId.get(requirement.moduleClassId()))
                        : requirement)
                .toList();
        var appliedProblem = new TimetableProblem(
                problem.semesterId(),
                problem.startDate(),
                problem.endDate(),
                problem.registrationStart(),
                problem.registrationEnd(),
                appliedRequirements,
                problem.lecturers(),
                problem.rooms(),
                problem.existingSessions(),
                problem.replacedSessions(),
                problem.pinnedModuleClassIds(),
                problem.previousAllocation());
        var appliedSessions = allocation.sessions().stream()
                .map(session -> new TimetableAllocation.SessionPlacement(
                        classIdsByDraftId.getOrDefault(session.moduleClassId(), session.moduleClassId()),
                        session.sessionIndex(),
                        session.lecturerId(),
                        session.roomId(),
                        session.date(),
                        session.shift()))
                .toList();
        var appliedAllocation = new TimetableAllocation(
                allocation.phaseOneStart(),
                allocation.phaseOneEnd(),
                allocation.phaseTwoStart(),
                allocation.subjects(),
                appliedSessions);
        // Các lần đọc và lượt xếp bổ sung sau đó dùng ID lớp thật của phương án đã áp dụng.
        plan.setProblemJson(codec.write(appliedProblem));
        plan.setAllocationJson(codec.write(appliedAllocation));
        return appliedAllocation;
    }

    private void requireSchedulingAllowed(Semester semester, List<ModuleClass> classes) {
        requireSchedulingWindow(semester);
        if (classes.stream()
                .anyMatch(moduleClass -> moduleClass.getCurrentSize() != 0
                        || (moduleClass.getStatus() != ModuleClassStatus.UNSCHEDULED
                                && moduleClass.getStatus() != ModuleClassStatus.SCHEDULED
                                && moduleClass.getStatus() != ModuleClassStatus.OPEN)))
            throw new TimetableException(ErrorCode.TIMETABLE_STATE_CONFLICT);
    }

    private void requireSchedulingWindow(Semester semester) {
        var today = LocalDate.now(clock);
        SemesterPolicy.requireClassChangesAllowed(semester.getEndDate(), semester.isLocked(), today);
        if (!today.isBefore(semester.getRegistrationStart()))
            throw new TimetableException(ErrorCode.TIMETABLE_REGISTRATION_STARTED);
    }

    private void requireCurrentUser(Jwt principal) {
        if (principal == null) throw new TimetableException(ErrorCode.UNAUTHENTICATED);
        identityFacade.requireCurrentUser(principal);
    }

    private Semester lockSemester(Long semesterId) {
        return semesterRepository
                .findForUpdateByIdAndDeletedFalse(semesterId)
                .orElseThrow(() -> new SemesterException(ErrorCode.SEMESTER_NOT_FOUND));
    }

    private TimetablePlan requirePlan(Long planId) {
        return planRepository
                .findByIdAndDeletedFalse(planId)
                .orElseThrow(() -> new TimetableException(ErrorCode.TIMETABLE_PLAN_NOT_FOUND));
    }

    private TimetablePlan lockPlan(Long planId) {
        return planRepository
                .findForUpdateById(planId)
                .orElseThrow(() -> new TimetableException(ErrorCode.TIMETABLE_PLAN_NOT_FOUND));
    }

    private TimetablePlanResponse response(TimetablePlan plan) {
        return TimetablePlanResponseMapper.toResponse(
                plan,
                codec.read(plan.getProblemJson(), TimetableProblem.class),
                plan.getAllocationJson() == null
                        ? null
                        : codec.read(plan.getAllocationJson(), TimetableAllocation.class),
                Arrays.asList(codec.read(plan.getDiagnosticsJson(), String[].class)));
    }

    private Map<Long, Room> lockAllocationResources(Set<Long> subjectIds, TimetableAllocation allocation) {
        // Đồng bộ với PUT Lecturer: khóa giảng viên trước môn; khóa phòng trước kiểm tra và ghi lịch.
        var lecturerIds = allocation.sessions().stream()
                .map(TimetableAllocation.SessionPlacement::lecturerId)
                .collect(Collectors.toCollection(TreeSet::new));
        peopleFacade.lockLecturersForTimetabling(lecturerIds);
        var roomIds = allocation.sessions().stream()
                .map(TimetableAllocation.SessionPlacement::roomId)
                .collect(Collectors.toCollection(TreeSet::new));
        Map<Long, Room> roomsById = new HashMap<>();
        curriculumFacade.requireOpenableSubjects(subjectIds);
        for (Long roomId : roomIds)
            roomsById.put(
                    roomId,
                    roomRepository
                            .findForUpdateByIdAndDeletedFalse(roomId)
                            .orElseThrow(() -> new RoomException(ErrorCode.ROOM_NOT_FOUND)));
        roomsById.values().forEach(room -> entityManager.refresh(room, LockModeType.PESSIMISTIC_WRITE));
        entityManager.flush();
        return roomsById;
    }

    private void requireCurrentAllocation(
            TimetablePlan plan, TimetableProblem currentProblem, TimetableAllocation allocation) {
        if (!plan.getInputFingerprint().equals(codec.fingerprint(currentProblem)))
            throw new TimetableException(ErrorCode.TIMETABLE_STALE_PLAN);
        var assessment = TimetablePolicy.assess(currentProblem, allocation, true);
        if (!assessment.isFeasible())
            throw new TimetableException(
                    ErrorCode.TIMETABLE_INVALID_ALLOCATION,
                    assessment.violations().stream()
                            .map(message -> new FieldErrorDetail("allocation", message))
                            .toList());
    }

    private void requireLockedRoomCapacity(
            TimetableProblem currentProblem, TimetableAllocation allocation, Map<Long, Room> roomsById) {
        // Phòng là entity đã khóa: kiểm tra trực tiếp cả trạng thái và capacity, không dùng snapshot cũ.
        var requirementsById = currentProblem.classes().stream()
                .collect(Collectors.toMap(TimetableProblem.ClassRequirement::moduleClassId, Function.identity()));
        for (var session : allocation.sessions()) {
            var room = roomsById.get(session.roomId());
            if (room.isDeleted()
                    || room.getStatus() != RoomStatus.ACTIVE
                    || room.getCapacity()
                            < requirementsById.get(session.moduleClassId()).maxCapacity())
                throw new TimetableException(ErrorCode.TIMETABLE_STALE_PLAN);
        }
    }

    private void persistTeachingAssignments(
            List<ModuleClass> classes, TimetableAllocation allocation, Map<Long, Room> roomsById) {
        var classesById = classes.stream().collect(Collectors.toMap(ModuleClass::getId, Function.identity()));
        List<ClassSchedule> newSchedules = new ArrayList<>();
        for (var session : allocation.sessions()) {
            var moduleClass = classesById.get(session.moduleClassId());
            if (moduleClass == null) continue;
            moduleClass.applyTeachingAssignment(session.lecturerId());
            moduleClass.setUpdatedAt(currentAuditTimestamp());
            var schedule = ClassSchedule.builder()
                    .moduleClass(moduleClass)
                    .room(roomsById.get(session.roomId()))
                    .dayOfWeek(session.date().getDayOfWeek().getValue() + 1)
                    .lessonOrderStart((session.shift() - 1) * 3 + 1)
                    .lessonOrderEnd(session.shift() * 3)
                    .startDate(session.date())
                    .endDate(session.date())
                    .build();
            schedule.setCreatedAt(currentAuditTimestamp());
            schedule.setUpdatedAt(schedule.getCreatedAt());
            newSchedules.add(schedule);
        }
        moduleClassRepository.saveAll(classes);
        scheduleRepository.saveAllAndFlush(newSchedules);
    }
}
