package com.eduhub.people.application.service;

import com.eduhub.curriculum.api.dto.response.SubjectSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.identity.api.dto.request.CreateLecturerAccountRequest;
import com.eduhub.identity.api.dto.response.AccountNotificationResponse;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.api.dto.request.CreateLecturerRequest;
import com.eduhub.people.api.dto.response.CreateLecturerResponse;
import com.eduhub.people.api.dto.response.LecturerDetailResponse;
import com.eduhub.people.api.mapper.LecturerResponseMapper;
import com.eduhub.people.application.exception.ProfileCreationException;
import com.eduhub.people.application.validation.PeopleRequestValidator;
import com.eduhub.people.domain.enums.AccountNotificationStatus;
import com.eduhub.people.domain.enums.LecturerStatus;
import com.eduhub.people.domain.model.Faculty;
import com.eduhub.people.domain.model.Lecturer;
import com.eduhub.people.domain.model.LecturerTeachingSubject;
import com.eduhub.people.domain.repository.FacultyRepository;
import com.eduhub.people.domain.repository.LecturerRepository;
import com.eduhub.people.domain.repository.LecturerTeachingSubjectRepository;
import com.eduhub.shared.common.TextsNormalizer;
import com.eduhub.shared.exception.ErrorCode;
import com.eduhub.shared.systemconfig.domain.enums.SystemConfigKey;
import com.eduhub.shared.systemconfig.domain.policy.CodePrefixMappingPolicy;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
@Slf4j
public class LecturerCreationService {
    private final LecturerRepository lecturerRepository;
    private final FacultyRepository facultyRepository;
    private final LecturerCodeGenerator lecturerCodeGenerator;
    private final IdentityFacade identityFacade;
    private final TransactionTemplate transactionTemplate;
    private final LecturerTeachingSubjectRepository lecturerTeachingSubjectRepository;
    private final CurriculumFacade.TeachingSubjects curriculumTeachingSubjects;
    private final LecturerResponseMapper lecturerResponseMapper;
    private final PeopleRequestValidator requestValidator;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public CreateLecturerResponse createLecturer(Jwt authenticatedJwt, CreateLecturerRequest request) {

        if (authenticatedJwt == null) throw new ProfileCreationException(ErrorCode.UNAUTHENTICATED);

        var currentUser = identityFacade.requireCurrentUser(authenticatedJwt);

        CreatedLecturer createdLecturer =
                transactionTemplate.execute(transactionStatus -> createLecturerInTransaction(request));

        if (createdLecturer == null) throw new ProfileCreationException(ErrorCode.UNEXPECTED_ERROR);

        // TODO(AUDIT_LOG): Lưu actor, Lecturer ID, MSGV, môn có thể dạy,reason và kết quả khi có audit trail.

        log.info(
                "Created lecturer: actorId={}, lecturerId={}, lecturerCode={}, reason={}",
                currentUser.getId(),
                createdLecturer.lecturer().getId(),
                createdLecturer.lecturer().getLecturerCode(),
                createdLecturer.reason());

        // TODO(NOTIFICATION_DELIVERY): Hiện tại chỉ gửi đồng bộ một lần sau commit,
        //  không lưu trạng thái/lịch sử, không có resend/retry.
        //  Gửi lỗi hoặc tiến trình dừng giữa commit và gửi thì tài khoản vẫn tồn tại nhưng có thể chưa nhận email.
        AccountNotificationResponse notification = sendAccountEmail(createdLecturer.userId());

        if (!notification.emailSent()) {
            log.warn(
                    "Lecturer account email was not sent: userId={}, errorCode={}",
                    createdLecturer.userId(),
                    notification.emailError());
        }

        AccountNotificationStatus notificationStatus =
                notification.emailSent() ? AccountNotificationStatus.SENT : AccountNotificationStatus.FAILED;
        return new CreateLecturerResponse(
                createdLecturer.lecturer(),
                createdLecturer.warnings(),
                notificationStatus.name(),
                notification.emailError());
    }

    private CreatedLecturer createLecturerInTransaction(CreateLecturerRequest request) {
        requestValidator.validateProfileCreationRequest(request);
        String email = TextsNormalizer.normalizeEmail(request.getEmail());
        String citizenId = request.getCitizenId();
        validateUniqueProfile(email, citizenId);

        Set<Long> teachingSubjectIds = new HashSet<>(request.getTeachingSubjectIds());

        // Thứ tự lock: khoa -> môn theo ID -> bộ đếm, User/hồ sơ/liên kết cùng transaction tạo mới.
        var faculty = facultyRepository
                .findActiveFacultyForCodeAllocation(request.getFacultyId())
                .orElseThrow(() -> new ProfileCreationException(
                        ErrorCode.FACULTY_NOT_ACTIVE, "facultyId", "Khoa không tồn tại hoặc đã ngừng hoạt động"));

        List<SubjectSimpleResponse> teachingSubjects =
                curriculumTeachingSubjects.requireActiveTeachingSubjects(teachingSubjectIds);

        String fullName = request.getFullName().trim();
        boolean hasPossibleDuplicate = lecturerRepository.existsByFullNameIgnoreCaseAndDateOfBirthAndDeletedFalse(
                fullName, request.getDateOfBirth());
        requireUnambiguousFacultyName(faculty);
        int lecturerSequence =
                lecturerCodeGenerator.allocateNextLecturerSequence(faculty, request.getRecruitmentYear());
        String lecturerCode =
                lecturerCodeGenerator.generateLecturerCode(faculty, request.getRecruitmentYear(), lecturerSequence);
        Long userId = identityFacade.createLecturerAccountWithoutNotification(
                new CreateLecturerAccountRequest(lecturerCode, email));

        Lecturer lecturer = buildLecturer(request, faculty, userId, lecturerCode, fullName, citizenId);
        Lecturer savedLecturer = lecturerRepository.saveAndFlush(lecturer);
        saveTeachingSubjectLinks(savedLecturer.getId(), teachingSubjectIds);

        List<String> warnings =
                hasPossibleDuplicate ? List.of("Trùng họ tên và ngày sinh; cần kiểm tra thủ công") : List.of();

        // Dựng response từ dữ liệu đã tải; sau commit không tải lại hồ sơ hoặc ghi kết quả gửi.
        return new CreatedLecturer(
                lecturerResponseMapper.toLecturerDetailResponse(savedLecturer, email, teachingSubjects),
                userId,
                warnings,
                request.getReason().trim());
    }

    private void saveTeachingSubjectLinks(Long lecturerId, Set<Long> teachingSubjectIds) {
        lecturerTeachingSubjectRepository.saveAll(teachingSubjectIds.stream()
                .sorted()
                .map(subjectId -> LecturerTeachingSubject.builder()
                        .lecturerId(lecturerId)
                        .subjectId(subjectId)
                        .build())
                .toList());
    }

    private void validateUniqueProfile(String email, String citizenId) {
        var userIdsWithEmail = identityFacade.findUserIdsByEmail(email);
        if (!userIdsWithEmail.isEmpty() && lecturerRepository.existsByUserIdInAndDeletedFalse(userIdsWithEmail)) {
            throw new ProfileCreationException(
                    ErrorCode.DUPLICATE_LECTURER_EMAIL, "email", "Email giảng viên đã tồn tại");
        }

        if (citizenId != null && lecturerRepository.existsByCitizenIdAndDeletedFalse(citizenId)) {
            throw new ProfileCreationException(
                    ErrorCode.DUPLICATE_LECTURER_CITIZEN_ID, "citizenId", "CCCD giảng viên đã tồn tại");
        }
    }

    private AccountNotificationResponse sendAccountEmail(Long userId) {
        try {
            return identityFacade.sendLecturerAccountNotification(userId);
        } catch (RuntimeException exception) {
            log.warn(
                    "Lecturer account email failed: userId={}, failureType={}",
                    userId,
                    exception.getClass().getSimpleName());
            return new AccountNotificationResponse(userId, false, "EMAIL_SEND_FAILED");
        }
    }

    private record CreatedLecturer(
            LecturerDetailResponse lecturer, Long userId, List<String> warnings, String reason) {}

    private Lecturer buildLecturer(
            CreateLecturerRequest request,
            Faculty faculty,
            Long userId,
            String lecturerCode,
            String fullName,
            String citizenId) {
        return Lecturer.builder()
                .lecturerCode(lecturerCode)
                .userId(userId)
                .faculty(faculty)
                .fullName(fullName)
                .citizenId(citizenId)
                .dateOfBirth(request.getDateOfBirth())
                .phone(TextsNormalizer.trimNullableText(request.getPhone()))
                .recruitmentYear(request.getRecruitmentYear())
                .status(LecturerStatus.ACTIVE)
                .build();
    }

    private void requireUnambiguousFacultyName(Faculty faculty) {
        CodePrefixMappingPolicy.requireUnambiguousName(
                faculty.getFacultyName(),
                facultyRepository.findAllByDeletedFalseOrderByFacultyNameAscIdAsc().stream()
                        .map(Faculty::getFacultyName)
                        .toList(),
                SystemConfigKey.FACULTY_CODE_PREFIXES);
    }
}
