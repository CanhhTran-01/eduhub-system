package com.eduhub.identity.infrastructure.config;

import com.eduhub.identity.application.exception.IdentityConfigurationException;
import com.eduhub.identity.domain.enums.AccessTokenPurpose;
import com.eduhub.identity.domain.enums.RoleName;
import com.eduhub.identity.domain.policy.PasswordPolicy;
import com.eduhub.identity.infrastructure.security.CustomAccessDeniedHandler;
import com.eduhub.identity.infrastructure.security.CustomAuthenticationEntryPoint;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.stream.Stream;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.access.intercept.RequestMatcherDelegatingAuthorizationManager;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

@Configuration
@EnableWebSecurity
public class SecurityConfig {
    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            CustomAuthenticationEntryPoint authenticationEntryPoint,
            CustomAccessDeniedHandler accessDeniedHandler,
            JwtDecoder jwtDecoder,
            JwtAuthenticationConverter authenticationConverter,
            AuthorizationManager<RequestAuthorizationContext> applicationApiAuthorizationManager) {

        return http.headers(headers -> headers.frameOptions(HeadersConfigurer.FrameOptionsConfig::sameOrigin))
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler)
                        .jwt(jwt -> jwt.decoder(jwtDecoder).jwtAuthenticationConverter(authenticationConverter)))

                // Ghi chú từ giai đoạn thử API trước khi bật ma trận quyền.
                // phải đăng nhập trước để test API nghiệp vụ, hiện chưa phân quyền theo role
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers(HttpMethod.OPTIONS, "/**")
                        .permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login", "/api/v1/auth/refresh")
                        .permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/change-password", "/api/v1/auth/logout")
                        .authenticated()
                        .requestMatchers("/api/v1/**")
                        .access(applicationApiAuthorizationManager)
                        .anyRequest()
                        .permitAll()) // phía dưới cùng không ghi đè rule đã khớp
                .build();
    }

    @Bean
    AuthorizationManager<RequestAuthorizationContext> applicationApiAuthorizationManager() {
        var apiRoleRules = apiRoleRules();
        return (authentication, context) -> {
            var authenticated = authentication.get();
            if (!(authenticated instanceof JwtAuthenticationToken jwtAuthentication)
                    || !jwtAuthentication.isAuthenticated()
                    || !AccessTokenPurpose.ACCESS
                            .name()
                            .equals(jwtAuthentication.getToken().getClaim(AccessTokenPurpose.CLAIM_NAME))) {
                return new AuthorizationDecision(false);
            }
            return apiRoleRules.authorize(() -> jwtAuthentication, context.getRequest());
        };
    }

    private RequestMatcherDelegatingAuthorizationManager apiRoleRules() {
        var apiPath = PathPatternRequestMatcher.withDefaults().basePath("/api/v1");
        String systemAdministrator = RoleName.SYSTEM_ADMIN.name();
        String academicAdministrator = RoleName.ACADEMIC_ADMIN.name();
        String lecturer = RoleName.LECTURER.name();
        String student = RoleName.STUDENT.name();

        // Các đường cá nhân, lớp được phân công và danh mục đọc chung phải khớp trước nhóm quản trị.
        return RequestMatcherDelegatingAuthorizationManager.builder()
                .requestMatchers(apiPath.matcher("/admin/users/**"), apiPath.matcher("/admin/system-configs/**"))
                .hasRole(systemAdministrator)
                .requestMatchers(
                        apiPath.matcher("/students/me/**"),
                        apiPath.matcher("/ai/chat/**"),
                        apiPath.matcher("/ai/chat-requests/**"),
                        apiPath.matcher("/ai/sessions/**"),
                        apiPath.matcher("/ai/what-if/**"))
                .hasRole(student)
                .requestMatchers(
                        apiPath.matcher("/lecturers/me/semesters/{semesterId}/timetable"),
                        apiPath.matcher("/module-classes/{moduleClassId}/process-scores/**"))
                .hasRole(lecturer)
                .requestMatchers(
                        apiPath.matcher("/semesters/{semesterId}/module-classes/export-options"),
                        apiPath.matcher("/module-classes/{moduleClassId}/roster"),
                        apiPath.matcher("/module-classes/{moduleClassId}/students/export"))
                .hasAnyRole(academicAdministrator, lecturer)
                .requestMatchers(readOnlyApiPaths(
                        apiPath,
                        "/faculties",
                        "/majors",
                        "/training-types",
                        "/cohorts",
                        "/semesters",
                        "/semesters/{id}"))
                .hasAnyRole(systemAdministrator, academicAdministrator, lecturer, student)
                .requestMatchers(
                        apiPath.matcher("/students/**"),
                        apiPath.matcher("/lecturers/**"),
                        apiPath.matcher("/cohorts/**"),
                        apiPath.matcher("/subjects/**"),
                        apiPath.matcher("/student-admissions/**"),
                        apiPath.matcher("/rooms/**"),
                        apiPath.matcher("/semesters/**"),
                        apiPath.matcher("/module-classes/**"),
                        apiPath.matcher("/timetable-plans/**"),
                        apiPath.matcher("/course-grades"),
                        apiPath.matcher("/enrollments/{enrollmentId}/course-grade"),
                        apiPath.matcher("/ai/documents/**"))
                .hasRole(academicAdministrator)
                .anyRequest()
                .denyAll()
                .build();
    }

    private RequestMatcher[] readOnlyApiPaths(PathPatternRequestMatcher.Builder apiPath, String... paths) {
        // Spring MVC dùng GET cho cả HEAD, nên hai phương thức phải có cùng quyền đọc.
        return Arrays.stream(paths)
                .flatMap(path ->
                        Stream.of(apiPath.matcher(HttpMethod.GET, path), apiPath.matcher(HttpMethod.HEAD, path)))
                .toArray(RequestMatcher[]::new);
    }

    @Bean
    PasswordPolicy passwordPolicy() {
        return new PasswordPolicy();
    }

    @Bean
    JwtGrantedAuthoritiesConverter jwtGrantedAuthoritiesConverter() {
        JwtGrantedAuthoritiesConverter authoritiesConverter = new JwtGrantedAuthoritiesConverter();
        authoritiesConverter.setAuthoritiesClaimName("role");
        authoritiesConverter.setAuthorityPrefix("ROLE_");
        return authoritiesConverter;
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter(JwtGrantedAuthoritiesConverter authoritiesConverter) {
        JwtAuthenticationConverter authenticationConverter = new JwtAuthenticationConverter();
        authenticationConverter.setJwtGrantedAuthoritiesConverter(authoritiesConverter);
        return authenticationConverter;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(
            UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        return new ProviderManager(provider);
    }

    @Bean
    SecretKey jwtSigningKey(@Value("${jwt.secret}") String encodedSigningKey) {
        byte[] signingKey;
        try {
            signingKey = Base64.getDecoder().decode(encodedSigningKey);
        } catch (IllegalArgumentException exception) {
            throw new IdentityConfigurationException("JWT_SECRET phải có định dạng Base64 hợp lệ", exception);
        }
        if (signingKey.length < 32) {
            throw new IdentityConfigurationException(
                    "JWT_SECRET phải chứa ít nhất 32 byte ngẫu nhiên được mã hóa Base64");
        }
        return new SecretKeySpec(signingKey, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtSigningKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(jwtSigningKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtSigningKey, Clock clock) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtSigningKey)
                .macAlgorithm(MacAlgorithm.HS256)
                .build();

        // Giữ thời điểm hết hạn nghiêm ngặt như token cũ, không thêm khoảng dung sai mặc định.
        JwtTimestampValidator timestampValidator = new JwtTimestampValidator(Duration.ZERO);
        timestampValidator.setClock(clock);
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(timestampValidator, token -> {
            if (token.getExpiresAt() == null
                    || token.getSubject() == null
                    || token.getSubject().isBlank()
                    || !(token.getClaim("uid") instanceof Number userId)
                    || userId.longValue() <= 0
                    || !(token.getClaim("sid") instanceof Number sessionId)
                    || sessionId.longValue() <= 0
                    || !"JWT".equals(token.getHeaders().get("typ"))
                    || (!AccessTokenPurpose.ACCESS.name().equals(token.getClaim(AccessTokenPurpose.CLAIM_NAME))
                            && !AccessTokenPurpose.PASSWORD_CHANGE
                                    .name()
                                    .equals(token.getClaim(AccessTokenPurpose.CLAIM_NAME)))) {
                return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
            }

            if (!token.getExpiresAt().isAfter(clock.instant())) {
                return OAuth2TokenValidatorResult.failure(
                        new OAuth2Error(CustomAuthenticationEntryPoint.ACCESS_TOKEN_EXPIRED));
            }

            return OAuth2TokenValidatorResult.success();
        }));

        return decoder;
    }
}
