package com.eduhub.advisor.application.port;

import com.eduhub.advisor.application.service.AdvisorChatExecution;
import com.eduhub.advisor.application.service.AdvisorToolService.KnowledgePassage;
import com.eduhub.advisor.domain.enums.AdvisorChatAction;
import java.time.Duration;
import java.util.List;
import java.util.function.Consumer;

/** Ranh giới model Agent; protocol/tool signatures của provider chỉ nằm trong adapter. */
public interface AiAdvisorModelPort {
    ChatRoutingDecision classify(AdvisorChatExecution execution, List<ConversationExchange> history);

    String answer(AdvisorChatExecution execution, List<ConversationExchange> history, String taskSummary);

    String answerWithToolsAndKnowledge(
            AdvisorChatExecution execution,
            List<ConversationExchange> history,
            String taskSummary,
            List<KnowledgePassage> passages);

    String answerFromKnowledge(AdvisorChatExecution execution, String searchQuery, List<KnowledgePassage> passages);

    /** Một nhận xét định tính cho popup, không dùng history hoặc vòng tool calling của chat. */
    String commentOnSimulation(String verifiedSimulationJson);

    /** Gửi văn bản theo từng đoạn model trả về, trong thời gian còn lại của lượt phân tích. */
    void streamSimulationComment(String verifiedSimulationJson, Duration remainingTime, Consumer<String> onText);

    record ConversationExchange(String userQuestion, String assistantReply, boolean clarification) {
        public ConversationExchange(String userQuestion, String assistantReply) {
            this(userQuestion, assistantReply, false);
        }
    }

    record ChatRoutingDecision(
            AdvisorChatAction action, String taskSummary, String searchQuery, String directReplyText) {}
}
