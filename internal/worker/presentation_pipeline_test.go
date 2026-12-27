package worker_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"vk-ai-aggregator/internal/adapter/provider/apimart"
	"vk-ai-aggregator/internal/adapter/storage/memory"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/billingservice"
	"vk-ai-aggregator/internal/service/dialogcontext"
	"vk-ai-aggregator/internal/service/presentationintake"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
	"vk-ai-aggregator/internal/service/resultservice"
	"vk-ai-aggregator/internal/worker"
)

func TestPresentationPipeline(t *testing.T) {
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = providermodels.ConfigureDEVSmoke("development", false) })
	const luna = "gpt-6-luna"
	const script = "deepseek-v4.1-flash"
	const topic = "Турбины"
	const summary = "для студентов (предположение)"
	const heading = "## Принцип работы\n- Вращение ротора\n@ Ротор в разрезе\n> Давление газа приводит лопасти в движение.\n"
	for _, tc := range []struct {
		name                                        string
		stages, count                               int
		fail, correct, missingReserve, missingRoute bool
	}{
		{name: "chat approval", stages: 2, count: 5},
		{name: "editor correction", stages: 3, count: 10, correct: true},
		{name: "bad review", stages: 2, count: 5, fail: true},
		{name: "unfunded", stages: 3, count: 5, missingReserve: true},
		{name: "writer disabled", stages: 3, count: 5, missingRoute: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			brief := presentationintake.Brief{Topic: topic, SlideCount: tc.count}
			draft := ""
			for i := 0; i < tc.count; i++ {
				draft += strings.ReplaceAll(heading, "\n", string(rune('а'+i))+"\n")
			}
			answer := draft
			review := "OK"
			if tc.correct {
				review = strings.Replace(draft, "Принцип работы", "Устройство турбины", 1)
				answer = review
			}
			if tc.fail {
				review = heading
			}
			var calls []string
			transport := presentationProviderTransport(func(r *http.Request) (*http.Response, error) {
				var body struct {
					Model    string
					Max      int `json:"max_tokens"`
					Messages []struct{ Role, Content string }
					Effort   string `json:"reasoning_effort"`
					Thinking struct{ Type string }
				}
				if r.URL.Path != "/v1/chat/completions" || json.NewDecoder(r.Body).Decode(&body) != nil || body.Max != 2048 || len(body.Messages) != 2 {
					t.Fatal("unexpected adapter request")
				}
				system, user := body.Messages[0], body.Messages[1]
				if system.Role != "system" || user.Role != "user" || strings.Contains(system.Content, topic) || strings.Contains(system.Content, "Вращение ротора") || !strings.Contains(user.Content, topic) {
					t.Fatal("stage crossed trust boundary")
				}
				calls = append(calls, body.Model)
				if body.Model == luna && body.Effort != "none" || body.Model == script && body.Thinking.Type != "disabled" {
					t.Fatal("unexpected reasoning budget")
				}
				output := summary
				switch {
				case body.Model == script:
					if tc.stages == 3 && !strings.Contains(user.Content, summary) {
						t.Fatal("writer missed Luna brief")
					}
					output = draft
				case len(calls) > 1:
					if !strings.Contains(user.Content, strings.TrimSpace(draft)) {
						t.Fatal("reviewer missed draft")
					}
					output = review
				}
				data, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]string{"role": "assistant", "content": output}}}, "usage": map[string]int{"prompt_tokens": 70, "completion_tokens": 120}})
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(data)))}, nil
			})
			enabled := []string{luna, script}
			if tc.missingRoute {
				enabled = enabled[:1]
			}
			provider := apimart.New(apimart.Config{APIKey: "fixture", BaseURL: "https://provider.example/v1", EnabledTextModels: enabled, HTTPClient: &http.Client{Transport: transport}})
			repo := memory.NewConversationRepo()
			owner := uuid.New()
			conversation := &domain.Conversation{AccountID: owner, Source: domain.ConversationSourceWeb, Status: domain.ConversationActive}
			if err := repo.CreateConversation(ctx, conversation); err != nil {
				t.Fatal(err)
			}
			billingRepo := memory.NewBillingRepo()
			billing := billingservice.New(billingRepo, billingservice.WithStartingBalance(1000))
			var deps worker.Deps
			h := newHarnessWithProvider(t, provider, func(d *worker.Deps) {
				d.TextContext = dialogcontext.New(repo, dialogcontext.Config{Enabled: true})
				d.Tasks = &interruptedTextCheckpoint{ProviderTaskRepository: d.Tasks, interrupt: true}
				d.Releaser = billing
				deps = *d
			})
			a, _ := pricingcatalog.TextCandidateQuote(pricingcatalog.PresentationPreferredTextModelID)
			b, _ := pricingcatalog.TextCandidateQuote(pricingcatalog.PresentationScriptModelID)
			q, err := pricingcatalog.PresentationBundle(a, b, tc.stages)
			if err != nil {
				t.Fatal(err)
			}
			job := &domain.Job{ID: uuid.New(), UserID: owner, AccountID: owner, Source: "web", OperationType: domain.OperationTextGenerate, Modality: domain.ModalityText, Status: domain.JobStatusQueued, ResultMode: domain.ResultModeAccountHistory, ChannelContext: &domain.ChannelContext{Channel: domain.ChannelWeb}, IdempotencyKey: domain.WebPresentationJobKeyPrefix(owner) + uuid.NewString(), CostEstimate: q.InternalCredits, CostReserved: q.InternalCredits}
			job.PricingSnapshot, _ = json.Marshal(q)
			job.Params, _ = json.Marshal(map[string]string{"prompt": brief.PresentationPrompt(), "model_id": a.Key.TextModelID, "model_code": luna, "provider": string(domain.ProviderAPIMart), "conversation_id": conversation.ID.String(), "conversation_source": "web"})
			if tc.missingReserve {
				job.CostReserved = 0
			} else if _, err := billing.Reserve(ctx, owner, job.ID, q.InternalCredits); err != nil {
				t.Fatal(err)
			}
			if err := h.jobs.Create(ctx, job); err != nil {
				t.Fatal(err)
			}
			err = h.gen.Process(ctx, taskFor(job))
			expected := []string{script, luna}
			if tc.stages == 3 {
				expected = []string{luna, script, luna}
			}
			if tc.missingReserve || tc.missingRoute {
				expected = nil
			}
			if !slices.Equal(calls, expected) {
				t.Fatalf("calls=%v status=%s error=%v", calls, h.reload(t, job.ID).Status, err)
			}
			if tc.fail || tc.missingReserve || tc.missingRoute {
				saved := h.reload(t, job.ID)
				if err != nil || saved.Status != domain.JobStatusFailedTerminal || saved.CostCaptured != 0 || len(saved.OutputArtifactIDs) != 0 {
					t.Fatalf("invalid result was not rejected %s %v", saved.Status, err)
				}
				if !tc.missingReserve {
					account, billingErr := billingRepo.GetAccountByUser(ctx, owner, domain.CurrencyCredits)
					if billingErr != nil || account.BalanceCached != 1000 {
						t.Fatal("failed bundle did not release its reservation")
					}
				}
				if err = h.gen.Process(ctx, taskFor(job)); err != nil || !slices.Equal(calls, expected) {
					t.Fatal("failed stage ran again")
				}
				return
			}
			if err == nil || len(h.reload(t, job.ID).OutputArtifactIDs) != 1 {
				t.Fatal("missing private checkpoint")
			}
			restarted := worker.NewGenerationWorker(deps)
			for range 2 {
				if err := restarted.Process(ctx, taskFor(job)); err != nil {
					t.Fatal(err)
				}
			}
			saved := h.reload(t, job.ID)
			if !slices.Equal(calls, expected) || saved.Status != domain.JobStatusResultReady || len(saved.OutputArtifactIDs) != 1 {
				t.Fatal("recovery repeated a stage or lost final artifact")
			}
			messages, err := repo.ListMessagesAfter(ctx, conversation.ID, 0, 10)
			if err != nil || len(messages) != 2 || messages[1].Text != strings.TrimSpace(answer) {
				t.Fatal("only the reviewed result should reach history")
			}
			delivery := worker.NewDeliveryWorker(worker.DeliveryDeps{Jobs: h.jobs, Deliveries: memory.NewDeliveryRepo(), Artifacts: h.artRepo, Billing: billing, Readiness: resultservice.New(h.jobs, h.artRepo, h.modRepo)})
			for range 2 {
				if err := delivery.Process(ctx, deliveryTask(saved)); err != nil {
					t.Fatal(err)
				}
			}
			account, err := billingRepo.GetAccountByUser(ctx, owner, domain.CurrencyCredits)
			if err != nil || account.BalanceCached != 1000-q.InternalCredits || h.reload(t, job.ID).CostCaptured != q.InternalCredits {
				t.Fatal("bundle charged incorrectly")
			}
		})
	}
}

func TestPresentationLunaIntakeWithOnlyTopic(t *testing.T) {
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = providermodels.ConfigureDEVSmoke("development", false) })
	ctx := context.Background()
	owner := uuid.New()
	repo := memory.NewConversationRepo()
	chat := &domain.Conversation{AccountID: owner, Source: domain.ConversationSourceWeb, Status: domain.ConversationActive, ExternalThreadID: domain.WebPresentationChatReference(uuid.New())}
	if err := repo.CreateConversation(ctx, chat); err != nil {
		t.Fatal(err)
	}
	const topic = "фотосинтез"
	const luna = "gpt-6-luna"
	calls := 0
	transport := presentationProviderTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		var body struct {
			Model    string
			Messages []struct{ Role, Content string }
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != luna || len(body.Messages) != 2 ||
			body.Messages[0].Role != "system" || !strings.Contains(body.Messages[0].Content, presentationintake.SystemPrompt) ||
			strings.Contains(body.Messages[0].Content, topic) || body.Messages[1].Role != "user" || !strings.Contains(body.Messages[1].Content, topic) {
			t.Fatal("incorrect intake instructions or role")
		}
		response, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]string{"role": "assistant", "content": `{"topic":"фотосинтез","slide_count":0,"suggested_audience":"школьники"}`}}}, "usage": map[string]int{"prompt_tokens": 70, "completion_tokens": 120}})
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(response)))}, nil
	})
	provider := apimart.New(apimart.Config{APIKey: "fixture", BaseURL: "https://provider.example/v1", EnabledTextModels: []string{luna}, HTTPClient: &http.Client{Transport: transport}})
	h := newHarnessWithProvider(t, provider, func(d *worker.Deps) { d.TextContext = dialogcontext.New(repo, dialogcontext.Config{Enabled: true}) })
	q, err := pricingcatalog.TextCandidateQuote(pricingcatalog.PresentationPreferredTextModelID)
	if err != nil {
		t.Fatal(err)
	}
	job := &domain.Job{ID: uuid.New(), UserID: owner, AccountID: owner, Source: "web", OperationType: domain.OperationTextGenerate, Modality: domain.ModalityText, Status: domain.JobStatusQueued, ResultMode: domain.ResultModeAccountHistory, ChannelContext: &domain.ChannelContext{Channel: domain.ChannelWeb}, IdempotencyKey: domain.WebPresentationIntakeJobKeyPrefix(owner) + uuid.NewString(), CostEstimate: q.InternalCredits, CostReserved: q.InternalCredits}
	job.PricingSnapshot, _ = json.Marshal(q)
	job.Params, _ = json.Marshal(map[string]string{"prompt": topic, "model_id": q.Key.TextModelID, "model_code": luna, "provider": string(domain.ProviderAPIMart), "conversation_id": chat.ID.String(), "conversation_source": "web"})
	if err := h.jobs.Create(ctx, job); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := h.gen.Process(ctx, taskFor(job)); err != nil {
			t.Fatal(err)
		}
	}
	messages, err := repo.ListMessagesAfter(ctx, chat.ID, 0, 10)
	if err != nil || calls != 1 || len(messages) != 2 || !strings.Contains(messages[1].Text, "5 слайдов") || strings.ContainsAny(messages[1].Text, "?{") || h.reload(t, job.ID).Status != domain.JobStatusResultReady {
		t.Fatal("bare topic failed to complete intake in one turn")
	}
}
