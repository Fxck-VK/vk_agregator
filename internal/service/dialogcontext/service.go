// Package dialogcontext builds compact text-model context from persisted
// conversation history. It keeps prompt size bounded and stores old turns as a
// short summary instead of sending full history to providers.
package dialogcontext

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/presentationintake"
)

const (
	defaultMaxInputTokens       = 1600
	defaultMaxOutputTokens      = 800
	defaultSummaryMaxTokens     = 400
	defaultRecentMessagesLimit  = 6
	defaultSummarizeAfterTurns  = 10
	defaultSummarizeAfterTokens = 1500
	maxSummaryScanMessages      = 200
	maxConversationTitleRunes   = 80
)

// Config controls dialog-context prompt budgeting.
type Config struct {
	Enabled                bool
	MaxInputTokens         int
	MaxOutputTokens        int
	SummaryMaxTokens       int
	RecentMessagesLimit    int
	SummarizeAfterMessages int
	SummarizeAfterTokens   int
}

// Service persists and renders dialog memory for text generation jobs.
type Service struct {
	repo domain.ConversationRepository
	cfg  Config
}

// Prepared is untrusted user/history content and metadata for one provider
// request. Provider adapters must keep it in a user role.
type Prepared struct {
	ConversationID  uuid.UUID
	Prompt          string
	MaxOutputTokens int
}

type conversationParams struct {
	ConversationID     string `json:"conversation_id,omitempty"`
	ConversationSource string `json:"conversation_source,omitempty"`
	ExternalThreadID   string `json:"external_thread_id,omitempty"`
}

type conversationTarget struct {
	explicit       bool
	invalid        bool
	conversationID uuid.UUID
	ref            domain.ConversationRef
}

// New builds a dialog context service.
func New(repo domain.ConversationRepository, cfg Config) *Service {
	if cfg.MaxInputTokens <= 0 {
		cfg.MaxInputTokens = defaultMaxInputTokens
	}
	if cfg.MaxOutputTokens <= 0 {
		cfg.MaxOutputTokens = defaultMaxOutputTokens
	}
	if cfg.SummaryMaxTokens <= 0 {
		cfg.SummaryMaxTokens = defaultSummaryMaxTokens
	}
	if cfg.RecentMessagesLimit <= 0 {
		cfg.RecentMessagesLimit = defaultRecentMessagesLimit
	}
	if cfg.SummarizeAfterMessages <= 0 {
		cfg.SummarizeAfterMessages = defaultSummarizeAfterTurns
	}
	if cfg.SummarizeAfterTokens <= 0 {
		cfg.SummarizeAfterTokens = defaultSummarizeAfterTokens
	}
	return &Service{repo: repo, cfg: cfg}
}

// Prepare stores the current user prompt and returns the compact prompt to send
// to the text provider. Non-text jobs pass through unchanged. Text jobs with an
// explicit source/thread ref use that ref; legacy VK bot jobs fall back to
// user_id + vk_peer_id.
func (s *Service) Prepare(ctx context.Context, job *domain.Job, prompt string) (Prepared, error) {
	presentation := job.IsWebPresentation()
	intake := job.IsWebPresentationIntake()
	if s == nil || s.repo == nil || !(presentation || intake || s.cfg.Enabled && eligibleText(job) || eligibleWebMedia(job)) {
		return Prepared{Prompt: prompt, MaxOutputTokens: s.maxOutputTokens()}, nil
	}
	target := resolveConversationTarget(job)
	if (presentation || intake) && (target.conversationID == uuid.Nil || target.ref.Source != domain.ConversationSourceWeb) {
		return Prepared{}, errors.New("dialogcontext: presentation conversation required")
	}
	if target.invalid {
		return Prepared{Prompt: prompt, MaxOutputTokens: s.maxOutputTokens()}, nil
	}
	conversation, ok, err := s.getOrCreateConversation(ctx, job, target)
	if err != nil {
		return Prepared{}, err
	}
	if !ok || intake && !conversation.IsWebPresentationChat() {
		if presentation || intake {
			return Prepared{}, errors.New("dialogcontext: presentation conversation unavailable")
		}
		return Prepared{Prompt: prompt, MaxOutputTokens: s.maxOutputTokens()}, nil
	}
	userMessage, err := s.repo.UpsertMessage(ctx, &domain.ConversationMessage{
		ConversationID: conversation.ID,
		JobID:          job.ID,
		Role:           domain.ConversationRoleUser,
		Text:           prompt,
		TokenCount:     EstimateTokens(prompt),
	})
	if err != nil {
		return Prepared{}, err
	}
	if intake {
		_, rendered, err := PresentationIntakeEvidence(ctx, s.repo, conversation.ID, job.ID)
		if err != nil {
			return Prepared{}, err
		}
		return Prepared{ConversationID: conversation.ID, Prompt: rendered, MaxOutputTokens: domain.PaidTextMaxOutputTokens}, nil
	}
	if presentation {
		if conversation.TitleOrigin == domain.ConversationTitleOriginAutoPending {
			if _, err := s.repo.SetConversationFallbackTitleIfPending(ctx, conversation.ID, domain.WebPresentationTitle(prompt)); err != nil {
				return Prepared{}, err
			}
		}
		return Prepared{ConversationID: conversation.ID, Prompt: prompt, MaxOutputTokens: s.maxOutputTokens()}, nil
	}
	if title := titleFromUserPrompt(prompt); title != "" {
		switch conversation.Source {
		case domain.ConversationSourceMiniApp:
			if err := s.repo.SetConversationTitleIfEmpty(ctx, conversation.ID, title); err != nil {
				return Prepared{}, err
			}
		case domain.ConversationSourceWeb:
			// A parallel later job can persist while the first worker is paused.
			// Only the earliest persisted user message may establish the fallback.
			if conversation.TitleOrigin != domain.ConversationTitleOriginAutoPending {
				break
			}
			firstUserMessage, err := s.repo.GetFirstUserMessage(ctx, conversation.ID)
			if err != nil {
				return Prepared{}, err
			}
			if firstUserMessage.ID != userMessage.ID {
				break
			}
			if _, err := s.repo.SetConversationFallbackTitleIfPending(ctx, conversation.ID, title); err != nil {
				return Prepared{}, err
			}
		}
	}

	if eligibleWebMedia(job) {
		return Prepared{ConversationID: conversation.ID, Prompt: prompt}, nil
	}
	summary, err := s.repo.LatestSummary(ctx, conversation.ID)
	if errors.Is(err, domain.ErrNotFound) {
		summary = nil
	} else if err != nil {
		return Prepared{}, err
	}
	minSeq := int64(0)
	if summary != nil {
		minSeq = summary.SummarizedUntilSeq
	}
	recent, err := s.repo.ListRecentMessagesBefore(ctx, conversation.ID, userMessage.Seq, minSeq, s.cfg.RecentMessagesLimit)
	if err != nil {
		return Prepared{}, err
	}
	rendered := s.renderPrompt(summaryText(summary), recent, prompt)
	return Prepared{
		ConversationID:  conversation.ID,
		Prompt:          rendered,
		MaxOutputTokens: s.cfg.MaxOutputTokens,
	}, nil
}

// Complete stores an assistant answer and updates the rolling summary if the
// unsummarized history has grown beyond configured thresholds.
func (s *Service) Complete(ctx context.Context, job *domain.Job, conversationID uuid.UUID, answer string) error {
	presentation := job.IsWebPresentation()
	intake := job.IsWebPresentationIntake()
	if s == nil || s.repo == nil || conversationID == uuid.Nil || strings.TrimSpace(answer) == "" {
		if presentation || intake {
			return errors.New("dialogcontext: presentation answer and conversation required")
		}
		return nil
	}
	if !(presentation || intake || s.cfg.Enabled && eligibleText(job) || eligibleWebMedia(job)) {
		return nil
	}
	if presentation || intake || eligibleWebMedia(job) {
		target := resolveConversationTarget(job)
		if target.invalid || target.conversationID != conversationID || ((presentation || intake) && target.ref.Source != domain.ConversationSourceWeb) {
			if presentation || intake {
				return errors.New("dialogcontext: invalid presentation conversation")
			}
			return nil
		}
		if conversation, ok, err := s.getOrCreateConversation(ctx, job, target); err != nil {
			return err
		} else if !ok || intake && !conversation.IsWebPresentationChat() {
			if presentation || intake {
				return errors.New("dialogcontext: presentation conversation unavailable")
			}
			return nil
		}
	}
	if intake {
		evidence, _, err := PresentationIntakeEvidence(ctx, s.repo, conversationID, job.ID)
		if err != nil {
			return err
		}
		var params struct {
			ModelID string `json:"model_id"`
		}
		if err := json.Unmarshal(job.Params, &params); err != nil {
			return ErrInvalidPresentationIntakeOutput
		}
		result, err := presentationintake.ParseTurn(answer, evidence, params.ModelID)
		if err != nil {
			// Leave the raw provider response in the private moderated artifact.
			// The browser read exposes only a normalized failure until retried.
			return ErrInvalidPresentationIntakeOutput
		}
		answer = result.Reply
	}
	if _, err := s.repo.UpsertMessage(ctx, &domain.ConversationMessage{
		ConversationID: conversationID,
		JobID:          job.ID,
		Role:           domain.ConversationRoleAssistant,
		Text:           answer,
		TokenCount:     EstimateTokens(answer),
	}); err != nil {
		return err
	}
	if presentation || intake {
		// A deck has its own single-run conversation. Delivery depends on the
		// answer write above, with no rolling chat summary step.
		return nil
	}
	return s.maybeSummarize(ctx, conversationID)
}

func (s *Service) maxOutputTokens() int {
	if s == nil || s.cfg.MaxOutputTokens <= 0 {
		return defaultMaxOutputTokens
	}
	return s.cfg.MaxOutputTokens
}

func eligibleText(job *domain.Job) bool {
	return job != nil && job.OperationType == domain.OperationTextGenerate && job.Modality == domain.ModalityText
}

func eligibleWebMedia(job *domain.Job) bool {
	return job != nil && job.Source == "web" && job.AccountID != uuid.Nil &&
		((job.OperationType == domain.OperationImageGenerate && job.Modality == domain.ModalityImage) ||
			(job.OperationType == domain.OperationVideoGenerate && job.Modality == domain.ModalityVideo)) &&
		resolveConversationTarget(job).ref.Source == domain.ConversationSourceWeb
}

func resolveConversationTarget(job *domain.Job) conversationTarget {
	if job == nil {
		return conversationTarget{invalid: true}
	}
	ownerID := dialogJobOwnerID(job)
	var params conversationParams
	if len(job.Params) > 0 {
		_ = json.Unmarshal(job.Params, &params)
	}
	sourceRaw := strings.TrimSpace(params.ConversationSource)
	if sourceRaw == "" {
		if job.VKPeerID == 0 {
			return conversationTarget{invalid: true}
		}
		return conversationTarget{ref: domain.ConversationRef{
			UserID:    job.UserID,
			AccountID: ownerID,
			Source:    domain.ConversationSourceVKBot,
			VKPeerID:  job.VKPeerID,
		}}
	}

	source := domain.ConversationSource(sourceRaw)
	switch source {
	case domain.ConversationSourceVKBot:
		if job.VKPeerID == 0 {
			return conversationTarget{explicit: true, invalid: true}
		}
		return conversationTarget{explicit: true, ref: domain.ConversationRef{
			UserID:    job.UserID,
			AccountID: ownerID,
			Source:    domain.ConversationSourceVKBot,
			VKPeerID:  job.VKPeerID,
		}}
	case domain.ConversationSourceMiniApp:
		threadID := strings.TrimSpace(params.ExternalThreadID)
		conversationIDRaw := strings.TrimSpace(params.ConversationID)
		if conversationIDRaw != "" {
			if parsed, err := uuid.Parse(conversationIDRaw); err == nil {
				return conversationTarget{
					explicit:       true,
					conversationID: parsed,
					ref: domain.ConversationRef{
						UserID:           job.UserID,
						AccountID:        ownerID,
						Source:           domain.ConversationSourceMiniApp,
						ExternalThreadID: threadID,
					},
				}
			}
			if threadID == "" {
				threadID = conversationIDRaw
			}
		}
		if threadID == "" {
			return conversationTarget{explicit: true, invalid: true}
		}
		return conversationTarget{explicit: true, ref: domain.ConversationRef{
			UserID:           job.UserID,
			AccountID:        ownerID,
			Source:           domain.ConversationSourceMiniApp,
			ExternalThreadID: threadID,
		}}
	case domain.ConversationSourceWeb:
		if job.AccountID == uuid.Nil {
			return conversationTarget{explicit: true, invalid: true}
		}
		id, err := uuid.Parse(strings.TrimSpace(params.ConversationID))
		if err != nil || id == uuid.Nil {
			return conversationTarget{explicit: true, invalid: true}
		}
		return conversationTarget{explicit: true, conversationID: id, ref: domain.ConversationRef{
			AccountID: job.AccountID,
			Source:    domain.ConversationSourceWeb,
		}}
	default:
		return conversationTarget{explicit: true, invalid: true}
	}
}

func (s *Service) getOrCreateConversation(ctx context.Context, job *domain.Job, target conversationTarget) (*domain.Conversation, bool, error) {
	if target.conversationID != uuid.Nil {
		var (
			conversation *domain.Conversation
			err          error
		)
		if target.ref.Source == domain.ConversationSourceWeb {
			conversation, err = s.repo.GetByIDForAccount(ctx, target.ref.AccountID, target.conversationID)
		} else {
			conversation, err = s.repo.GetByIDForUser(ctx, dialogJobOwnerID(job), target.conversationID)
		}
		if err != nil {
			if errors.Is(err, domain.ErrNotFound) {
				return nil, false, nil
			}
			return nil, false, err
		}
		if conversation.Status != domain.ConversationActive || (target.ref.Source != "" && conversation.Source != target.ref.Source) {
			return nil, false, nil
		}
		return conversation, true, nil
	}

	if target.ref.Source == "" {
		target.ref.Source = domain.ConversationSourceVKBot
	}

	conversation, err := s.repo.GetActiveByReference(ctx, target.ref)
	if err == nil {
		return conversation, true, nil
	}
	if !errors.Is(err, domain.ErrNotFound) {
		return nil, false, err
	}
	conversation = &domain.Conversation{
		UserID:           job.UserID,
		AccountID:        dialogJobOwnerID(job),
		Source:           target.ref.Source,
		VKPeerID:         target.ref.VKPeerID,
		ExternalThreadID: target.ref.ExternalThreadID,
		Status:           domain.ConversationActive,
	}
	if err := s.repo.CreateConversation(ctx, conversation); err != nil {
		if errors.Is(err, domain.ErrConflict) {
			conversation, err := s.repo.GetActiveByReference(ctx, target.ref)
			if err != nil {
				return nil, false, err
			}
			return conversation, true, nil
		}
		return nil, false, err
	}
	return conversation, true, nil
}

func dialogJobOwnerID(job *domain.Job) uuid.UUID {
	if job == nil {
		return uuid.Nil
	}
	if job.AccountID != uuid.Nil {
		return job.AccountID
	}
	return job.UserID
}

func (s *Service) renderPrompt(summary string, recent []*domain.ConversationMessage, current string) string {
	maxTokens := s.cfg.MaxInputTokens
	if maxTokens <= 0 {
		maxTokens = defaultMaxInputTokens
	}

	var parts []string
	add := func(text string) {
		if strings.TrimSpace(text) != "" {
			parts = append(parts, text)
		}
	}

	if summary != "" {
		add("Conversation summary:\n" + truncateTokens(summary, s.cfg.SummaryMaxTokens))
	}

	var recentLines []string
	for _, m := range recent {
		label := "User"
		if m.Role == domain.ConversationRoleAssistant {
			label = "NeuroHub"
		}
		recentLines = append(recentLines, fmt.Sprintf("%s: %s", label, trimWhitespace(m.Text)))
	}
	if len(recentLines) > 0 {
		add("Recent messages:\n" + strings.Join(recentLines, "\n"))
	}
	add("Current user request:\n" + trimWhitespace(current))

	rendered := strings.Join(parts, "\n\n")
	for EstimateTokens(rendered) > maxTokens && len(recentLines) > 0 {
		recentLines = recentLines[1:]
		parts = nil
		if summary != "" {
			add("Conversation summary:\n" + truncateTokens(summary, s.cfg.SummaryMaxTokens))
		}
		if len(recentLines) > 0 {
			add("Recent messages:\n" + strings.Join(recentLines, "\n"))
		}
		add("Current user request:\n" + trimWhitespace(current))
		rendered = strings.Join(parts, "\n\n")
	}
	if EstimateTokens(rendered) > maxTokens {
		currentBudget := maxTokens - 180
		if currentBudget < 200 {
			currentBudget = maxTokens
		}
		rendered = "Current user request:\n" + truncateTokens(current, currentBudget)
	}
	return rendered
}

func (s *Service) maybeSummarize(ctx context.Context, conversationID uuid.UUID) error {
	summary, err := s.repo.LatestSummary(ctx, conversationID)
	if errors.Is(err, domain.ErrNotFound) {
		summary = nil
	} else if err != nil {
		return err
	}
	afterSeq := int64(0)
	existingText := ""
	if summary != nil {
		afterSeq = summary.SummarizedUntilSeq
		existingText = summary.Text
	}
	messages, err := s.repo.ListMessagesAfter(ctx, conversationID, afterSeq, maxSummaryScanMessages)
	if err != nil {
		return err
	}
	if len(messages) <= s.cfg.RecentMessagesLimit {
		return nil
	}
	tokenTotal := 0
	for _, m := range messages {
		tokenTotal += m.TokenCount
	}
	if len(messages) < s.cfg.SummarizeAfterMessages && tokenTotal < s.cfg.SummarizeAfterTokens {
		return nil
	}
	cutoff := len(messages) - s.cfg.RecentMessagesLimit
	if cutoff <= 0 {
		return nil
	}
	old := messages[:cutoff]
	last := old[len(old)-1]
	text := compactSummary(existingText, old, s.cfg.SummaryMaxTokens)
	return s.repo.UpsertSummary(ctx, &domain.ConversationSummary{
		ConversationID:     conversationID,
		Text:               text,
		TokenCount:         EstimateTokens(text),
		SummarizedUntilSeq: last.Seq,
	})
}

func compactSummary(existing string, messages []*domain.ConversationMessage, maxTokens int) string {
	var lines []string
	if strings.TrimSpace(existing) != "" {
		lines = append(lines, strings.TrimSpace(existing))
	}
	for _, m := range messages {
		label := "User"
		if m.Role == domain.ConversationRoleAssistant {
			label = "NeuroHub"
		}
		lines = append(lines, fmt.Sprintf("%s: %s", label, truncateTokens(trimWhitespace(m.Text), 80)))
	}
	return truncateTokens(strings.Join(lines, "\n"), maxTokens)
}

func summaryText(summary *domain.ConversationSummary) string {
	if summary == nil {
		return ""
	}
	return summary.Text
}

// EstimateTokens is an intentionally conservative local estimate. It avoids a
// provider tokenizer dependency while keeping prompt size below provider limits.
func EstimateTokens(text string) int {
	text = strings.TrimSpace(text)
	if text == "" {
		return 0
	}
	runes := utf8.RuneCountInString(text)
	words := len(strings.Fields(text))
	byRune := (runes + 2) / 3
	if words > byRune {
		return words
	}
	return byRune
}

func truncateTokens(text string, maxTokens int) string {
	text = trimWhitespace(text)
	if maxTokens <= 0 || EstimateTokens(text) <= maxTokens {
		return text
	}
	maxRunes := maxTokens * 3
	var b strings.Builder
	count := 0
	for _, r := range text {
		if count >= maxRunes {
			break
		}
		b.WriteRune(r)
		count++
	}
	out := strings.TrimSpace(b.String())
	if out == "" {
		return out
	}
	return out + "..."
}

func trimWhitespace(text string) string {
	return strings.Join(strings.Fields(text), " ")
}

func titleFromUserPrompt(prompt string) string {
	return truncateTitle(trimWhitespace(prompt), maxConversationTitleRunes)
}

func truncateTitle(text string, maxRunes int) string {
	text = strings.TrimSpace(text)
	if text == "" || maxRunes <= 0 {
		return ""
	}
	runes := []rune(text)
	if len(runes) <= maxRunes {
		return text
	}
	if maxRunes <= 3 {
		return string(runes[:maxRunes])
	}
	return strings.TrimSpace(string(runes[:maxRunes-3])) + "..."
}

// ParamsPatch is embedded into job params so later poll attempts know which
// conversation should receive the assistant answer.
type ParamsPatch struct {
	ConversationID     string `json:"conversation_id,omitempty"`
	ConversationSource string `json:"conversation_source,omitempty"`
	ExternalThreadID   string `json:"external_thread_id,omitempty"`
}

// PutConversationID returns params with conversation_id set.
func PutConversationID(params json.RawMessage, conversationID uuid.UUID) json.RawMessage {
	if conversationID == uuid.Nil {
		return params
	}
	var obj map[string]any
	if len(params) > 0 {
		_ = json.Unmarshal(params, &obj)
	}
	if obj == nil {
		obj = map[string]any{}
	}
	obj["conversation_id"] = conversationID.String()
	out, err := json.Marshal(obj)
	if err != nil {
		return params
	}
	return out
}
