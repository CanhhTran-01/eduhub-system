package com.eduhub.identity.infrastructure.config;

import static org.assertj.core.api.Assertions.*;

import com.eduhub.identity.application.service.TokenService;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.identity.domain.enums.RoleName;
import com.eduhub.identity.domain.model.Role;
import com.eduhub.identity.domain.model.User;
import com.eduhub.shared.config.TimeConfig;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

/** Kiểm tra bean thuần Java, không khởi động Spring context hoặc kết nối database. */
class SecurityConfigTest {

    private static final Clock CLOCK = Clock.fixed(
            Instant.parse("2026-11-18T17:30:00Z"),
            new TimeConfig().applicationClock().getZone());
    private final SecurityConfig configuration = new SecurityConfig();
    private final JwtEncoder encoder = configuration.jwtEncoder(configuration.jwtSigningKey(signingKey()));
    private final JwtDecoder decoder = configuration.jwtDecoder(configuration.jwtSigningKey(signingKey()), CLOCK);

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void authenticatesHs256AndAuthorizesOnlyOrdinaryJwtForBusinessApis(boolean firstLogin) {
        User account = account(firstLogin);
        Instant issuedAt = CLOCK.instant();
        String encoded =
                new TokenService(encoder).generateAccessToken(account, 9L, issuedAt, issuedAt.plusSeconds(900));
        Jwt decoded = decoder.decode(encoded);
        var authentication = configuration
                .jwtAuthenticationConverter(configuration.jwtGrantedAuthoritiesConverter())
                .convert(decoded);
        var decision = configuration
                .applicationApiAuthorizationManager()
                .authorize(
                        () -> authentication,
                        new RequestAuthorizationContext(new MockHttpServletRequest("GET", "/api/v1/students/me")));
        assertThat(decision.isGranted()).isEqualTo(!firstLogin);
    }

    @ParameterizedTest
    @CsvSource({
        "GET, /admin/users, SYSTEM_ADMIN",
        "POST, /admin/users/7/lock, SYSTEM_ADMIN",
        "POST, /admin/users/7/reset-password, SYSTEM_ADMIN",
        "PATCH, /admin/system-configs, SYSTEM_ADMIN",
        "GET, /students, ACADEMIC_ADMIN",
        "PUT, /students/7, ACADEMIC_ADMIN",
        "POST, /lecturers, ACADEMIC_ADMIN",
        "POST, /student-admissions/plans/import, ACADEMIC_ADMIN",
        "GET, /student-admissions/plans/9/notifications/details, ACADEMIC_ADMIN",
        "GET, /subjects/7, ACADEMIC_ADMIN",
        "PATCH, /cohorts/7, ACADEMIC_ADMIN",
        "GET, /rooms, ACADEMIC_ADMIN",
        "PUT, /semesters/7, ACADEMIC_ADMIN",
        "POST, /semesters/7/timetable-plans, ACADEMIC_ADMIN",
        "GET, /semesters/7/timetable, ACADEMIC_ADMIN",
        "GET, /semesters/7/weekly-timetable, ACADEMIC_ADMIN",
        "POST, /semesters/7/module-classes/publish, ACADEMIC_ADMIN",
        "GET, /module-classes/7, ACADEMIC_ADMIN",
        "GET, /module-classes/7/course-grades/template, ACADEMIC_ADMIN",
        "PATCH, /enrollments/7/course-grade, ACADEMIC_ADMIN",
        "GET, /ai/documents/7, ACADEMIC_ADMIN",
        "GET, /lecturers/me/semesters/7/timetable, LECTURER",
        "PATCH, /module-classes/7/process-scores, LECTURER",
        "POST, /module-classes/7/process-scores/import, LECTURER",
        "GET, /semesters/7/module-classes/export-options, ACADEMIC_ADMIN LECTURER",
        "GET, /module-classes/7/roster, ACADEMIC_ADMIN LECTURER",
        "POST, /module-classes/7/students/export, ACADEMIC_ADMIN LECTURER",
        "PATCH, /students/me, STUDENT",
        "GET, /students/me/curriculum, STUDENT",
        "GET, /students/me/academic/transcript, STUDENT",
        "POST, /students/me/enrollments/7/drop, STUDENT",
        "GET, /ai/chat/config, STUDENT",
        "POST, /ai/chat-requests/7/cancel, STUDENT",
        "PATCH, /ai/sessions/7/title, STUDENT",
        "POST, /ai/what-if/analyze/stream, STUDENT",
        "GET, /cohorts, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "GET, /faculties, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "GET, /majors, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "GET, /training-types, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "GET, /semesters, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "HEAD, /semesters/7, SYSTEM_ADMIN ACADEMIC_ADMIN LECTURER STUDENT",
        "GET, /unconfigured, NONE"
    })
    void enforcesAllowedRolesForBusinessApi(String method, String path, String allowedRoleNames) {
        var request = new MockHttpServletRequest(method, "/edu/api/v1" + path);
        request.setContextPath("/edu");
        var context = new RequestAuthorizationContext(request);
        var apiAuthorization = configuration.applicationApiAuthorizationManager();
        var authenticationConverter =
                configuration.jwtAuthenticationConverter(configuration.jwtGrantedAuthoritiesConverter());
        Set<String> allowedRoles = Set.of(allowedRoleNames.split(" "));

        for (RoleName role : RoleName.values()) {
            Jwt principal = Jwt.withTokenValue("unit-token")
                    .header("alg", "HS256")
                    .subject("unit-user")
                    .claim(AccessTokenPurpose.CLAIM_NAME, AccessTokenPurpose.ACCESS.name())
                    .claim("role", role.name())
                    .build();
            var authentication = authenticationConverter.convert(principal);
            assertThat(apiAuthorization.authorize(() -> authentication, context).isGranted())
                    .as("%s %s với role %s", method, path, role)
                    .isEqualTo(allowedRoles.contains(role.name()));
        }
    }

    @Test
    void droppingTheBearerHeaderCannotBypassTheBusinessApiGate() {
        var anonymous = new AnonymousAuthenticationToken(
                "test", "anonymousUser", List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS")));
        var decision = configuration
                .applicationApiAuthorizationManager()
                .authorize(
                        () -> anonymous,
                        new RequestAuthorizationContext(new MockHttpServletRequest("GET", "/api/v1/students")));
        assertThat(decision.isGranted()).isFalse();
    }

    @Test
    void accessTokenRemainsAcceptedAfterPasswordStateChangesUntilExpiry() {
        User account = account(false);
        Instant issuedAt = CLOCK.instant();
        String encoded =
                new TokenService(encoder).generateAccessToken(account, 9L, issuedAt, issuedAt.plusSeconds(900));
        account.setFirstLogin(true);
        account.setPasswordHash("changed-password-hash");
        assertThat(decoder.decode(encoded).getClaimAsString(AccessTokenPurpose.CLAIM_NAME))
                .isEqualTo("ACCESS");
    }

    @Test
    void rejectsMissingOrUnknownPurposeAndExpiredJwt() {
        assertThatThrownBy(() -> decoder.decode(sign(null, CLOCK.instant().plusSeconds(900))))
                .isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> decoder.decode(sign("UNKNOWN", CLOCK.instant().plusSeconds(900))))
                .isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> decoder.decode(sign("ACCESS", CLOCK.instant().minusSeconds(1))))
                .isInstanceOf(JwtException.class);
    }

    @ParameterizedTest
    @CsvSource({"-1, false", "0, false", "1, true"})
    void validatesExactExpiryAgainstSharedClock(long secondsUntilExpiry, boolean valid) {
        String token = sign("ACCESS", CLOCK.instant().plusSeconds(secondsUntilExpiry));

        if (valid) {
            assertThat(decoder.decode(token).getExpiresAt())
                    .isEqualTo(CLOCK.instant().plusSeconds(secondsUntilExpiry));
        } else {
            assertThatThrownBy(() -> decoder.decode(token))
                    .isInstanceOfSatisfying(JwtValidationException.class, exception -> assertThat(exception.getErrors())
                            .anySatisfy(
                                    error -> assertThat(error.getErrorCode()).isEqualTo("access_token_expired")));
        }
    }

    @ParameterizedTest
    @CsvSource({"-1, true", "0, true", "1, false"})
    void timestampValidatorUsesSharedClockForNotBeforeClaim(long secondsUntilValid, boolean valid) {
        var claims = JwtClaimsSet.builder()
                .subject("student")
                .claim("uid", 7L)
                .claim("sid", 9L)
                .claim(AccessTokenPurpose.CLAIM_NAME, "ACCESS")
                .issuedAt(CLOCK.instant())
                .notBefore(CLOCK.instant().plusSeconds(secondsUntilValid))
                .expiresAt(CLOCK.instant().plusSeconds(900))
                .build();
        String token = encoder.encode(JwtEncoderParameters.from(
                        JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims))
                .getTokenValue();

        if (valid) {
            assertThat(decoder.decode(token).getNotBefore())
                    .isEqualTo(CLOCK.instant().plusSeconds(secondsUntilValid));
        } else {
            assertThatThrownBy(() -> decoder.decode(token)).isInstanceOf(JwtValidationException.class);
        }
    }

    @Test
    void rejectsTokensSignedWithAnotherKey() {
        String otherSigningKey = Base64.getEncoder()
                .encodeToString(
                        "another-unit-test-signing-key-32bytes".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        JwtEncoder otherEncoder = configuration.jwtEncoder(configuration.jwtSigningKey(otherSigningKey));
        Instant issuedAt = CLOCK.instant();
        String encoded = new TokenService(otherEncoder)
                .generateAccessToken(account(false), 9L, issuedAt, issuedAt.plusSeconds(900));
        assertThatThrownBy(() -> decoder.decode(encoded)).isInstanceOf(JwtException.class);
    }

    private String sign(String purpose, Instant expiresAt) {
        var claims = JwtClaimsSet.builder()
                .subject("student")
                .claim("uid", 7L)
                .claim("sid", 9L)
                .issuedAt(CLOCK.instant().minusSeconds(60))
                .expiresAt(expiresAt);
        if (purpose != null) claims.claim(AccessTokenPurpose.CLAIM_NAME, purpose);
        return encoder.encode(JwtEncoderParameters.from(
                        JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build()))
                .getTokenValue();
    }

    private User account(boolean firstLogin) {
        User account = new User();
        account.setId(7L);
        account.setUsername("student");
        account.setFirstLogin(firstLogin);
        Role role = new Role();
        role.setRoleName("STUDENT");
        account.setRole(role);
        return account;
    }

    private String signingKey() {
        return Base64.getEncoder().encodeToString(new byte[32]);
    }
}
