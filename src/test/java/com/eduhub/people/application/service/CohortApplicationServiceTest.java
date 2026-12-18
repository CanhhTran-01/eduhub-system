package com.eduhub.people.application.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.eduhub.identity.api.dto.response.UserInfoResponse;
import com.eduhub.identity.application.exception.IdentityAuthenticationException;
import com.eduhub.identity.application.facade.IdentityFacade;
import com.eduhub.people.api.dto.request.CreateCohortRequest;
import com.eduhub.people.api.dto.request.UpdateCohortEndYearRequest;
import com.eduhub.people.application.exception.CohortException;
import com.eduhub.people.application.validation.PeopleRequestValidator;
import com.eduhub.people.domain.model.Cohort;
import com.eduhub.people.domain.repository.AdministrativeClassRepository;
import com.eduhub.people.domain.repository.CohortRepository;
import com.eduhub.shared.config.TimeConfig;
import com.eduhub.shared.exception.ErrorCode;
import jakarta.validation.Validation;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.security.oauth2.jwt.Jwt;

class CohortApplicationServiceTest {
    private static final PeopleRequestValidator REQUEST_VALIDATOR =
            new PeopleRequestValidator(Validation.buildDefaultValidatorFactory().getValidator());
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-31T17:00:00Z"), TimeConfig.APPLICATION_ZONE);

    private final CohortRepository cohortRepository = mock(CohortRepository.class);
    private final AdministrativeClassRepository administrativeClassRepository =
            mock(AdministrativeClassRepository.class);
    private final IdentityFacade identityFacade = mock(IdentityFacade.class);
    private final CohortApplicationService cohortApplicationService = new CohortApplicationService(
            cohortRepository, administrativeClassRepository, identityFacade, REQUEST_VALIDATOR, CLOCK);
    private final Jwt authenticatedJwt = Jwt.withTokenValue("test-token")
            .header("alg", "HS256")
            .subject("academic-user")
            .claim("token_use", "ACCESS")
            .build();

    @BeforeEach
    void setup() {
        when(identityFacade.requireCurrentUser(authenticatedJwt))
                .thenReturn(UserInfoResponse.builder().id(7L).build());
    }

    @Test
    void allocatesTheNextHistoricalSequenceAfterLockingAndRecordsTheActor() {
        when(cohortRepository.findLastIssuedCodeSequence()).thenReturn(8);
        when(cohortRepository.saveAndFlush(any(Cohort.class))).thenAnswer(invocation -> {
            Cohort cohort = invocation.getArgument(0);
            cohort.setId(42L);
            return cohort;
        });

        var response = cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031));

        assertThat(response.id()).isEqualTo(42L);
        assertThat(response.cohortCode()).isEqualTo("K9");
        assertThat(response.startYear()).isEqualTo(2027);
        assertThat(response.endYear()).isEqualTo(2031);
        var cohortCaptor = ArgumentCaptor.forClass(Cohort.class);
        // Chỉ kiểm tra thứ tự điều phối; unit test không chứng minh khóa hoặc tính nguyên tử của database thật.
        var creationOrder = inOrder(identityFacade, cohortRepository);
        creationOrder.verify(identityFacade).requireCurrentUser(authenticatedJwt);
        creationOrder.verify(cohortRepository).lockForCohortCreation();
        creationOrder.verify(cohortRepository).existsByStartYear(2027);
        creationOrder.verify(cohortRepository).findLastIssuedCodeSequence();
        creationOrder.verify(cohortRepository).existsByNormalizedCohortCode("K9");
        creationOrder.verify(cohortRepository).saveAndFlush(cohortCaptor.capture());
        Cohort createdCohort = cohortCaptor.getValue();
        assertThat(createdCohort.getCodeSequence()).isEqualTo(9);
        assertThat(createdCohort.getCreatedBy()).isEqualTo("7");
        assertThat(createdCohort.getUpdatedBy()).isEqualTo("7");
        assertThat(createdCohort.isDeleted()).isFalse();
    }

    @Test
    void startsAtK1OnTheFirstInstantOfTheNewYearInVietnam() {
        when(cohortRepository.saveAndFlush(any(Cohort.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var response = cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2030));

        assertThat(response.cohortCode()).isEqualTo("K1");
    }

    @ParameterizedTest
    @ValueSource(ints = {2026, 2028})
    void rejectsOtherStartYearsBeforeAllocatingACode(int startYear) {
        assertThatThrownBy(() ->
                        cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(startYear, 2031)))
                .isInstanceOfSatisfying(CohortException.class, exception -> {
                    assertThat(exception.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                    assertThat(exception.getField()).isEqualTo("startYear");
                    assertThat(exception.getFieldMessage()).contains("2027");
                });
        verify(cohortRepository).lockForCohortCreation();
        verifyNoMoreInteractions(cohortRepository);
    }

    @Test
    void rejectsAnExistingStartYearBeforeAllocatingACode() {
        when(cohortRepository.existsByStartYear(2027)).thenReturn(true);

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isInstanceOfSatisfying(CohortException.class, exception -> {
                    assertThat(exception.getErrorCode()).isEqualTo(ErrorCode.COHORT_ALREADY_EXISTS);
                    assertThat(exception.getField()).isEqualTo("startYear");
                });
        verify(cohortRepository, never()).findLastIssuedCodeSequence();
        verify(cohortRepository, never()).saveAndFlush(any());
    }

    @Test
    void keepsTheSequenceLimitEvenWhenTheLastIssuedCohortIsHistorical() {
        when(cohortRepository.findLastIssuedCodeSequence()).thenReturn(99);

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isInstanceOfSatisfying(CohortException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.COHORT_CODE_SEQUENCE_EXCEEDED));
        verify(cohortRepository, never()).existsByNormalizedCohortCode(anyString());
        verify(cohortRepository, never()).saveAndFlush(any());
    }

    @Test
    void refusesToOverwriteALegacyCodeWhoseSequenceNeedsReconciliation() {
        when(cohortRepository.findLastIssuedCodeSequence()).thenReturn(8);
        when(cohortRepository.existsByNormalizedCohortCode("K9")).thenReturn(true);

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isInstanceOfSatisfying(CohortException.class, exception -> {
                    assertThat(exception.getErrorCode()).isEqualTo(ErrorCode.COHORT_ALREADY_EXISTS);
                    assertThat(exception.getField()).isEqualTo("cohortCode");
                });
        verify(cohortRepository, never()).saveAndFlush(any());
    }

    @Test
    void validatesTheDateRangeWhenCalledWithoutControllerValidation() {
        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2027)))
                .isInstanceOfSatisfying(CohortException.class, exception -> assertThat(exception.getField())
                        .isEqualTo("endYear"));
        assertThatThrownBy(() -> cohortApplicationService.createCohort(authenticatedJwt, null))
                .isInstanceOf(CohortException.class);
        verifyNoInteractions(cohortRepository);
    }

    @Test
    void doesNotCreateACohortForAnInactiveAccountOrInvalidSession() {
        var authenticationException = new IdentityAuthenticationException(ErrorCode.UNAUTHENTICATED);
        when(identityFacade.requireCurrentUser(authenticatedJwt)).thenThrow(authenticationException);

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isSameAs(authenticationException);
        verifyNoInteractions(cohortRepository);
    }

    @Test
    void propagatesAFailedLockWithoutAttemptingToAllocateOrSave() {
        var databaseException = new DataAccessResourceFailureException("Không thể khóa bảng khóa tuyển sinh");
        doThrow(databaseException).when(cohortRepository).lockForCohortCreation();

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isSameAs(databaseException);
        verify(cohortRepository, never()).findLastIssuedCodeSequence();
        verify(cohortRepository, never()).saveAndFlush(any());
    }

    @Test
    void propagatesSaveFailuresWithoutReturningASuccessResponse() {
        var databaseException = new DataAccessResourceFailureException("Không thể lưu khóa tuyển sinh");
        when(cohortRepository.saveAndFlush(any(Cohort.class))).thenThrow(databaseException);

        assertThatThrownBy(
                        () -> cohortApplicationService.createCohort(authenticatedJwt, createCohortRequest(2027, 2031)))
                .isSameAs(databaseException);
    }

    @Test
    void updatesOnlyTheEndYearAndActorOfAnEarlierCohortWithoutClasses() {
        var cohort = existingCohort(2025, 2029);
        when(cohortRepository.findForUpdate(42L)).thenReturn(Optional.of(cohort));

        var response = cohortApplicationService.updateCohortEndYear(authenticatedJwt, 42L, updateEndYearRequest(2030));

        assertThat(response.id()).isEqualTo(42L);
        assertThat(response.cohortCode()).isEqualTo("K8");
        assertThat(response.startYear()).isEqualTo(2025);
        assertThat(response.endYear()).isEqualTo(2030);
        assertThat(cohort.getCodeSequence()).isEqualTo(8);
        assertThat(cohort.getCreatedBy()).isEqualTo("3");
        assertThat(cohort.getUpdatedBy()).isEqualTo("7");
        var updateOrder = inOrder(identityFacade, cohortRepository, administrativeClassRepository);
        updateOrder.verify(identityFacade).requireCurrentUser(authenticatedJwt);
        updateOrder.verify(cohortRepository).findForUpdate(42L);
        updateOrder.verify(administrativeClassRepository).existsByCohort_Id(42L);
        updateOrder.verifyNoMoreInteractions();
    }

    @Test
    void rejectsAnEndYearUpdateWhenTheCohortHasClassHistory() {
        var cohort = existingCohort(2025, 2029);
        when(cohortRepository.findForUpdate(42L)).thenReturn(Optional.of(cohort));
        when(administrativeClassRepository.existsByCohort_Id(42L)).thenReturn(true);

        assertThatThrownBy(() ->
                        cohortApplicationService.updateCohortEndYear(authenticatedJwt, 42L, updateEndYearRequest(2030)))
                .isInstanceOfSatisfying(CohortException.class, exception -> assertThat(exception.getErrorCode())
                        .isEqualTo(ErrorCode.COHORT_END_YEAR_LOCKED_BY_CLASSES));
        assertThat(cohort.getEndYear()).isEqualTo(2029);
        assertThat(cohort.getUpdatedBy()).isEqualTo("3");
    }

    @ParameterizedTest
    @CsvSource(
            value = {"2025,2025,endYear", "2025,2024,endYear", "NULL,2030,startYear"},
            nullValues = "NULL")
    void rejectsAnEndYearThatDoesNotFitTheStoredStartYear(Integer startYear, int endYear, String field) {
        var cohort = existingCohort(startYear, startYear == null ? null : 2029);
        when(cohortRepository.findForUpdate(42L)).thenReturn(Optional.of(cohort));

        assertThatThrownBy(() -> cohortApplicationService.updateCohortEndYear(
                        authenticatedJwt, 42L, updateEndYearRequest(endYear)))
                .isInstanceOfSatisfying(CohortException.class, exception -> {
                    assertThat(exception.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                    assertThat(exception.getField()).isEqualTo(field);
                });
        assertThat(cohort.getEndYear()).isEqualTo(startYear == null ? null : 2029);
    }

    @Test
    void repeatingAnAllowedUpdateDoesNotRewriteTheActor() {
        var cohort = existingCohort(2025, 2029);
        when(cohortRepository.findForUpdate(42L)).thenReturn(Optional.of(cohort));

        var response = cohortApplicationService.updateCohortEndYear(authenticatedJwt, 42L, updateEndYearRequest(2029));

        assertThat(response.endYear()).isEqualTo(2029);
        assertThat(cohort.getUpdatedBy()).isEqualTo("3");
    }

    private Cohort existingCohort(Integer startYear, Integer endYear) {
        var cohort = new Cohort();
        cohort.setId(42L);
        cohort.setCohortCode("K8");
        cohort.setCodeSequence(8);
        cohort.setStartYear(startYear);
        cohort.setEndYear(endYear);
        cohort.setCreatedBy("3");
        cohort.setUpdatedBy("3");
        return cohort;
    }

    private UpdateCohortEndYearRequest updateEndYearRequest(int endYear) {
        var request = new UpdateCohortEndYearRequest();
        request.setEndYear(endYear);
        return request;
    }

    private CreateCohortRequest createCohortRequest(int startYear, int endYear) {
        var request = new CreateCohortRequest();
        request.setStartYear(startYear);
        request.setEndYear(endYear);
        return request;
    }

    @ParameterizedTest
    @CsvSource({"2026,2030", "2027,2031", "1,2", "9998,9999", "2026,2027"})
    void acceptsValidYearsWithoutImposingAFixedStudyDuration(int startYear, int endYear) {
        assertThatCode(() -> validateCohortYears(startYear, endYear)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @CsvSource({
        "0,2030,startYear",
        "9999,10000,startYear",
        "2026,1,endYear",
        "2026,10000,endYear",
        "2026,2026,endYear",
        "2026,2025,endYear"
    })
    void rejectsYearsOutsideTheStorageRangeOrReversedYears(int startYear, int endYear, String expectedField) {
        assertThatThrownBy(() -> validateCohortYears(startYear, endYear))
                .isInstanceOfSatisfying(CohortException.class, exception -> assertThat(exception.getField())
                        .isEqualTo(expectedField));
    }

    @Test
    void requiresBothYearsForNewCohorts() {
        assertThatThrownBy(() -> validateCohortYears(null, 2030)).isInstanceOf(CohortException.class);
        assertThatThrownBy(() -> validateCohortYears(2026, null)).isInstanceOf(CohortException.class);
    }

    private void validateCohortYears(Integer startYear, Integer endYear) {
        var request = new CreateCohortRequest();
        request.setStartYear(startYear);
        request.setEndYear(endYear);
        REQUEST_VALIDATOR.validateCohortCreationRequest(request);
    }
}
