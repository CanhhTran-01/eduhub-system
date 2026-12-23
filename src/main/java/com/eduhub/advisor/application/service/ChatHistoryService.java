package com.eduhub.advisor.application.service;

import com.eduhub.academic.api.dto.response.AcademicProgressResponse;
import com.eduhub.academic.api.dto.response.GpaGoalResponse;
import com.eduhub.academic.api.dto.response.GraduationGoalResponse;
import com.eduhub.academic.api.dto.response.PrerequisiteImpactResponse;
import com.eduhub.advisor.api.dto.request.RenameChatSessionRequest;
import com.eduhub.advisor.api.dto.request.SearchChatSessionsRequest;
import com.eduhub.advisor.api.dto.request.UpdateChatSessionPinRequest;
import com.eduhub.advisor.api.dto.response.*;
import com.eduhub.advisor.application.exception.AiAssistantException;
import com.eduhub.advisor.application.port.AiAdvisorModelPort.ConversationExchange;
import com.eduhub.advisor.application.port.KnowledgeChunkPort;
import com.eduhub.advisor.application.port.KnowledgeChunkPort.RetrievedChunk;
import com.eduhub.advisor.application.specification.ChatSessionSpecification;
import com.eduhub.advisor.application.validation.AiAssistantRequestValidator;
import com.eduhub.advisor.domain.enums.*;
import com.eduhub.advisor.domain.enums.ChatMessageRole;
import com.eduhub.advisor.domain.model.*;
import com.eduhub.advisor.domain.model.ChatMessage;
import com.eduhub.advisor.domain.model.ChatSession;
import com.eduhub.advisor.domain.model.MessageChunkReference;
import com.eduhub.advisor.domain.policy.AiContentPolicy;
import com.eduhub.advisor.domain.repository.*;
import com.eduhub.advisor.domain.repository.ChatMessageRepository;
import com.eduhub.advisor.domain.repository.ChatSessionRepository;
import com.eduhub.advisor.domain.repository.MessageChunkReferenceRepository;
import com.eduhub.advisor.domain.repository.MessageChunkReferenceRepository.ReferenceProjection;
import com.eduhub.advisor.infrastructure.adapter.AiTokenCounter;
import com.eduhub.advisor.infrastructure.config.AiRagProperties;
import com.eduhub.advisor.infrastructure.serialization.AdvisorMessageContentCodec;
import com.eduhub.enrollment.api.dto.response.MinimumExamScoreResponse;
import com.eduhub.shared.common.PageResponse;
import com.eduhub.shared.exception.ErrorCode;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.*;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
@Slf4j
public class ChatHistoryService {
    private static final int EXCHANGE_STRUCTURE_TOKENS = 32;

    private final AiAccessService accessService;
    private final ChatSessionRepository sessionRepository;
    private final ChatMessageRepository messageRepository;
    private final MessageChunkReferenceRepository referenceRepository;
    private final KnowledgeChunkPort chunkPort;
    private final AiRagProperties properties;
    private final AiTokenCounter tokenCounter;
    private final Clock clock;
    private final AdvisorMessageContentCodec contentCodec;
    private final AiAssistantRequestValidator requestValidator;

    public record ConversationContext(
            Long sessionId,
            Long lastMessageId,
            List<ConversationExchange> exchanges,
            GpaGoalResponse latestGpaGoal,
            PrerequisiteImpactResponse latestPrerequisiteImpact,
            MinimumExamScoreResponse latestExamScore,
            AcademicProgressResponse latestAcademicProgress,
            GraduationGoalResponse latestGraduationGoal) {
        public ConversationContext(
                Long sessionId,
                Long lastMessageId,
                List<ConversationExchange> exchanges,
                GpaGoalResponse latestGpaGoal,
                PrerequisiteImpactResponse latestPrerequisiteImpact,
                MinimumExamScoreResponse latestExamScore) {
            this(
                    sessionId,
                    lastMessageId,
                    exchanges,
                    latestGpaGoal,
                    latestPrerequisiteImpact,
                    latestExamScore,
                    null,
                    null);
        }

        public ConversationContext(Long sessionId, Long lastMessageId, List<ConversationExchange> exchanges) {
            this(sessionId, lastMessageId, exchanges, null, null, null);
        }

        public ConversationContext(
                Long sessionId,
                Long lastMessageId,
                List<ConversationExchange> exchanges,
                GpaGoalResponse latestGpaGoal) {
            this(sessionId, lastMessageId, exchanges, latestGpaGoal, null, null);
        }
    }

    public PageResponse<ChatSessionSummaryResponse> getAllSessions(Jwt principal, SearchChatSessionsRequest request) {
        Long userId = accessService.requireStudent(principal).getId();
        requestValidator.validateRequest(request);
        validateSessionSearchDates(request.getFromDate(), request.getToDate());
        var sessions = sessionRepository.findAll(
                ChatSessionSpecification.ownedSessions(
                        userId, request.getKeyword(), request.getFromDate(), request.getToDate()),
                PageRequest.of(
                        request.getPage(),
                        request.getSize(),
                        Sort.by(Sort.Direction.DESC, "pinned", "startedAt", "id")));
        List<Long> sessionIds =
                sessions.getContent().stream().map(ChatSession::getId).toList();
        Map<Long, String> lastMessages = sessionIds.isEmpty()
                ? Map.of()
                : messageRepository.findLastMessages(userId, sessionIds).stream()
                        .collect(Collectors.toMap(
                                ChatMessageRepository.LastMessageProjection::getSessionId,
                                ChatMessageRepository.LastMessageProjection::getContent));
        return PageResponse.<ChatSessionSummaryResponse>builder()
                .content(sessions.getContent().stream()
                        .map(session -> buildSessionSummaryResponse(session, lastMessages.get(session.getId())))
                        .toList())
                .pageNumber(sessions.getNumber())
                .pageSize(sessions.getSize())
                .totalElements(sessions.getTotalElements())
                .totalPages(sessions.getTotalPages())
                .isLast(sessions.isLast())
                .build();
    }

    private void validateSessionSearchDates(LocalDate fromDate, LocalDate toDate) {
        // Truy vấn dùng ngày sau toDate làm cận trên loại trừ, nên phải giữ giới hạn năm.
        if (toDate != null && (toDate.getYear() >= 9999 || (fromDate != null && fromDate.isAfter(toDate)))) {
            throw new AiAssistantException(ErrorCode.VALIDATION_ERROR);
        }
    }

    public ChatSessionDetailResponse getSessionById(Jwt principal, String sessionId) {
        Long userId = accessService.requireStudent(principal).getId();
        ChatSession session = ownedSession(sessionId, userId);
        // TODO(CHAT_HISTORY_PAGINATION): Bổ sung phân trang cho phiên dài; hiện trả toàn bộ chi tiết phiên.
        List<ChatMessage> messages =
                messageRepository.findBySessionIdAndSessionUserIdAndSessionDeletedFalseAndDeletedFalseOrderByIdAsc(
                        session.getId(), userId);
        var references = loadReferences(userId, messages);
        return new ChatSessionDetailResponse(
                session.getId().toString(),
                session.getTitle(),
                session.getTopicType(),
                session.isPinned(),
                session.getStartedAt(),
                messages.stream()
                        .map(message ->
                                historyMessageResponse(message, references.getOrDefault(message.getId(), List.of())))
                        .toList());
    }

    @Transactional
    public ChatSessionSummaryResponse renameSession(Jwt principal, String sessionId, RenameChatSessionRequest request) {
        Long userId = accessService.requireStudent(principal).getId();
        requestValidator.validateRequest(request, "title", "Tiêu đề hội thoại phải có từ 1 đến 255 ký tự");
        ChatSession session = lockOwnedSession(sessionId, userId);
        // Cùng khóa với ghim/xóa và lưu lượt chat; giữ mốc tin nhắn để lượt đang chạy vẫn tiếp tục hợp lệ.
        session.updateTitle(request.getTitle());
        // TODO(AUDIT_LOG): Ghi thao tác đổi tên sau commit khi có hạ tầng audit chung, không lưu tiêu đề chat.
        return buildSessionSummaryResponse(session, findLastMessageContent(userId, session.getId()));
    }

    @Transactional
    public ChatSessionSummaryResponse updateSessionPin(
            Jwt principal, String sessionId, UpdateChatSessionPinRequest request) {
        Long userId = accessService.requireStudent(principal).getId();
        requestValidator.validateRequest(request, "pinned", "Trạng thái ghim không được để trống");
        ChatSession session = lockOwnedSession(sessionId, userId);
        // Chỉ sửa instance đang được quản lý; gửi lại cùng trạng thái không tạo thay đổi dữ liệu.
        session.updatePinned(request.getPinned());
        // TODO(AUDIT_LOG): Ghi thay đổi ghim sau commit khi có hạ tầng audit chung.
        return buildSessionSummaryResponse(session, findLastMessageContent(userId, session.getId()));
    }

    @Transactional
    public void deleteSession(Jwt principal, String sessionId) {
        Long userId = accessService.requireStudent(principal).getId();
        ChatSession session = lockOwnedSession(sessionId, userId);

        // Dùng cùng khóa với recordExchange: lượt đang chạy phải kiểm tra lại phiên trước khi ghi.
        // Chỉ ẩn phiên gốc, giữ nguyên tin nhắn và tham chiếu nguồn để bảo toàn lịch sử.
        session.setDeleted(true);
        // TODO(AUDIT_LOG): Ghi xóa hội thoại sau commit khi có hạ tầng audit chung, không lưu nội dung chat.
    }

    private ChatSessionSummaryResponse buildSessionSummaryResponse(ChatSession session, String lastMessageContent) {
        return new ChatSessionSummaryResponse(
                session.getId().toString(),
                session.getTitle(),
                session.getTopicType(),
                session.isPinned(),
                session.getStartedAt(),
                session.getLastMessageAt(),
                contentCodec.decode(lastMessageContent).text());
    }

    private String findLastMessageContent(Long userId, Long sessionId) {
        return messageRepository.findLastMessages(userId, List.of(sessionId)).stream()
                .map(ChatMessageRepository.LastMessageProjection::getContent)
                .findFirst()
                .orElse(null);
    }

    public ConversationContext loadConversation(Long userId, String requestedSessionId) {
        if (requestedSessionId == null || requestedSessionId.isBlank()) {
            return new ConversationContext(null, null, List.of());
        }
        ChatSession session = ownedSession(requestedSessionId, userId);
        var newestMessages =
                messageRepository.findBySessionIdAndSessionUserIdAndSessionDeletedFalseAndDeletedFalseOrderByIdDesc(
                        session.getId(), userId, PageRequest.of(0, properties.getMemoryExchangeLimit() * 2));
        return buildConversationContext(session.getId(), newestMessages, loadReferences(userId, newestMessages));
    }

    private ConversationContext buildConversationContext(
            Long sessionId, List<ChatMessage> newestMessages, Map<Long, List<ReferenceProjection>> references) {
        Long lastMessageId =
                newestMessages.isEmpty() ? null : newestMessages.getFirst().getId();
        var newestExchanges = new ArrayList<ConversationExchange>();
        int estimatedTokens = 0;
        GpaGoalResponse latestGpaGoal = null;
        PrerequisiteImpactResponse latestPrerequisiteImpact = null;
        MinimumExamScoreResponse latestExamScore = null;
        AcademicProgressResponse latestAcademicProgress = null;
        GraduationGoalResponse latestGraduationGoal = null;

        // Duyệt từ lượt mới nhất và ghép câu trả lời với câu hỏi liền trước trong cùng hội thoại.
        for (int messageIndex = 0; messageIndex + 1 < newestMessages.size(); messageIndex++) {
            var reply = newestMessages.get(messageIndex);
            var question = newestMessages.get(messageIndex + 1);
            if (reply.getRole() != ChatMessageRole.ASSISTANT || question.getRole() != ChatMessageRole.USER) continue;
            messageIndex++;
            var decoded = decodeAssistantContent(reply);
            String replyText = selectMemoryReply(decoded, references.getOrDefault(reply.getId(), List.of()));
            if (replyText == null || replyText.isBlank()) continue;
            String promptQuestion = AiContentPolicy.redactPromptText(question.getContent());
            String promptReply = AiContentPolicy.redactPromptText(replyText);
            int exchangeTokens = tokenCounter.countTokens(promptQuestion)
                    + tokenCounter.countTokens(promptReply)
                    + EXCHANGE_STRUCTURE_TOKENS;
            if (estimatedTokens + exchangeTokens > properties.getMemoryTokenLimit()) break;
            estimatedTokens += exchangeTokens;
            var payload = decoded.payload();
            boolean isClarification = payload != null && payload.clarification() && replyText.equals(decoded.text());
            newestExchanges.add(new ConversationExchange(promptQuestion, promptReply, isClarification));

            // Chỉ kế thừa dữ liệu học vụ từ những lượt đã chọn cho prompt.
            if (payload == null) continue;
            if (latestGpaGoal == null) latestGpaGoal = payload.gpaGoal();
            if (latestPrerequisiteImpact == null) latestPrerequisiteImpact = payload.prerequisiteImpact();
            if (latestExamScore == null) latestExamScore = payload.examScore();
            if (latestAcademicProgress == null) latestAcademicProgress = payload.academicProgress();
            if (latestGraduationGoal == null) latestGraduationGoal = payload.graduationGoal();
        }
        return new ConversationContext(
                sessionId,
                lastMessageId,
                List.copyOf(newestExchanges.reversed()),
                latestGpaGoal,
                latestPrerequisiteImpact,
                latestExamScore,
                latestAcademicProgress,
                latestGraduationGoal);
    }

    private String selectMemoryReply(
            AdvisorMessageContentCodec.DecodedMessage decoded, List<ReferenceProjection> messageReferences) {
        // Memory RAG chỉ dùng lại câu trả lời còn đủ nguồn; lời đáp không có nguồn vẫn giữ trong lịch sử hiển thị.

        // Payload học vụ chỉ giữ ngữ cảnh lịch sử, không được dùng thay nguồn điểm/mục tiêu hiện hành.
        boolean hasAcademicContext = decoded.payload() != null
                && (decoded.payload().gpaGoal() != null
                        || decoded.payload().prerequisiteImpact() != null
                        || decoded.payload().examScore() != null
                        || decoded.payload().academicProfile() != null
                        || decoded.payload().academicProgress() != null
                        || decoded.payload().graduationGoal() != null
                        || decoded.payload().clarification());
        if (!hasAcademicContext
                && (messageReferences.isEmpty()
                        || messageReferences.stream()
                                .anyMatch(reference -> !Boolean.TRUE.equals(reference.getSourceAvailable()))))
            return null;
        // Không nạp lại phần RAG đã mất nguồn chỉ vì cùng message có kết quả học vụ hợp lệ.
        return hasAcademicContext
                        && (decoded.payload().sourceWarning() != null
                                || messageReferences.stream()
                                        .anyMatch(reference -> !Boolean.TRUE.equals(reference.getSourceAvailable())))
                ? "Kết quả học vụ lịch sử; chỉ dùng điều kiện từ payload, phải đọc lại dữ liệu khi tính tiếp."
                : decoded.text();
    }

    @Transactional
    public ChatResponse recordExchange(
            Jwt principal,
            ConversationContext context,
            String question,
            String proposedContent,
            List<RetrievedChunk> sourceChunks,
            AdvisorMessagePayloadResponse proposedPayload,
            String sourceWarningWhenUnavailable,
            AdvisorChatExecution.DisplayPreview displayPreview) {
        Long userId = accessService.requireStudent(principal).getId();
        var now = LocalDateTime.now(clock);
        var session = lockOrCreateSession(userId, context, question, now);

        var verifiedExchange = verifyExchangeSources(
                proposedContent, sourceChunks, proposedPayload, sourceWarningWhenUnavailable != null);
        String content = verifiedExchange.content();
        var referencesToSave = verifiedExchange.references();
        String sourceWarning = referencesToSave.isEmpty() ? sourceWarningWhenUnavailable : null;
        if (proposedPayload == null) {
            proposedPayload = new AdvisorMessagePayloadResponse(
                    AdvisorMessagePayloadResponse.SCHEMA_VERSION,
                    AdvisorMessagePayloadResponse.TYPE,
                    content,
                    false,
                    null,
                    null);
        }
        // Chỉ service này ghi lịch sử. Cả cặp message và tham chiếu cùng commit; gọi AI đã hoàn tất bên ngoài
        // transaction.
        messageRepository.save(new ChatMessage(session, ChatMessageRole.USER, question, now));
        // Chốt phần hiển thị sau khi xác minh nguồn để lịch sử dùng đúng lời đáp đã commit.
        boolean canKeepAnswerPreview = sourceWarning == null && content.equals(proposedContent);
        String displayText = displayPreview.completeWith(content, canKeepAnswerPreview);
        var payload = proposedPayload.withSavedText(content, sourceWarning, displayText);
        ChatMessage assistantMessage = messageRepository.save(
                new ChatMessage(session, ChatMessageRole.ASSISTANT, contentCodec.encode(payload), now));
        if (!referencesToSave.isEmpty()) {
            referenceRepository.saveAll(referencesToSave.stream()
                    .map(chunk -> new MessageChunkReference(assistantMessage, chunk.chunkId(), chunk.relevanceScore()))
                    .toList());
        }
        session.recordMessageAt(now);
        return ChatResponse.builder()
                .sessionId(session.getId().toString())
                .messageId(assistantMessage.getId().toString())
                .content(content)
                .payload(payload)
                .citations(referencesToSave.stream()
                        .map(this::retrievedCitationResponse)
                        .toList())
                .build();
    }

    private VerifiedExchange verifyExchangeSources(
            String proposedContent,
            List<RetrievedChunk> sourceChunks,
            AdvisorMessagePayloadResponse proposedPayload,
            boolean usesSeparateSourceList) {
        List<Long> sourceChunkIds =
                sourceChunks.stream().map(RetrievedChunk::chunkId).toList();
        // Nguồn có thể bị vô hiệu hóa trong lúc gọi AI; kiểm tra lại ngay trước khi ghi lịch sử.
        var availableChunkIds = chunkPort.lockAvailableChunkIds(sourceChunkIds, LocalDate.now(clock));
        if (usesSeparateSourceList) {
            // Phần giải thích chỉ được lưu nếu danh sách tham khảo còn nguồn khả dụng.
            var availableSources = sourceChunks.stream()
                    .filter(chunk -> availableChunkIds.contains(chunk.chunkId()))
                    .toList();
            if (!availableSources.isEmpty()) return new VerifiedExchange(proposedContent, availableSources);
        } else if (availableChunkIds.containsAll(sourceChunkIds)) {
            return new VerifiedExchange(proposedContent, sourceChunks);
        }
        String content = proposedPayload == null ? properties.getFallbackMessage() : proposedPayload.text();
        return new VerifiedExchange(content, List.of());
    }

    private Map<Long, List<ReferenceProjection>> loadReferences(Long userId, List<ChatMessage> messages) {
        List<Long> messageIds = messages.stream().map(ChatMessage::getId).toList();
        // Đọc citation theo lô rồi nhóm theo message, tránh một truy vấn riêng cho từng câu trả lời.
        return messageIds.isEmpty()
                ? Map.of()
                : referenceRepository.findOwnedReferences(userId, messageIds, LocalDate.now(clock)).stream()
                        .collect(Collectors.groupingBy(ReferenceProjection::getMessageId));
    }

    private CitationResponse citationResponse(ReferenceProjection reference) {
        boolean available = Boolean.TRUE.equals(reference.getSourceAvailable());
        return CitationResponse.builder()
                .referenceCode(reference.getChunkId() == null ? null : "K" + reference.getChunkId())
                .chunkId(reference.getChunkId())
                .sourceId(reference.getSourceId())
                .sourceTitle(reference.getSourceTitle())
                .pageNumber(reference.getPageNumber())
                .snippet(available ? reference.getSnippet() : null)
                .sourceAvailable(available)
                .build();
    }

    private ChatHistoryMessageResponse historyMessageResponse(
            ChatMessage message, List<ReferenceProjection> references) {
        var decoded = decodeAssistantContent(message);
        // Lịch sử cũ có thể còn mã nguồn trong lời đáp đã lưu; chỉ lọc nội dung gửi cho giao diện.
        String content = message.getRole() == ChatMessageRole.ASSISTANT
                ? AiContentPolicy.formatAnswerWithoutSourceMarkers(decoded.text())
                : decoded.text();
        var payload = decoded.payload();
        return new ChatHistoryMessageResponse(
                message.getId().toString(),
                message.getRole(),
                content,
                message.getSentAt(),
                references.stream().map(this::citationResponse).toList(),
                payload == null ? null : payload.withText(content));
    }

    private AdvisorMessageContentCodec.DecodedMessage decodeAssistantContent(ChatMessage message) {
        // Chỉ assistant do BE lưu mới có provenance payload; JSON người dùng gõ vẫn là text của người dùng.
        return message.getRole() == ChatMessageRole.ASSISTANT
                ? contentCodec.decode(message.getContent())
                : new AdvisorMessageContentCodec.DecodedMessage(message.getContent(), null);
    }

    private ChatSession ownedSession(String sessionId, Long userId) {
        try {
            // Luôn lọc theo cả sessionId và userId, tránh lỗi IDOR
            // Không dùng findById đơn lẻ để không làm lộ session có tồn tại nhưng thuộc sinh viên khác.
            return sessionRepository
                    .findByIdAndUserIdAndDeletedFalse(Long.valueOf(sessionId), userId)
                    .orElseThrow(() -> deniedSession(userId));
        } catch (NumberFormatException exception) {
            throw deniedSession(userId);
        }
    }

    private AiAssistantException deniedSession(Long userId) {
        log.warn("Từ chối đọc phiên hội thoại không khả dụng: actorId={}", userId);
        return new AiAssistantException(ErrorCode.CHAT_SESSION_NOT_FOUND);
    }

    private ChatSession lockOwnedSession(String sessionId, Long userId) {
        try {
            return sessionRepository
                    .findOwnedForUpdate(Long.valueOf(sessionId), userId)
                    .orElseThrow(() -> deniedSession(userId));
        } catch (NumberFormatException exception) {
            throw deniedSession(userId);
        }
    }

    private ChatSession lockOrCreateSession(
            Long userId, ConversationContext context, String question, LocalDateTime now) {
        // Kiểm tra mốc tin nhắn dưới khóa trước khi lưu, tránh ghép câu trả lời vào lịch sử đã thay đổi.
        ChatSession session;
        if (context.sessionId() == null) {
            int titleEnd = question.offsetByCodePoints(0, Math.min(120, question.codePointCount(0, question.length())));
            session = sessionRepository.save(new ChatSession(userId, question.substring(0, titleEnd), now));
        } else {
            session = sessionRepository
                    .findOwnedForUpdate(context.sessionId(), userId)
                    .orElseThrow(() -> deniedSession(userId));
            var currentMessages =
                    messageRepository.findBySessionIdAndSessionUserIdAndSessionDeletedFalseAndDeletedFalseOrderByIdDesc(
                            session.getId(), userId, PageRequest.of(0, 1));
            Long currentLastMessageId = currentMessages.isEmpty()
                    ? null
                    : currentMessages.getFirst().getId();
            if (!Objects.equals(currentLastMessageId, context.lastMessageId())) {
                throw new AiAssistantException(ErrorCode.CHAT_SESSION_CHANGED);
            }
        }

        return session;
    }

    private CitationResponse retrievedCitationResponse(RetrievedChunk chunk) {
        return CitationResponse.builder()
                .referenceCode("K" + chunk.chunkId())
                .chunkId(chunk.chunkId())
                .sourceId(chunk.sourceId())
                .sourceTitle(chunk.sourceTitle())
                .pageNumber(chunk.pageNumber())
                .snippet(chunk.content())
                .sourceAvailable(true)
                .build();
    }

    private record VerifiedExchange(String content, List<RetrievedChunk> references) {}
}
