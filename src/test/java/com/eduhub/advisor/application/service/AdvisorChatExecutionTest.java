package com.eduhub.advisor.application.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.academic.domain.enums.GpaGoalStatus;
import com.eduhub.advisor.api.dto.response.*;
import com.eduhub.advisor.api.dto.response.AdvisorEventResponse;
import com.eduhub.advisor.api.dto.response.AdvisorMessagePayloadResponse;
import com.eduhub.advisor.api.dto.response.ChatResponse;
import com.eduhub.advisor.application.service.AdvisorChatExecution.AdvisorExecutionStoppedException;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import com.eduhub.advisor.domain.enums.AdvisorRequestState;
import com.eduhub.advisor.infrastructure.adapter.AiTokenCounter;
import com.eduhub.advisor.infrastructure.config.AiAdvisorProperties;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import java.io.IOException;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

class AdvisorChatExecutionTest {
    AiAdvisorProperties properties = new AiAdvisorProperties();
    Clock clock = Clock.fixed(Instant.parse("2026-11-25T17:00:00Z"), ZoneId.of("Asia/Ho_Chi_Minh"));
    AiTokenCounter counter = mock(AiTokenCounter.class);
    List<String> eventNames = new ArrayList<>();
    List<AdvisorEventResponse> events = new ArrayList<>();

    AdvisorChatExecution execution() {
        var execution = new AdvisorChatExecution(
                UUID.randomUUID(),
                7L,
                Jwt.withTokenValue("test")
                        .header("alg", "HS256")
                        .subject("student")
                        .build(),
                "Học vụ?",
                new ChatHistoryService.ConversationContext(null, null, List.of()),
                "qwen3:8b",
                false,
                properties,
                counter,
                clock);
        execution.connect(
                (name, event) -> {
                    eventNames.add(name);
                    events.add(event);
                },
                () -> {});
        return execution;
    }

    @Test
    void cancellationPreventsLateToolResultsAndHistoryCommitAndHasOnlyOneTerminal() {
        var execution = execution();
        execution.startTool("t1", "getAcademicProfile", "{}", "Đang đọc");
        execution.cancel("USER_REQUEST");
        var saved = new AtomicBoolean();
        assertThatThrownBy(() -> execution.complete(() -> {
                    saved.set(true);
                    return null;
                }))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThatThrownBy(() -> execution.completeTool("t1", "getAcademicProfile"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        execution.fail(4605);
        execution.limit("DEADLINE");
        execution.heartbeat();
        assertThat(saved).isFalse();
        assertThat(execution.getStatus().state()).isEqualTo(AdvisorRequestState.CANCELLED);
        assertThat(eventNames).containsExactly("tool.started", "agent.cancelled");
        assertThat(events).extracting(AdvisorEventResponse::sequence).containsExactly(1L, 2L);
    }

    @Test
    void identicalToolBudgetStopsBeforeThirdToolStarts() {
        var execution = execution();
        execution.startTool("t1", "getAcademicProfile", "{}", "Đang đọc");
        execution.completeTool("t1", "getAcademicProfile");
        execution.startTool("t2", "getAcademicProfile", "{}", "Đang đọc");
        execution.completeTool("t2", "getAcademicProfile");
        assertThatThrownBy(() -> execution.startTool("t3", "getAcademicProfile", "{}", "Đang đọc"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().toolCalls()).isEqualTo(2);
        assertThat(eventNames)
                .containsExactly(
                        "tool.started", "tool.completed", "tool.started", "tool.completed", "agent.limit_reached");
    }

    @Test
    void tokenPreflightStopsBeforeModelCallIsCharged() {
        when(counter.countTokens("context")).thenReturn(properties.getMaximumContextTokens());
        var execution = execution();
        assertThatThrownBy(() -> execution.beforeModelCall("context"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().modelCalls()).isZero();
        assertThat(execution.getStatus().state()).isEqualTo(AdvisorRequestState.LIMIT_REACHED);
        assertThat(eventNames).containsExactly("agent.limit_reached");
    }

    @Test
    void modelBudgetIncludesLastResponseAndDoesNotAllowAnExtraCall() {
        properties.setMaximumModelCalls(2);
        var execution = execution();
        assertThat(execution.shouldOfferTools()).isTrue();
        execution.beforeModelCall("first");
        assertThat(execution.shouldOfferTools()).isFalse();
        execution.beforeModelCall("last");
        assertThatThrownBy(() -> execution.beforeModelCall("extra"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().modelCalls()).isEqualTo(2);
    }

    @Test
    void announcesSynthesisOnceForTheEntireToolRoundBeforeCallingTheModelAgain() {
        var execution = execution();
        execution.beforeModelCall("Câu hỏi");
        execution.startTool("profile", "getAcademicProfile", "{}", "Đang đọc hồ sơ");
        execution.completeTool("profile", "getAcademicProfile");
        execution.startTool("knowledge", "searchAcademicKnowledge", "Quy chế", "Đang tra quy chế");
        execution.completeTool("knowledge", "searchAcademicKnowledge");

        execution.beforeModelCall("Kết quả hồ sơ và quy chế");
        execution.beforeModelCall("Vòng tiếp theo không có kết quả tool mới");

        assertThat(eventNames)
                .containsExactly(
                        "tool.started", "tool.completed", "tool.started", "tool.completed", "agent.synthesizing");
        assertThat(events.getLast().data()).isEqualTo(Map.of("displayMessage", "Đang tổng hợp câu trả lời"));
    }

    @Test
    void totalTokenBudgetReservesOutputAcrossCallsBeforeAcceptingAnotherCall() {
        properties.setMaximumContextTokens(2000);
        properties.setMaximumTotalTokens(5000);
        var execution = execution();
        execution.beforeModelCall("first");
        execution.startTool("profile", "getAcademicProfile", "{}", "Đang đọc hồ sơ");
        execution.completeTool("profile", "getAcademicProfile");
        assertThatThrownBy(() -> execution.beforeModelCall("second"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().modelCalls()).isEqualTo(1);
        assertThat(execution.getStatus().reservedTokens()).isEqualTo(2512);
        assertThat(execution.getStatus().state()).isEqualTo(AdvisorRequestState.LIMIT_REACHED);
        assertThat(eventNames).containsExactly("tool.started", "tool.completed", "agent.limit_reached");
    }

    @Test
    void deadlineStopsBeforeStartingAnotherModelCall() {
        var advancingClock = mock(Clock.class);
        when(advancingClock.getZone()).thenReturn(clock.getZone());
        Instant startedAt = clock.instant();
        Instant deadline = startedAt.plus(properties.getExecutionTimeout());
        when(advancingClock.instant()).thenReturn(startedAt, deadline);
        var execution = new AdvisorChatExecution(
                UUID.randomUUID(),
                7L,
                execution().getPrincipal(),
                "GPA?",
                new ChatHistoryService.ConversationContext(null, null, List.of()),
                "qwen3:8b",
                false,
                properties,
                counter,
                advancingClock);
        execution.connect((name, event) -> eventNames.add(name), () -> {});
        assertThatThrownBy(() -> execution.beforeModelCall("context"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().modelCalls()).isZero();
        assertThat(execution.getStatus().stopReason()).isEqualTo("DEADLINE");
        assertThat(eventNames).containsExactly("agent.limit_reached");
    }

    @Test
    void toolBudgetCountsDifferentArgumentsAndFailureCodeRemainsAvailableInStatus() {
        properties.setMaximumToolCalls(2);
        var execution = execution();
        execution.startTool("t1", "searchAcademicKnowledge", "first query", "Đang tra cứu");
        execution.failTool("t1", "searchAcademicKnowledge", 4605);
        execution.startTool("t2", "searchAcademicKnowledge", "second query", "Đang tra cứu");
        assertThatThrownBy(() -> execution.startTool("t3", "getAcademicProfile", "{}", "Đang đọc"))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(execution.getStatus().toolCalls()).isEqualTo(2);
        assertThat(eventNames).endsWith("agent.limit_reached");
        var failed = execution();
        failed.fail(4605);
        assertThat(failed.getStatus().errorCode()).isEqualTo(4605);
    }

    @Test
    void failedConnectionCancelsWithoutSavingOrEmittingMoreEvents() {
        var execution = execution();
        var failingExecution = new AdvisorChatExecution(
                UUID.randomUUID(),
                7L,
                execution.getPrincipal(),
                "Học vụ?",
                execution.getConversation(),
                "qwen3:8b",
                false,
                properties,
                counter,
                clock);
        failingExecution.connect(
                (name, envelope) -> {
                    throw new IOException("Ngắt kết nối thử nghiệm");
                },
                () -> {});
        assertThatThrownBy(() -> failingExecution.publish("agent.started", Map.of()))
                .isInstanceOf(AdvisorExecutionStoppedException.class);
        assertThat(failingExecution.getStatus().state()).isEqualTo(AdvisorRequestState.CANCELLED);
    }

    @Test
    void completedTextKeepsUnicodeAndSessionIdAndIgnoresLateCancellation() {
        var execution = execution();
        String content = "Nội dung học vụ 🎓 ".repeat(60);
        execution.complete(() -> ChatResponse.builder()
                .sessionId("3")
                .messageId("11")
                .content(content)
                .citations(List.of())
                .build());
        execution.cancel("LATE_CANCEL");
        assertThat(execution.getStatus().state()).isEqualTo(AdvisorRequestState.COMPLETED);
        assertThat(events).allSatisfy(event -> assertThat(event.sessionId()).isEqualTo("3"));
        String delivered = events.stream()
                .filter(event -> event.data() instanceof Map<?, ?> payload && payload.containsKey("delta"))
                .map(event -> (String) ((Map<?, ?>) event.data()).get("delta"))
                .reduce("", String::concat);
        assertThat(delivered).isEqualTo(content);
        assertThat(eventNames.getLast()).isEqualTo("agent.completed");
    }

    @Test
    void historyDisplayUsesTheStreamedParagraphsAfterReplacementWithoutProgressLabels() {
        var execution = execution();
        execution.publishIntentPreview("Mình sẽ kiểm tra.", "Mình sẽ kiểm tra.", false);
        execution.publishIntentClassified(AdvisorChatAction.RUN_AGENT);
        execution.publishIntentPreview("Mình sẽ tính theo quy chế.", "Mình sẽ tính theo quy chế.", false);
        String firstPreview = execution.publishTextPreview("Mình đã có dữ liệu. ", "");
        execution.publishTextPreview("", firstPreview);
        String draft = execution.publishTextPreview("Bản nháp", "");
        execution.publishTextPreview("**Kết quả:** đạt.\nDữ liệu kỳ này. ", draft);

        assertThat(execution.getDisplayPreview().completeWith("Nội dung đã xác minh.", true))
                .isEqualTo("Mình sẽ kiểm tra.\n\nMình sẽ tính theo quy chế.\n\nMình đã có dữ liệu. \n\n"
                        + "**Kết quả:** đạt.\nDữ liệu kỳ này. ");
        assertThat(eventNames).contains("agent.intent_classified");
        assertThat(events.getLast().data())
                .isEqualTo(Map.of("text", "**Kết quả:** đạt.\nDữ liệu kỳ này. ", "replace", true));
    }

    @Test
    void replacesTheAnswerPreviewWithCommittedTextWhenSourcesDisappear() {
        var execution = execution();
        execution.publish("text.preview", Map.of("text", "Theo quy chế cũ.", "replace", false));
        String savedContent = "Chưa đủ căn cứ.";
        var payload = new AdvisorMessagePayloadResponse(
                        AdvisorMessagePayloadResponse.SCHEMA_VERSION,
                        AdvisorMessagePayloadResponse.TYPE,
                        savedContent,
                        false,
                        null,
                        null)
                .withSavedText(savedContent, "Không tìm thấy tài liệu học vụ phù hợp để đối chiếu.", savedContent);

        execution.complete(() -> ChatResponse.builder()
                .sessionId("3")
                .messageId("11")
                .content(savedContent)
                .payload(payload)
                .citations(List.of())
                .build());

        assertThat(eventNames).containsExactly("text.preview", "text.preview", "text.delta", "agent.completed");
        assertThat(events.get(1).data()).isEqualTo(Map.of("text", savedContent, "replace", true));
    }

    @Test
    void gpaComponentAndSidebarUseTheSamePayloadThatWasCommittedToHistory() {
        var execution = execution();
        var goal = GpaGoalResponse.builder()
                .status(GpaGoalStatus.SEARCH_LIMIT_REACHED)
                .conditions(List.of())
                .pendingConditions(List.of())
                .build();
        var payload = new AdvisorMessagePayloadResponse(
                1, AdvisorMessagePayloadResponse.TYPE, "Chưa tìm được trong giới hạn xử lý.", false, null, goal);
        execution.complete(() -> ChatResponse.builder()
                .sessionId("3")
                .messageId("11")
                .content(payload.text())
                .payload(payload)
                .citations(List.of())
                .build());
        assertThat(eventNames).containsExactly("ui.component", "context.updated", "text.delta", "agent.completed");
        assertThat(((Map<?, ?>) events.get(0).data()).get("payload")).isSameAs(goal);
        assertThat(((Map<?, ?>) events.get(1).data()).get("gpaGoal")).isSameAs(goal);
        assertThat(execution.getStatus().response().getPayload()).isSameAs(payload);
    }

    @Test
    void bothNewComponentsUseOnlyTheCommittedPayloadAndShareTheExistingTerminal() {
        var execution = execution();
        var prerequisites =
                PrerequisiteImpactResponse.builder().courses(List.of()).build();
        var exam = MinimumExamScoreResponse.builder().subjectName("Giải tích 1").build();
        var payload = new AdvisorMessagePayloadResponse(
                2, AdvisorMessagePayloadResponse.TYPE, "Kết quả đã lưu.", false, null, null, prerequisites, exam);
        execution.complete(() -> ChatResponse.builder()
                .sessionId("3")
                .messageId("11")
                .content(payload.text())
                .payload(payload)
                .citations(List.of())
                .build());
        assertThat(eventNames)
                .containsExactly(
                        "ui.component",
                        "context.updated",
                        "ui.component",
                        "context.updated",
                        "text.delta",
                        "agent.completed");
        assertThat(((Map<?, ?>) events.get(0).data()).get("type")).isEqualTo("prerequisite_impact");
        assertThat(((Map<?, ?>) events.get(0).data()).get("payload")).isSameAs(prerequisites);
        assertThat(((Map<?, ?>) events.get(2).data()).get("type")).isEqualTo("exam_score");
        assertThat(((Map<?, ?>) events.get(2).data()).get("payload")).isSameAs(exam);
        assertThat(execution.getStatus().response().getPayload()).isSameAs(payload);
    }
}
