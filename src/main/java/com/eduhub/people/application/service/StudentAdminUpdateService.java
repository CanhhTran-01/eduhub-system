package com.eduhub.people.application.service;

import com.eduhub.curriculum.api.dto.response.MajorSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.identity.api.dto.response.UserAccountEmailResponse;
import com.eduhub.identity.api.dto.response.UserInfoResponse;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.api.dto.request.UpdateStudentProfileRequest;
import com.eduhub.people.api.dto.response.StudentResponse;
import com.eduhub.people.api.mapper.StudentResponseMapper;
import com.eduhub.people.application.exception.StudentProfileException;
import com.eduhub.people.application.validation.PeopleRequestValidator;
import com.eduhub.people.domain.model.AdministrativeClass;
import com.eduhub.people.domain.model.Student;
import com.eduhub.people.domain.repository.StudentRepository;
import com.eduhub.shared.common.TextsNormalizer;
import com.eduhub.shared.exception.ErrorCode;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Điều phối cập nhật hồ sơ sinh viên theo ID; chuyển lớp/ngành và quản trị tài khoản là các use-case riêng. */
@Service
@RequiredArgsConstructor
@Slf4j
public class StudentAdminUpdateService {
    private final StudentRepository studentRepository;
    private final IdentityFacade identityFacade;
    private final CurriculumFacade.ReferenceData curriculumReferenceData;
    private final StudentResponseMapper studentResponseMapper;
    private final PeopleRequestValidator requestValidator;

    @Transactional
    public StudentResponse updateStudentProfile(
            Jwt authenticatedJwt, Long studentId, UpdateStudentProfileRequest request) {
        if (authenticatedJwt == null) {
            throw new StudentProfileException(ErrorCode.UNAUTHENTICATED);
        }

        UserInfoResponse currentUser = identityFacade.requireCurrentUser(authenticatedJwt);

        // Kiểm tra toàn bộ dữ liệu trước khi thay đổi entity hoặc gọi facade ghi email.
        requestValidator.validateStudentProfileRequest(request);

        // Cùng thứ tự với PATCH /me: khóa Student trước User và giữ khóa tới hết transaction.
        Student student = studentRepository
                .findStudentProfileByIdForUpdate(studentId)
                .orElseThrow(() -> new StudentProfileException(ErrorCode.STUDENT_NOT_FOUND));
        String citizenId = request.getCitizenId();
        if (citizenId != null && studentRepository.existsByCitizenIdAndIdNotAndDeletedFalse(citizenId, studentId)) {
            throw new StudentProfileException(
                    ErrorCode.DUPLICATE_STUDENT_CITIZEN_ID, "citizenId", "CCCD sinh viên đã tồn tại");
        }

        applyStudentProfileChanges(student, request);
        Student savedStudent = studentRepository.save(student);

        // TODO(AUDIT_LOG): Lưu actor, Student ID, các trường thay đổi, lý do, thời điểm và kết quả sau commit.
        //  Không ghi mật khẩu/hash/nội dung email hoặc CCCD đầy đủ vào log/audit.
        log.info(
                "Updated student profile: actorId={}, studentId={}, reason={}",
                currentUser.getId(),
                studentId,
                TextsNormalizer.trimNullableText(request.getStatusReason()));

        return mapStudentResponse(savedStudent);
    }

    private void applyStudentProfileChanges(Student student, UpdateStudentProfileRequest request) {
        // PUT bỏ field/null giữ nguyên như contract cũ, email được ghi duy nhất vào tài khoản liên kết.
        // Facade tham gia transaction hiện tại; lỗi email phải truyền ra để rollback toàn bộ hồ sơ.
        if (request.getEmail() != null) {
            if (student.getUserId() == null) {
                throw new StudentProfileException(ErrorCode.USER_NOT_FOUND);
            }
            identityFacade.updateAccountEmail(student.getUserId(), request.getEmail());
        }

        // Cập nhật đúng instance đang quản lý; bỏ field và null không xóa dữ liệu ở PUT.
        if (request.getFullName() != null)
            student.setFullName(request.getFullName().trim());
        if (request.getDateOfBirth() != null) student.setDateOfBirth(request.getDateOfBirth());
        // Giữ cùng quy tắc với hồ sơ cá nhân: chuỗi trắng thành chuỗi rỗng, chưa ràng buộc định dạng số.
        if (request.getPhone() != null) student.setPhone(request.getPhone().trim());
        if (request.getCitizenId() != null) student.setCitizenId(request.getCitizenId());
        if (request.getTargetGpa() != null) student.setTargetGpa(request.getTargetGpa());
    }

    private StudentResponse mapStudentResponse(Student student) {
        AdministrativeClass administrativeClass = student.getAdministrativeClass();
        Map<Long, String> majorNamesById = Map.of();
        if (administrativeClass != null && administrativeClass.getMajorId() != null) {
            majorNamesById = curriculumReferenceData.findMajorsByIds(Set.of(administrativeClass.getMajorId())).stream()
                    .collect(Collectors.toMap(MajorSimpleResponse::id, MajorSimpleResponse::majorName));
        }
        String accountEmail = student.getUserId() == null
                ? null
                : identityFacade.findAccountEmailsByUserIds(Set.of(student.getUserId())).stream()
                        .findFirst()
                        .map(UserAccountEmailResponse::email)
                        .orElse(null);
        return studentResponseMapper.toStudentResponse(student, majorNamesById, accountEmail);
    }
}
