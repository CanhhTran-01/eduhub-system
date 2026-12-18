package com.eduhub.people.domain.policy;

import com.eduhub.people.application.exception.CohortException;
import com.eduhub.people.application.exception.ProfileCreationException;
import com.eduhub.shared.exception.ErrorCode;

/** Kiểm tra niên khóa và ghép mã từ STT đã được cấp. */
public final class CohortPolicy {
    public static final int MAXIMUM_COHORT_SEQUENCE = 99;

    private CohortPolicy() {}

    public static void requireCurrentStartYear(int startYear, int currentYear) {
        if (startYear != currentYear)
            throw new CohortException(
                    ErrorCode.VALIDATION_ERROR, "startYear", "Năm bắt đầu phải là năm hiện tại (" + currentYear + ")");
    }

    public static void validateUpdatedEndYear(Integer startYear, int endYear) {
        // Dữ liệu cũ có thể thiếu cả hai năm; sửa riêng năm kết thúc sẽ vi phạm ràng buộc lưu theo cặp.
        if (startYear == null)
            throw new CohortException(ErrorCode.VALIDATION_ERROR, "startYear", "Khóa chưa có năm bắt đầu");
        if (endYear <= startYear)
            throw new CohortException(ErrorCode.VALIDATION_ERROR, "endYear", "Năm kết thúc phải lớn hơn năm bắt đầu");
    }

    // Service tuần tự hóa việc cấp STT trong cùng transaction; số đã dùng kể cả xóa mềm vẫn được giữ.
    public static String generateCohortCode(int cohortSequence) {
        if (cohortSequence < 1 || cohortSequence > MAXIMUM_COHORT_SEQUENCE)
            throw new ProfileCreationException(ErrorCode.INVALID_STUDENT_CODE_COHORT);
        return "K" + cohortSequence;
    }
}
