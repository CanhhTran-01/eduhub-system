package com.eduhub.people.application.service;

import com.eduhub.identity.api.dto.response.UserInfoResponse;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.people.api.dto.request.CreateCohortRequest;
import com.eduhub.people.api.dto.request.UpdateCohortEndYearRequest;
import com.eduhub.people.api.dto.response.CohortResponse;
import com.eduhub.people.application.exception.CohortException;
import com.eduhub.people.application.validation.PeopleRequestValidator;
import com.eduhub.people.domain.model.Cohort;
import com.eduhub.people.domain.policy.CohortPolicy;
import com.eduhub.people.domain.repository.AdministrativeClassRepository;
import com.eduhub.people.domain.repository.CohortRepository;
import com.eduhub.shared.exception.ErrorCode;
import java.time.Clock;
import java.time.Year;
import java.util.List;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CohortApplicationService {
    private final CohortRepository cohortRepository;
    private final AdministrativeClassRepository administrativeClassRepository;
    private final IdentityFacade identityFacade;
    private final PeopleRequestValidator requestValidator;
    private final Clock clock;

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public CohortResponse createCohort(Jwt principal, CreateCohortRequest request) {
        var currentUser = requireAuthenticatedUser(principal);
        // TODO(AUTHORIZATION): Giới hạn tạo khóa cho ACADEMIC_ADMIN khi triển khai phân quyền role chung.
        requestValidator.validateCohortCreationRequest(request);

        // Khóa bảng ngắn để cấp số tuần tự kể cả khi chưa có dòng nào; không khóa riêng dòng MAX rồi bỏ sót khóa mới.
        // Cả kiểm tra năm, cấp mã và lưu khóa cùng transaction; rollback không để lại khóa được tạo một phần.
        cohortRepository.lockForCohortCreation();
        CohortPolicy.requireCurrentStartYear(
                request.getStartYear(), Year.now(clock).getValue());
        if (cohortRepository.existsByStartYear(request.getStartYear()))
            throw new CohortException(
                    ErrorCode.COHORT_ALREADY_EXISTS, "startYear", "Năm bắt đầu đã có khóa tuyển sinh");
        int lastIssuedSequence = cohortRepository.findLastIssuedCodeSequence();
        if (lastIssuedSequence >= CohortPolicy.MAXIMUM_COHORT_SEQUENCE)
            throw new CohortException(ErrorCode.COHORT_CODE_SEQUENCE_EXCEEDED);
        int cohortSequence = lastIssuedSequence + 1;
        String cohortCode = CohortPolicy.generateCohortCode(cohortSequence);
        if (cohortRepository.existsByNormalizedCohortCode(cohortCode))
            throw new CohortException(
                    ErrorCode.COHORT_ALREADY_EXISTS,
                    "cohortCode",
                    "Mã khóa đã tồn tại; cần đối soát số thứ tự của khóa lịch sử trước khi cấp mới");

        Cohort cohort = new Cohort();
        cohort.setCohortCode(cohortCode);
        cohort.setCodeSequence(cohortSequence);
        cohort.setStartYear(request.getStartYear());
        cohort.setEndYear(request.getEndYear());
        cohort.setCreatedBy(currentUser.getId().toString());
        cohort.setUpdatedBy(currentUser.getId().toString());
        Cohort savedCohort = cohortRepository.saveAndFlush(cohort);
        // TODO(AUDIT_LOG): Ghi actor, khóa, niên khóa và mã được cấp sau commit khi có hạ tầng audit.
        return toCohortResponse(savedCohort);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public CohortResponse updateCohortEndYear(Jwt principal, long cohortId, UpdateCohortEndYearRequest request) {
        var currentUser = requireAuthenticatedUser(principal);
        // TODO(AUTHORIZATION): Giới hạn sửa khóa cho ACADEMIC_ADMIN khi triển khai phân quyền role chung.
        requestValidator.validateCohortEndYearUpdateRequest(request);

        // Luồng áp dụng kịch bản lấy cùng khóa hàng trước khi tạo lớp; kiểm tra sau khóa để thấy lớp vừa commit.
        Cohort cohort = cohortRepository
                .findForUpdate(cohortId)
                .orElseThrow(() -> new CohortException(ErrorCode.COHORT_NOT_FOUND));
        // Lớp đã xóa mềm vẫn đánh dấu khóa từng được sử dụng để nhập học.
        if (administrativeClassRepository.existsByCohort_Id(cohortId))
            throw new CohortException(ErrorCode.COHORT_END_YEAR_LOCKED_BY_CLASSES);

        Integer endYear = request.getEndYear();
        CohortPolicy.validateUpdatedEndYear(cohort.getStartYear(), endYear);
        if (!Objects.equals(cohort.getEndYear(), endYear)) {
            cohort.setEndYear(endYear);
            cohort.setUpdatedBy(currentUser.getId().toString());
            // TODO(AUDIT_LOG): Ghi actor và năm kết thúc trước/sau khi có hạ tầng audit.
        }
        return toCohortResponse(cohort);
    }

    public List<CohortResponse> findCohorts() {
        // Giữ khóa cũ và năm chưa khai báo để mở lại phương án; điều kiện nhập học được kiểm tra khi thao tác.
        return cohortRepository.findAllByDeletedFalseOrderByIdDesc().stream()
                .map(this::toCohortResponse)
                .toList();
    }

    private UserInfoResponse requireAuthenticatedUser(Jwt principal) {
        if (principal == null) throw new CohortException(ErrorCode.UNAUTHENTICATED);
        if (!AccessTokenPurpose.ACCESS.name().equals(principal.getClaim(AccessTokenPurpose.CLAIM_NAME)))
            throw new CohortException(ErrorCode.FIRST_LOGIN_REQUIRED);
        return identityFacade.requireCurrentUser(principal);
    }

    private CohortResponse toCohortResponse(Cohort cohort) {
        return new CohortResponse(cohort.getId(), cohort.getCohortCode(), cohort.getStartYear(), cohort.getEndYear());
    }
}
