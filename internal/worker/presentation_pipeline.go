package worker

import (
	"context"
	"encoding/json"
	"strings"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/presentationintake"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

// All stages share the job's durable paid-submit claim. A restart can only
// resume the final artifact or fail the claim, never replay a paid stage.
func (g *GenerationWorker) submitPresentation(ctx context.Context, job *domain.Job, luna domain.Provider, req domain.ProviderRequest) (domain.ProviderTask, error) {
	var quote pricingcatalog.PricingSnapshot
	invalid := providerResultError{class: domain.ProviderErrInvalidRequest}
	if json.Unmarshal(job.PricingSnapshot, &quote) != nil || !quote.Valid() {
		return domain.ProviderTask{}, invalid
	}
	if quote.PresentationStages == 0 {
		// Pre-migration Qwen/Gemini jobs keep their original price and route.
		return luna.Submit(ctx, req)
	}
	editor, editorOK := providermodels.PaidTextModel(quote.Key.TextModelID)
	writer, writerOK := providermodels.PaidTextModel(quote.PresentationScriptModelID)
	registry := providermodels.RuntimeRegistry()
	if !editorOK || !writerOK || !registry.IsDEVSmokeModel(editor.PublicID) || !registry.IsDEVSmokeModel(writer.PublicID) ||
		editor.Provider != domain.ProviderAPIMart || writer.Provider != editor.Provider || editor.ProviderModelID != req.ModelCode ||
		luna.Name() != editor.Provider || job.CostReserved < quote.InternalCredits || req.IdempotencyKey == "" {
		return domain.ProviderTask{}, invalid
	}
	source, count := presentationintake.ScenarioSource(req.Prompt)
	if count == 0 {
		return domain.ProviderTask{}, invalid
	}
	script := req
	script.ModelCode = writer.ProviderModelID
	script.TrustedFacts = presentationintake.ScriptInstructions(count)
	script.Prompt = source
	script.IdempotencyKey += ":script"
	deepseek, err := g.providers.ForRequest(ctx, script)
	if err != nil || deepseek.Name() != writer.Provider {
		return domain.ProviderTask{}, providerResultError{class: domain.ProviderErrUnsupportedCapab}
	}

	reviewSource := source
	if quote.PresentationStages == pricingcatalog.PresentationFromEditor {
		brief := req
		brief.IdempotencyKey += ":brief"
		brief.Prompt = source
		brief.TrustedFacts = presentationintake.EditorBrief
		_, summary, err := submitPresentationStage(ctx, luna, brief)
		if err != nil {
			return domain.ProviderTask{}, err
		}
		reviewSource = summary
		script.Prompt = source + "\n\nРабочий бриф редактора:\n" + summary
		if !fitsStage(script) {
			script.Prompt = summary
		}
	}
	_, draft, err := submitPresentationStage(ctx, deepseek, script)
	if err != nil {
		return domain.ProviderTask{}, err
	}
	review := req
	review.IdempotencyKey += ":review"
	review.TrustedFacts = presentationintake.ReviewInstructions(count)
	review.Prompt = "Бриф:\n" + source + "\n\nЧерновик:\n" + draft
	if !fitsStage(review) {
		review.Prompt = "Бриф:\n" + reviewSource + "\n\nЧерновик:\n" + draft
	}
	// Keep the full scenario for approval. Trim only the reference brief at
	// a UTF-8 boundary if a long intake would exceed the booked input cap.
	if !fitsStage(review) {
		remaining := review.MaxInputTokens - 512 - len(review.TrustedFacts) - len("Бриф:\n\n\nЧерновик:\n") - len(draft)
		if remaining < 64 {
			return domain.ProviderTask{}, providerResultError{class: domain.ProviderErrSubmitIndeterminate}
		}
		review.Prompt = "Бриф:\n" + strings.ToValidUTF8(reviewSource[:remaining], "") + "\n\nЧерновик:\n" + draft
	}
	final, answer, err := submitPresentationStage(ctx, luna, review)
	if err != nil {
		return domain.ProviderTask{}, err
	}
	if answer == "OK" {
		answer = draft
	}
	if !presentationintake.ValidScenario(answer, count) {
		return domain.ProviderTask{}, providerResultError{class: domain.ProviderErrSubmitIndeterminate}
	}
	// No unreviewed content or intermediate artifacts reach account history.
	final.ImmediateResult.Text = answer
	return final, nil
}

func fitsStage(req domain.ProviderRequest) bool {
	return len(req.Prompt)+len(req.TrustedFacts) <= req.MaxInputTokens-512
}

func submitPresentationStage(ctx context.Context, provider domain.Provider, req domain.ProviderRequest) (domain.ProviderTask, string, error) {
	if !fitsStage(req) || strings.TrimSpace(req.Prompt) == "" {
		return domain.ProviderTask{}, "", providerResultError{class: domain.ProviderErrInvalidRequest}
	}
	task, err := provider.Submit(ctx, req)
	if err != nil {
		return domain.ProviderTask{}, "", err
	}
	if task.Provider != req.Provider || task.ModelCode != req.ModelCode || task.Status != domain.ProviderTaskSucceeded || task.ImmediateResult == nil ||
		task.ImmediateResult.Status != domain.ProviderTaskSucceeded || strings.TrimSpace(task.ImmediateResult.Text) == "" {
		return domain.ProviderTask{}, "", providerResultError{class: domain.ProviderErrSubmitIndeterminate}
	}
	return task, strings.TrimSpace(task.ImmediateResult.Text), nil
}
