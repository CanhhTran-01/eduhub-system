package com.eduhub.people.api.dto.request;

import com.eduhub.people.application.exception.CohortException;
import com.eduhub.shared.exception.ErrorCode;
import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.annotation.JsonAutoDetect;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;

/** Chỉ nhận năm kết thúc để giữ nguyên danh tính và năm bắt đầu của khóa đã tạo. */
@Getter
@JsonAutoDetect(isGetterVisibility = JsonAutoDetect.Visibility.NONE)
public class UpdateCohortEndYearRequest {
    @NotNull(message = "Năm kết thúc không được để trống")
    @Min(value = 2, message = "Năm kết thúc phải từ 2 đến 9999")
    @Max(value = 9999, message = "Năm kết thúc phải từ 2 đến 9999")
    private Integer endYear;

    // Giữ cùng quy tắc đọc số nguyên JSON với API tạo khóa.
    public void setEndYear(Object suppliedYear) {
        if (suppliedYear != null && !(suppliedYear instanceof Integer))
            throw new CohortException(ErrorCode.VALIDATION_ERROR, "endYear", "Năm phải là số nguyên JSON");
        endYear = (Integer) suppliedYear;
    }

    @JsonAnySetter
    public void rejectUnsupportedField(String field, Object ignoredFieldValue) {
        throw new CohortException(
                ErrorCode.VALIDATION_ERROR, field, "Trường không được phép khi sửa năm kết thúc: " + field);
    }
}
