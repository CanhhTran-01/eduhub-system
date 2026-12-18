package com.eduhub.people.application.validation;

import com.eduhub.people.api.dto.request.CreateCohortRequest;
import com.eduhub.people.api.dto.request.UpdateCohortEndYearRequest;
import com.eduhub.people.application.exception.CohortException;
import com.eduhub.people.application.exception.LecturerProfileException;
import com.eduhub.people.application.exception.ProfileCreationException;
import com.eduhub.people.application.exception.ProfileSearchException;
import com.eduhub.people.application.exception.StudentProfileException;
import com.eduhub.shared.exception.ErrorCode;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import java.util.Comparator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Kiểm tra cùng ràng buộc DTO cho lời gọi Java trực tiếp và giữ kiểu lỗi của từng nghiệp vụ People. */
@Component
@RequiredArgsConstructor
public class PeopleRequestValidator {
    private final Validator validator;

    public void validateProfileSearchRequest(Object request) {
        if (request == null || !validator.validate(request).isEmpty()) {
            throw new ProfileSearchException();
        }
    }

    public void validateProfileCreationRequest(Object request) {
        if (request == null) throw new ProfileCreationException(ErrorCode.VALIDATION_ERROR);
        var violation = findFirstViolation(request);
        if (violation != null) {
            throw new ProfileCreationException(
                    ErrorCode.VALIDATION_ERROR, getFieldName(violation), violation.getMessage());
        }
    }

    public void validateStudentProfileRequest(Object request) {
        if (request == null) throw new StudentProfileException(ErrorCode.VALIDATION_ERROR);
        var violation = findFirstViolation(request);
        if (violation != null) {
            String field = getFieldName(violation);
            boolean isGpaRangeViolation = ("targetGpa".equals(field) || "semesterTargetGpa".equals(field))
                    && isDecimalRangeViolation(violation);
            throw new StudentProfileException(
                    isGpaRangeViolation ? ErrorCode.INVALID_TARGET_GPA : ErrorCode.VALIDATION_ERROR,
                    field,
                    violation.getMessage());
        }
    }

    public void validateLecturerProfileRequest(Object request) {
        if (request == null) throw new LecturerProfileException(ErrorCode.VALIDATION_ERROR);
        var violation = findFirstViolation(request);
        if (violation != null) {
            throw new LecturerProfileException(
                    ErrorCode.VALIDATION_ERROR, getFieldName(violation), violation.getMessage());
        }
    }

    public void validateCohortCreationRequest(CreateCohortRequest request) {
        if (request == null) throw new CohortException(ErrorCode.VALIDATION_ERROR);
        var violation = validator.validate(request).stream()
                .min(Comparator.comparing(candidate -> !"startYear".equals(getFieldName(candidate))))
                .orElse(null);
        if (violation != null) {
            throw new CohortException(
                    ErrorCode.VALIDATION_ERROR,
                    CreateCohortRequest.resolveValidationField(getFieldName(violation)),
                    violation.getMessage());
        }
    }

    public void validateCohortEndYearUpdateRequest(UpdateCohortEndYearRequest request) {
        if (request == null) throw new CohortException(ErrorCode.VALIDATION_ERROR);
        var violation = findFirstViolation(request);
        if (violation != null)
            throw new CohortException(ErrorCode.VALIDATION_ERROR, getFieldName(violation), violation.getMessage());
    }

    private ConstraintViolation<Object> findFirstViolation(Object request) {
        return validator.validate(request).stream()
                .min(Comparator.comparing(PeopleRequestValidator::isDecimalRangeViolation)
                        .reversed()
                        .thenComparing(violation -> violation.getPropertyPath().toString())
                        .thenComparing(ConstraintViolation::getMessage))
                .orElse(null);
    }

    private static boolean isDecimalRangeViolation(ConstraintViolation<?> violation) {
        var constraintType = violation.getConstraintDescriptor().getAnnotation().annotationType();
        return constraintType == DecimalMin.class || constraintType == DecimalMax.class;
    }

    private String getFieldName(ConstraintViolation<?> violation) {
        return violation.getPropertyPath().iterator().next().getName();
    }
}
