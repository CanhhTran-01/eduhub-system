package com.eduhub.people.api.controller;

import com.eduhub.people.api.dto.request.CreateStudentRequest;
import com.eduhub.people.api.dto.request.StudentSearchRequest;
import com.eduhub.people.api.dto.request.UpdateStudentProfileRequest;
import com.eduhub.people.api.dto.response.CreateStudentResponse;
import com.eduhub.people.api.dto.response.StudentResponse;
import com.eduhub.people.application.service.StudentAdminUpdateService;
import com.eduhub.people.application.service.StudentApplicationService;
import com.eduhub.people.application.service.StudentCreationService;
import com.eduhub.shared.common.ApiResponse;
import com.eduhub.shared.common.ApiResponseFactory;
import com.eduhub.shared.common.PageResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/students")
@RequiredArgsConstructor
public class AdminStudentController {
    private final ApiResponseFactory apiResponseFactory;
    private final StudentApplicationService studentApplicationService;
    private final StudentAdminUpdateService studentAdminUpdateService;
    private final StudentCreationService studentCreationService;

    @GetMapping
    public ApiResponse<PageResponse<StudentResponse>> search(@Valid StudentSearchRequest request) {
        PageResponse<StudentResponse> students = studentApplicationService.search(request);
        return apiResponseFactory
                .<PageResponse<StudentResponse>>builder()
                .success(true)
                .message(students.getContent().isEmpty() ? "Không tìm thấy kết quả" : null)
                .data(students)
                .build();
    }

    @GetMapping("/{id}")
    public ApiResponse<StudentResponse> findById(@PathVariable Long id) {
        return apiResponseFactory.success(studentApplicationService.requireStudentProfile(id));
    }

    @PostMapping
    public ApiResponse<CreateStudentResponse> create(
            @Valid @RequestBody CreateStudentRequest request, @AuthenticationPrincipal Jwt authenticatedJwt) {
        return apiResponseFactory.success(studentCreationService.createStudent(authenticatedJwt, request));
    }

    @PutMapping("/{id}")
    public ApiResponse<StudentResponse> update(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStudentProfileRequest request,
            @AuthenticationPrincipal Jwt authenticatedJwt) {

        return apiResponseFactory.success(
                studentAdminUpdateService.updateStudentProfile(authenticatedJwt, id, request));
    }
}
