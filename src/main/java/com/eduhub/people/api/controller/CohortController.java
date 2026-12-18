package com.eduhub.people.api.controller;

import com.eduhub.people.api.dto.request.CreateCohortRequest;
import com.eduhub.people.api.dto.request.UpdateCohortEndYearRequest;
import com.eduhub.people.api.dto.response.CohortResponse;
import com.eduhub.people.application.service.CohortApplicationService;
import com.eduhub.shared.common.ApiResponse;
import com.eduhub.shared.common.ApiResponseFactory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/cohorts")
@RequiredArgsConstructor
public class CohortController {
    private final ApiResponseFactory apiResponseFactory;
    private final CohortApplicationService cohortApplicationService;

    @GetMapping
    public ApiResponse<List<CohortResponse>> findCohorts() {
        return apiResponseFactory.success(cohortApplicationService.findCohorts());
    }

    @PostMapping
    public ResponseEntity<ApiResponse<CohortResponse>> createCohort(
            @AuthenticationPrincipal Jwt principal, @Valid @RequestBody CreateCohortRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(apiResponseFactory.success(cohortApplicationService.createCohort(principal, request)));
    }

    @PatchMapping("/{cohortId}")
    public ApiResponse<CohortResponse> updateCohortEndYear(
            @AuthenticationPrincipal Jwt principal,
            @PathVariable("cohortId") @Positive(message = "ID khóa phải là số dương") long cohortId,
            @Valid @RequestBody UpdateCohortEndYearRequest request) {
        return apiResponseFactory.success(cohortApplicationService.updateCohortEndYear(principal, cohortId, request));
    }
}
