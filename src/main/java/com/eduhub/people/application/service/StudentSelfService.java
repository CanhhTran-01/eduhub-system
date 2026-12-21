package com.eduhub.people.application.service;

import com.eduhub.curriculum.api.dto.response.MajorSimpleResponse;
import com.eduhub.curriculum.application.facade.CurriculumFacade;
import com.eduhub.identity.api.dto.response.UserInfoResponse;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.api.dto.request.UpdateMyProfileRequest;
import com.eduhub.people.api.dto.response.StudentResponse;
import com.eduhub.people.api.mapper.StudentResponseMapper;
import com.eduhub.people.application.exception.StudentProfileException;
import com.eduhub.people.application.validation.PeopleRequestValidator;
import com.eduhub.people.domain.model.AdministrativeClass;
import com.eduhub.people.domain.model.Student;
import com.eduhub.people.domain.repository.StudentRepository;
import com.eduhub.shared.common.TextsNormalizer;
import com.eduhub.shared.exception.ErrorCode;
import java.math.BigDecimal;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class StudentSelfService {
    private final IdentityFacade identityFacade;
    private final StudentRepository studentRepository;
    private final CurriculumFacade.ReferenceData curriculumReferenceData;
    private final StudentResponseMapper studentResponseMapper;
    private final PeopleRequestValidator requestValidator;

    public StudentResponse getMyProfile(Jwt authenticatedJwt) {
        UserInfoResponse currentUser = requireCurrentUser(authenticatedJwt);
        Student student = studentRepository
                .findByUserIdAndDeletedFalse(currentUser.getId())
                .orElseThrow(() -> new StudentProfileException(ErrorCode.STUDENT_NOT_FOUND));
        return mapStudentResponse(student, currentUser.getEmail());
    }

    @Transactional
    public StudentResponse updateMyProfile(Jwt authenticatedJwt, UpdateMyProfileRequest request) {

        UserInfoResponse currentUser = requireCurrentUser(authenticatedJwt);

        // lock row đến hết transaction
        // mọi trường được kiểm tra trước khi thay đổi entity đang quản lý.
        Student student = studentRepository
                .findMyProfileForUpdate(currentUser.getId())
                .orElseThrow(() -> new StudentProfileException(ErrorCode.STUDENT_NOT_FOUND));

        requestValidator.validateStudentProfileRequest(request);
        String accountEmail = updateAccountEmail(currentUser, request);
        if (applyPersonalProfileChanges(student, request)) {
            studentRepository.save(student);
            // TODO(AUDIT_LOG): Bổ sung lại nhật ký cập nhật hồ sơ cá nhân sinh viên sau.
        }
        return mapStudentResponse(student, accountEmail);
    }

    private String updateAccountEmail(UserInfoResponse currentUser, UpdateMyProfileRequest request) {
        // Email hiện tại chỉ thuộc User; response hồ sơ ghép giá trị từ Identity, không lưu bản sao ở Student.
        // Facade tham gia transaction hồ sơ; lỗi cập nhật email phải truyền ra để rollback toàn bộ PATCH.
        if (!request.hasEmail()) return currentUser.getEmail();
        identityFacade.updateAccountEmail(currentUser.getId(), request.getEmail());
        return request.getEmail();
    }

    private boolean applyPersonalProfileChanges(Student student, UpdateMyProfileRequest request) {
        boolean hasChanges = false;
        if (request.hasTargetGpa() && !hasSameTargetGpa(request.getTargetGpa(), student.getTargetGpa())) {
            student.setTargetGpa(request.getTargetGpa());
            hasChanges = true;
        }
        if (request.hasSemesterTargetGpa()
                && !hasSameTargetGpa(request.getSemesterTargetGpa(), student.getSemesterTargetGpa())) {
            student.setSemesterTargetGpa(request.getSemesterTargetGpa());
            hasChanges = true;
        }
        if (request.hasPhone()) {
            String phone = TextsNormalizer.trimNullableText(request.getPhone());
            if (!Objects.equals(phone, student.getPhone())) {
                student.setPhone(phone);
                hasChanges = true;
            }
        }
        return hasChanges;
    }

    private UserInfoResponse requireCurrentUser(Jwt authenticatedJwt) {

        // Identity vẫn kiểm tra trạng thái tài khoản/phiên trong DB, không chỉ đọc uid từ JWT.
        if (authenticatedJwt == null) {
            throw new StudentProfileException(ErrorCode.UNAUTHENTICATED);
        }

        return identityFacade.requireCurrentUser(authenticatedJwt);
    }

    private boolean hasSameTargetGpa(BigDecimal requestedTargetGpa, BigDecimal currentTargetGpa) {
        return requestedTargetGpa == null
                ? currentTargetGpa == null
                : currentTargetGpa != null && requestedTargetGpa.compareTo(currentTargetGpa) == 0;
    }

    private StudentResponse mapStudentResponse(Student student, String accountEmail) {
        Map<Long, String> majorNamesById = Map.of();
        AdministrativeClass administrativeClass = student.getAdministrativeClass();
        if (administrativeClass != null && administrativeClass.getMajorId() != null) {
            majorNamesById = curriculumReferenceData.findMajorsByIds(Set.of(administrativeClass.getMajorId())).stream()
                    .collect(Collectors.toMap(MajorSimpleResponse::id, MajorSimpleResponse::majorName));
        }
        return studentResponseMapper.toStudentResponse(student, majorNamesById, accountEmail);
    }
}
