// Package apimart implements the APIMart provider adapter.
package apimart

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"strings"
	"sync"
	"time"

	"vk-ai-aggregator/internal/adapter/provider/textapi"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/pricingcatalog"
)

const (
	DefaultBaseURL = "https://api.apimart.ai/v1"

	ModelHailuo23Standard   = "MiniMax-Hailuo-2.3"
	ModelHailuo23Fast       = "MiniMax-Hailuo-2.3-Fast"
	ModelGemini3ProImage    = "gemini-3-pro-image-preview"
	ModelGPTImage2          = "gpt-image-2"
	ModelQwenImage3         = "qwen-image-3.0"
	ModelGrokImage15        = "grok-imagine-1.5-apimart"
	ModelGrokImage20        = "grok-imagine-2.0-ext"
	ModelMidjourneyV7       = "midjourney"
	ModelFlux2Pro           = "flux-2-pro"
	ModelSeedance25         = "seedance-2.5"
	ModelGPTImage25Flare    = "gpt-image-2.5-flare"
	ModelGPTImage25Sunburst = "gpt-image-2.5-sunburst"
	ModelSeedream50Lite     = "seedream-5-0-lite"
	ModelSeedream50Pro      = "seedream-5-0-pro"

	defaultVideoProviderCostCredits = 1
	defaultImageProviderCostCredits = 1
	defaultTaskLanguage             = "en"
	maxUploadImageBytes             = 20 * 1024 * 1024
	maxGeminiGenerationImageBytes   = 20 * 1024 * 1024
	maxGeminiReferenceImages        = 14
	maxGPTImage2ImageBytes          = 20 * 1024 * 1024
	maxGPTImage2ReferenceImages     = 15
	maxGPTImage2TotalImageBytes     = 256 * 1024 * 1024
)

// Config holds APIMart connection settings.
type Config struct {
	EnabledTextModels []string
	APIKey            string
	BaseURL           string
	TaskLanguage      string
	HTTPClient        *http.Client
}

// Provider is the APIMart domain.Provider adapter.
type Provider struct {
	text               *textapi.Provider
	cfg                Config
	http               *http.Client
	mu                 sync.Mutex
	idempotent         map[string]domain.ProviderTask
	unversionedSubmits map[string]*unversionedSubmission
	now                func() time.Time
}

// New builds an APIMart provider adapter.
func New(cfg Config) *Provider {
	if strings.TrimSpace(cfg.BaseURL) == "" {
		cfg.BaseURL = DefaultBaseURL
	}
	cfg.BaseURL = strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if strings.TrimSpace(cfg.TaskLanguage) == "" {
		cfg.TaskLanguage = defaultTaskLanguage
	}
	httpClient := cfg.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 120 * time.Second}
	}
	return &Provider{
		text:               textapi.New(textapi.Config{Provider: domain.ProviderAPIMart, APIKey: cfg.APIKey, BaseURL: cfg.BaseURL, EnabledModels: cfg.EnabledTextModels, HTTPClient: httpClient}),
		cfg:                cfg,
		http:               httpClient,
		idempotent:         map[string]domain.ProviderTask{},
		unversionedSubmits: map[string]*unversionedSubmission{},
		now:                time.Now,
	}
}

var _ domain.Provider = (*Provider)(nil)

// Name returns the APIMart provider identifier.
func (p *Provider) Name() domain.ProviderName { return domain.ProviderAPIMart }

// Capabilities reports enabled text models and supported media routes.
func (p *Provider) Capabilities(ctx context.Context) ([]domain.Capability, error) {
	textCaps, err := p.text.Capabilities(ctx)
	if err != nil {
		return nil, err
	}
	return append(textCaps, []domain.Capability{
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelFlux3Video, SupportsPolling: true, MaxDurationSec: 20},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelPixVerseV6, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelViduQ3, SupportsPolling: true, MaxDurationSec: 16},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelViduQ3Mix, SupportsPolling: true, MaxDurationSec: 16},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelViduQ3Turbo, SupportsPolling: true, MaxDurationSec: 16},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelKlingVideoO1, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelMiniMaxH3Max, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelWan30Prime, SupportsPolling: true, MaxDurationSec: 30},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelHappyWan, SupportsPolling: true, MaxDurationSec: 45},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelWan27, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelGeminiOmniPreview, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelSeedream50Flash, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelZImageTurbo, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelFlux2Max, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelFlux2Flex, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelQwenImage3Pro, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelNanoBanana2, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelNanoBanana3, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelNanoBanana, SupportsPolling: true},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelGrokImagineVideo, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelKling26, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelSeedance20, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: domain.Seedance20FastAPIMartModelID, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelSeedance20Mini, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelWan30Video, SupportsPolling: true, MaxDurationSec: 30},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelViduQ3Pro, SupportsPolling: true, MaxDurationSec: 16},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelImagen40, SupportsPolling: true},
		{Operation: domain.OperationAudioTTS, Modality: domain.ModalityAudio, ModelCode: ModelGPT4oMiniTTS},
		{Operation: domain.OperationAudioSTT, Modality: domain.ModalityText, ModelCode: ModelWhisper1},
		{Operation: domain.OperationAudioMusic, Modality: domain.ModalityAudio, ModelCode: ModelLyria35, SupportsPolling: true, MaxDurationSec: 240},
		{Operation: domain.OperationAudioMusic, Modality: domain.ModalityAudio, ModelCode: ModelSunoV6, SupportsPolling: true},
		{Operation: domain.OperationAudioMusic, Modality: domain.ModalityAudio, ModelCode: ModelSunoV6Wild, SupportsPolling: true},
		{Operation: domain.OperationAudioMusic, Modality: domain.ModalityAudio, ModelCode: ModelSunoV6Mini, SupportsPolling: true},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelHappyHorse10, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelHappyHorse11, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelSkyReelsV4Fast, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelSkyReelsV4Std, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelKlingV3, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelKling26Motion, SupportsPolling: true, MaxDurationSec: 30},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelVeo31Fast, SupportsPolling: true, MaxDurationSec: 8},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelVeo31Quality, SupportsPolling: true, MaxDurationSec: 8},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelVeo31Lite, SupportsPolling: true, MaxDurationSec: 8},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelOmni11Flash, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelOmni11FlashExt, SupportsPolling: true, MaxDurationSec: 10},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelKling30Turbo, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelMiniMaxH3, SupportsPolling: true, MaxDurationSec: 15},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelMidjourneyV7, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelFlux2Pro, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelGPTImage25Flare, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelGPTImage25Sunburst, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelSeedream50Lite, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelSeedream50Pro, SupportsPolling: true},
		{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, ModelCode: ModelSeedance25, SupportsPolling: true, MaxDurationSec: 30},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelGrokImage15, SupportsPolling: true},
		{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: ModelGrokImage20, SupportsPolling: true},
		{
			Operation:       domain.OperationImageGenerate,
			Modality:        domain.ModalityImage,
			ModelCode:       ModelGemini3ProImage,
			SupportsPolling: true,
		},
		{
			Operation:       domain.OperationImageGenerate,
			Modality:        domain.ModalityImage,
			ModelCode:       ModelGPTImage2,
			SupportsPolling: true,
		},
		{
			Operation:       domain.OperationImageGenerate,
			Modality:        domain.ModalityImage,
			ModelCode:       ModelQwenImage3,
			SupportsPolling: true,
		},
		{
			Operation:       domain.OperationVideoGenerate,
			Modality:        domain.ModalityVideo,
			ModelCode:       ModelHailuo23Standard,
			SupportsPolling: true,
			MaxDurationSec:  10,
		},
		{
			Operation:       domain.OperationVideoGenerate,
			Modality:        domain.ModalityVideo,
			ModelCode:       ModelHailuo23Fast,
			SupportsPolling: true,
			MaxDurationSec:  10,
		},
	}...), nil
}

// Estimate reports provider-side credits for worker routing, media safety caps
// and telemetry. User billing must use pricingcatalog snapshots, never adapter
// estimates.
func (p *Provider) Estimate(ctx context.Context, req domain.ProviderRequest) (domain.CostEstimate, error) {
	if isSpeechModel(req.ModelCode) {
		if req.ModelCode == ModelWhisper1 {
			if err := validateSpeechRequest(req); err != nil {
				return domain.CostEstimate{}, err
			}
			return domain.CostEstimate{Currency: "credits", Estimated: true, Unknown: true}, nil
		}
		return domain.CostEstimate{}, &Error{Class: domain.ProviderErrModelUnavailable, Message: "speech billing awaits verification"}
	}
	if isNextVisualModel(req.ModelCode) {
		return estimateNextVisual(req)
	}
	if req.ModelCode == ModelLyria35 {
		if err := validateLyriaRequest(req); err != nil {
			return domain.CostEstimate{}, err
		}
		quote, err := pricingcatalog.MusicCandidateQuote("lyria_3_5", "generate", false)
		if err != nil {
			return domain.CostEstimate{}, &Error{Class: domain.ProviderErrModelUnavailable, Message: "music price unavailable"}
		}
		return domain.CostEstimate{AmountCredits: (quote.Floor.Amount + 99999) / 100000, Currency: "credits", Estimated: false}, nil
	}
	if isSunoModel(req.ModelCode) {
		if err := validateSunoRequest(req); err != nil {
			return domain.CostEstimate{}, err
		}
		m, _ := sunoMusicRequest(req)
		s, err := pricingcatalog.MusicCandidateQuote(strings.ReplaceAll(strings.ToLower(req.ModelCode), "-", "_"), string(m.Action), m.MaxMode != nil && *m.MaxMode)
		if err != nil {
			return domain.CostEstimate{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "music price unavailable"}
		}
		return domain.CostEstimate{AmountCredits: (s.Floor.Amount + 99999) / 100000, Currency: "credits", Estimated: false}, nil
	}
	if isHappyHorseSkyReelsModel(req.ModelCode) {
		if err := validateHappyHorseSkyReelsRequest(req); err != nil {
			return domain.CostEstimate{}, err
		}
		mode := ""
		seconds := req.DurationSec
		if seconds == 0 {
			seconds = 5
		}
		if req.VideoMedia != nil {
			if req.VideoMedia.Mode == domain.VideoMediaModeEdit {
				mode = "edit"
			}
			for _, v := range req.VideoMedia.ReferenceVideos {
				switch v.Type {
				case domain.VideoReferenceVideoTypeEdit:
					seconds = min(v.DurationSec, 15)
				case domain.VideoReferenceVideoTypeReference:
					mode = "reference_video"
					seconds = min(v.DurationSec, 10)
				case domain.VideoReferenceVideoTypeExtend:
					mode = "extend_video"
				}
			}
		}
		resolution := strings.ToLower(req.Resolution)
		if resolution == "" {
			resolution = "720p"
		}
		id := strings.NewReplacer("-", "_", ".", "_").Replace(req.ModelCode)
		s, err := pricingcatalog.MediaVideoCandidateQuote(id, mode, resolution, seconds)
		if err != nil {
			return domain.CostEstimate{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "video price unavailable"}
		}
		return domain.CostEstimate{AmountCredits: (s.Floor.Amount + 99999) / 100000, Currency: "credits", Estimated: false}, nil
	}
	if isKlingVeoVideo(req.ModelCode) {
		if err := validateKlingVeoVideo(req, false); err != nil {
			return domain.CostEstimate{}, err
		}
		return domain.CostEstimate{AmountCredits: klingVeoVideoCostCredits(req), Currency: "credits", Estimated: true}, nil
	}
	if isOmniVideo(req.ModelCode) {
		if err := validateOmniVideo(req, false); err != nil {
			return domain.CostEstimate{}, err
		}
	}
	if isTurboH3Video(req.ModelCode) {
		if err := validateTurboH3Video(req, false); err != nil {
			return domain.CostEstimate{}, err
		}
		snapshot, hasSnapshot, err := resolvedRouteSnapshot(req.Params)
		if err != nil {
			return domain.CostEstimate{}, err
		}
		if hasSnapshot {
			if snapshot.ProviderCostCredits <= 0 {
				return domain.CostEstimate{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "resolved route snapshot provider cost is unavailable"}
			}
			return domain.CostEstimate{AmountCredits: snapshot.ProviderCostCredits, Currency: "credits", Estimated: true}, nil
		}
		return domain.CostEstimate{AmountCredits: turboH3VideoCostCredits(req), Currency: "credits", Estimated: true}, nil
	}
	if req.Operation == domain.OperationTextGenerate || req.Modality == domain.ModalityText {
		return p.text.Estimate(ctx, req)
	}
	if strings.TrimSpace(req.ModelCode) == ModelSeedance25 {
		if err := validateSeedance25(req, false); err != nil {
			return domain.CostEstimate{}, err
		}
	}
	if req.Operation == domain.OperationImageGenerate || req.Modality == domain.ModalityImage {
		if err := validateImageShape(req, false); err != nil {
			return domain.CostEstimate{}, err
		}
		providerCredits, err := imageProviderCostCredits(req)
		if err != nil {
			return domain.CostEstimate{}, err
		}
		return domain.CostEstimate{
			AmountCredits: providerCredits,
			Currency:      "credits",
			Estimated:     false,
		}, nil
	}
	snapshot, hasSnapshot, err := resolvedRouteSnapshot(req.Params)
	if err != nil {
		return domain.CostEstimate{}, err
	}
	if hasSnapshot {
		if snapshot.Provider != domain.ProviderAPIMart || strings.TrimSpace(snapshot.ProviderModelID) != strings.TrimSpace(req.ModelCode) {
			return domain.CostEstimate{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "resolved route snapshot does not match APIMart request"}
		}
		if snapshot.ProviderCostCredits <= 0 {
			return domain.CostEstimate{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "resolved route snapshot provider cost is unavailable"}
		}
		return domain.CostEstimate{AmountCredits: snapshot.ProviderCostCredits, Currency: "credits", Estimated: strings.TrimSpace(req.ModelCode) == ModelSeedance25 || isOmniVideo(req.ModelCode)}, nil
	}
	if isOmniVideo(req.ModelCode) {
		return domain.CostEstimate{AmountCredits: omniVideoCostCredits(req), Currency: "credits", Estimated: true}, nil
	}
	if strings.TrimSpace(req.ModelCode) == ModelSeedance25 {
		return domain.CostEstimate{AmountCredits: seedance25CostCredits(req), Currency: "credits", Estimated: true}, nil
	}
	if err := validateVideoShape(req, false); err != nil {
		return domain.CostEstimate{}, err
	}
	return domain.CostEstimate{
		AmountCredits: defaultVideoProviderCostCredits,
		Currency:      "credits",
		Estimated:     false,
	}, nil
}

// Submit returns synchronous text to the worker or creates an async media task.
func (p *Provider) Submit(ctx context.Context, req domain.ProviderRequest) (domain.ProviderTask, error) {
	if isSpeechModel(req.ModelCode) {
		return p.submitSpeech(ctx, req)
	}
	if isNextVisualModel(req.ModelCode) {
		if err := validateNextVisualRequest(req); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitNextVisual)
	}
	if req.ModelCode == ModelLyria35 {
		return p.submitLyria(ctx, req)
	}
	if isSunoModel(req.ModelCode) {
		return p.submitSuno(ctx, req)
	}
	if isHappyHorseSkyReelsModel(req.ModelCode) {
		if err := validateHappyHorseSkyReelsRequest(req); err != nil {
			return domain.ProviderTask{}, err
		}
		// The media helper owns the single idempotency guard for both entry paths.
		return p.submitHappyHorseSkyReels(ctx, req)
	}
	if isKlingVeoVideo(req.ModelCode) {
		if err := validateKlingVeoVideo(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitKlingVeoVideo)
	}
	if isOmniVideo(req.ModelCode) {
		if err := validateOmniVideo(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitOmniVideo)
	}
	if isTurboH3Video(req.ModelCode) {
		if err := validateTurboH3Video(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitTurboH3Video)
	}
	if req.Operation == domain.OperationTextGenerate || req.Modality == domain.ModalityText {
		return p.text.Submit(ctx, req)
	}
	if strings.TrimSpace(req.ModelCode) == ModelFlux2Pro {
		if err := validateImageShape(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitFlux2Pro)
	}
	if strings.TrimSpace(req.ModelCode) == ModelMidjourneyV7 {
		if err := validateImageShape(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitMidjourneyV7)
	}
	if isGPTImage25Model(req.ModelCode) {
		if err := validateImageShape(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitGPTImage25)
	}
	if isSeedream50ImageModel(req.ModelCode) {
		if err := validateImageShape(req, true); err != nil {
			return domain.ProviderTask{}, err
		}
		return p.submitUnversionedOnce(ctx, req, p.submitSeedream50Image)
	}
	if strings.TrimSpace(req.ModelCode) == ModelSeedance25 {
		return p.submitSeedance25Once(ctx, req)
	}
	if req.IdempotencyKey != "" {
		if task, ok := p.idempotentTask(req.IdempotencyKey); ok {
			return task, nil
		}
	}
	var (
		task domain.ProviderTask
		err  error
	)
	if req.Operation == domain.OperationImageGenerate || req.Modality == domain.ModalityImage {
		task, err = p.submitImage(ctx, req)
	} else {
		task, err = p.submitVideo(ctx, req)
	}
	if err != nil {
		return domain.ProviderTask{}, err
	}
	if req.IdempotencyKey != "" {
		p.storeIdempotentTask(req.IdempotencyKey, task)
	}
	return task, nil
}

func (p *Provider) submitVideo(ctx context.Context, req domain.ProviderRequest) (domain.ProviderTask, error) {
	if err := validateVideoShape(req, true); err != nil {
		return domain.ProviderTask{}, err
	}
	firstFrameImage, err := p.prepareFirstFrameImage(ctx, firstInputURL(req.InputURLs))
	if err != nil {
		return domain.ProviderTask{}, err
	}

	body := videoGenerationRequest{
		Model:            req.ModelCode,
		Prompt:           req.Prompt,
		Duration:         req.DurationSec,
		Resolution:       req.Resolution,
		PromptOptimizer:  true,
		FastPretreatment: false,
		Watermark:        false,
		FirstFrameImage:  firstFrameImage,
	}
	var decoded submitResponse
	if err := p.postJSON(ctx, "/videos/generations", body, &decoded, req.IdempotencyKey); err != nil {
		return domain.ProviderTask{}, err
	}
	if decoded.Code != 200 {
		return domain.ProviderTask{}, apiEnvelopeError(decoded.Code, decoded.Error, decoded.Message)
	}
	if len(decoded.Data) == 0 || strings.TrimSpace(decoded.Data[0].TaskID) == "" {
		return domain.ProviderTask{}, &Error{Class: domain.ProviderErrInternal, Message: "empty submit task id"}
	}

	now := p.now()
	status := mapTaskStatus(decoded.Data[0].Status)
	if status == "" {
		status = domain.ProviderTaskPending
	}
	task := domain.ProviderTask{
		JobID:          req.JobID,
		Provider:       domain.ProviderAPIMart,
		ModelCode:      req.ModelCode,
		ExternalID:     strings.TrimSpace(decoded.Data[0].TaskID),
		AttemptNo:      1,
		Status:         status,
		Request:        req.Params,
		SubmittedAt:    &now,
		CreatedAt:      now,
		UpdatedAt:      now,
		IdempotencyKey: req.IdempotencyKey,
	}
	if status.IsTerminal() {
		task.CompletedAt = &now
	}
	return task, nil
}

func (p *Provider) submitImage(ctx context.Context, req domain.ProviderRequest) (domain.ProviderTask, error) {
	if err := validateImageShape(req, true); err != nil {
		return domain.ProviderTask{}, err
	}
	if isGrokImageModel(req.ModelCode) {
		return p.submitGrokImage(ctx, req)
	}
	body := imageGenerationRequest{
		Model:            req.ModelCode,
		Prompt:           strings.TrimSpace(req.Prompt),
		Size:             effectiveImageSize(req),
		N:                max(req.OutputCount, 1),
		Resolution:       effectiveImageResolution(req),
		OfficialFallback: false,
		ImageURLs:        cleanInputURLs(req.InputURLs),
	}
	if strings.TrimSpace(req.ModelCode) == ModelQwenImage3 {
		body.NegativePrompt = strings.TrimSpace(req.NegativePrompt)
		promptExtend := false
		body.PromptExtend = &promptExtend
	}
	var decoded submitResponse
	if err := p.postJSON(ctx, "/images/generations", body, &decoded, req.IdempotencyKey); err != nil {
		return domain.ProviderTask{}, err
	}
	if decoded.Code != 200 {
		return domain.ProviderTask{}, apiEnvelopeError(decoded.Code, decoded.Error, decoded.Message)
	}
	if len(decoded.Data) == 0 || strings.TrimSpace(decoded.Data[0].TaskID) == "" {
		return domain.ProviderTask{}, &Error{Class: domain.ProviderErrInternal, Message: "empty submit task id"}
	}
	now := p.now()
	status := mapTaskStatus(decoded.Data[0].Status)
	if status == "" {
		status = domain.ProviderTaskPending
	}
	task := domain.ProviderTask{
		JobID:          req.JobID,
		Provider:       domain.ProviderAPIMart,
		ModelCode:      req.ModelCode,
		ExternalID:     strings.TrimSpace(decoded.Data[0].TaskID),
		AttemptNo:      1,
		Status:         status,
		Request:        req.Params,
		SubmittedAt:    &now,
		CreatedAt:      now,
		UpdatedAt:      now,
		IdempotencyKey: req.IdempotencyKey,
	}
	if status.IsTerminal() {
		task.CompletedAt = &now
	}
	return task, nil
}

// Poll fetches an APIMart task status and returns normalized output URLs only
// when the task has completed. The worker stores those URLs as our artifacts
// before the job can become successful.
func (p *Provider) Poll(ctx context.Context, ref domain.ProviderTaskRef) (domain.ProviderTaskResult, error) {
	if strings.HasPrefix(ref.ExternalID, "speech:") {
		return domain.ProviderTaskResult{}, &Error{Class: domain.ProviderErrUnsupportedCapab, Message: "synchronous speech requires stored output"}
	}
	if strings.HasPrefix(ref.ExternalID, lyriaTaskPrefix) {
		return p.pollLyria(ctx, ref)
	}
	if strings.HasPrefix(ref.ExternalID, sunoTaskPrefix) {
		return p.pollSuno(ctx, ref)
	}
	if strings.HasPrefix(ref.ExternalID, "text:") {
		return p.text.Poll(ctx, ref)
	}
	taskID := strings.TrimSpace(ref.ExternalID)
	if taskID == "" {
		return domain.ProviderTaskResult{
			Status:     domain.ProviderTaskFailed,
			ErrorClass: domain.ProviderErrTaskNotFound,
		}, nil
	}
	path := "/tasks/" + url.PathEscape(taskID)
	if lang := strings.TrimSpace(p.cfg.TaskLanguage); lang != "" {
		path += "?language=" + url.QueryEscape(lang)
	}
	var decoded taskStatusResponse
	if err := p.getJSON(ctx, path, &decoded); err != nil {
		return domain.ProviderTaskResult{}, err
	}
	if decoded.Code != 200 {
		errValue := decoded.Error
		if errValue.empty() {
			errValue = decoded.Data.providerError()
		}
		return domain.ProviderTaskResult{}, apiEnvelopeError(decoded.Code, errValue, decoded.Message)
	}
	status := mapTaskStatus(decoded.Data.Status)
	switch status {
	case domain.ProviderTaskSucceeded:
		outputs := decoded.Data.Result.MediaURLs()
		if len(outputs) == 0 {
			if perr := decoded.Data.providerError(); !perr.empty() {
				class := classifyAPIMartError(0, perr.codeString(), perr.Type, perr.Message)
				return domain.ProviderTaskResult{
					Status:       domain.ProviderTaskFailed,
					ErrorClass:   class,
					ErrorMessage: providerErrorMessage(class, "apimart task failed"),
					Raw:          sanitizedTaskMetadata(decoded.Data),
				}, nil
			}
			return domain.ProviderTaskResult{
				Status:       domain.ProviderTaskFailed,
				ErrorClass:   domain.ProviderErrOutputDownloadFailed,
				ErrorMessage: "apimart task completed without media output",
			}, nil
		}
		raw := sanitizedTaskMetadata(decoded.Data)
		return domain.ProviderTaskResult{Status: status, OutputURLs: outputs, Raw: raw}, nil
	case domain.ProviderTaskFailed:
		perr := decoded.Data.providerError()
		class := classifyAPIMartError(0, perr.codeString(), perr.Type, perr.Message)
		return domain.ProviderTaskResult{
			Status:       domain.ProviderTaskFailed,
			ErrorClass:   class,
			ErrorMessage: providerErrorMessage(class, "apimart task failed"),
			Raw:          sanitizedTaskMetadata(decoded.Data),
		}, nil
	case domain.ProviderTaskCancelled:
		return domain.ProviderTaskResult{Status: domain.ProviderTaskCancelled, Raw: sanitizedTaskMetadata(decoded.Data)}, nil
	case domain.ProviderTaskPending, domain.ProviderTaskProcessing:
		return domain.ProviderTaskResult{Status: status, Raw: sanitizedTaskMetadata(decoded.Data)}, nil
	default:
		return domain.ProviderTaskResult{Status: domain.ProviderTaskProcessing, Raw: sanitizedTaskMetadata(decoded.Data)}, nil
	}
}

// Cancel is a no-op until APIMart documents a stable task cancellation endpoint.
func (p *Provider) Cancel(_ context.Context, ref domain.ProviderTaskRef) error {
	if strings.HasPrefix(ref.ExternalID, sunoTaskPrefix) || strings.HasPrefix(ref.ExternalID, lyriaTaskPrefix) {
		return &Error{Class: domain.ProviderErrUnsupportedCapab, Message: "music cancellation is not supported"}
	}
	return nil
}

func (p *Provider) idempotentTask(key string) (domain.ProviderTask, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	task, ok := p.idempotent[key]
	return task, ok
}

func (p *Provider) storeIdempotentTask(key string, task domain.ProviderTask) {
	p.mu.Lock()
	p.idempotent[key] = task
	p.mu.Unlock()
}

type videoGenerationRequest struct {
	Model            string `json:"model"`
	Prompt           string `json:"prompt"`
	Duration         int    `json:"duration,omitempty"`
	Resolution       string `json:"resolution,omitempty"`
	FirstFrameImage  string `json:"first_frame_image,omitempty"`
	PromptOptimizer  bool   `json:"prompt_optimizer"`
	FastPretreatment bool   `json:"fast_pretreatment"`
	Watermark        bool   `json:"watermark"`
}

type imageGenerationRequest struct {
	Model            string   `json:"model"`
	Prompt           string   `json:"prompt"`
	Size             string   `json:"size,omitempty"`
	N                int      `json:"n,omitempty"`
	Resolution       string   `json:"resolution,omitempty"`
	OfficialFallback bool     `json:"official_fallback,omitempty"`
	ImageURLs        []string `json:"image_urls,omitempty"`
	NegativePrompt   string   `json:"negative_prompt,omitempty"`
	PromptExtend     *bool    `json:"prompt_extend,omitempty"`
}

type submitResponse struct {
	Code    int           `json:"code"`
	Data    []submitData  `json:"data"`
	Message string        `json:"message,omitempty"`
	Error   providerError `json:"error,omitempty"`
}

type submitData struct {
	Status string `json:"status"`
	TaskID string `json:"task_id"`
}

type taskStatusResponse struct {
	Code    int           `json:"code"`
	Data    taskData      `json:"data"`
	Message string        `json:"message,omitempty"`
	Error   providerError `json:"error,omitempty"`
}

func (r *taskStatusResponse) UnmarshalJSON(data []byte) error {
	var keys map[string]json.RawMessage
	if err := json.Unmarshal(data, &keys); err != nil {
		return err
	}
	var envelope struct {
		Code    *int          `json:"code"`
		Data    taskData      `json:"data"`
		Message string        `json:"message,omitempty"`
		Error   providerError `json:"error,omitempty"`
	}
	if err := json.Unmarshal(data, &envelope); err != nil {
		return err
	}
	_, hasData := keys["data"]
	_, hasStatus := keys["status"]
	_, hasError := keys["error"]
	if envelope.Code != nil || hasData || (hasError && !hasStatus) {
		if envelope.Code != nil {
			r.Code = *envelope.Code
		}
		r.Data = envelope.Data
		r.Message = envelope.Message
		r.Error = envelope.Error
		return nil
	}
	var flat taskData
	if err := json.Unmarshal(data, &flat); err != nil {
		return err
	}
	r.Code = 200
	r.Data = flat
	return nil
}

type taskData struct {
	ID            string        `json:"id"`
	Status        string        `json:"status"`
	Cost          float64       `json:"cost,omitempty"`
	CreditsCost   float64       `json:"credits_cost,omitempty"`
	Progress      int           `json:"progress,omitempty"`
	Result        taskResult    `json:"result,omitempty"`
	Created       int64         `json:"created,omitempty"`
	Completed     int64         `json:"completed,omitempty"`
	EstimatedTime int           `json:"estimated_time,omitempty"`
	ActualTime    int           `json:"actual_time,omitempty"`
	Error         providerError `json:"error,omitempty"`
	Message       string        `json:"message,omitempty"`
	ErrorMessage  string        `json:"error_message,omitempty"`
}

func (d taskData) providerError() providerError {
	if !d.Error.empty() {
		return d.Error
	}
	if msg := strings.TrimSpace(d.ErrorMessage); msg != "" {
		return providerError{Message: msg}
	}
	if msg := strings.TrimSpace(d.Message); msg != "" {
		return providerError{Message: msg}
	}
	return providerError{}
}

type taskResult struct {
	Videos []taskMedia `json:"videos,omitempty"`
	Images []taskMedia `json:"images,omitempty"`
}

func (r taskResult) MediaURLs() []string {
	var urls []string
	for _, video := range r.Videos {
		for _, raw := range video.URL {
			if trimmed := strings.TrimSpace(raw); trimmed != "" {
				urls = append(urls, trimmed)
			}
		}
	}
	for _, image := range r.Images {
		for _, raw := range image.URL {
			if trimmed := strings.TrimSpace(raw); trimmed != "" {
				urls = append(urls, trimmed)
			}
		}
	}
	return urls
}

type taskMedia struct {
	URL       urlList `json:"url"`
	ExpiresAt int64   `json:"expires_at,omitempty"`
}

type urlList []string

func (u *urlList) UnmarshalJSON(data []byte) error {
	var values []string
	if err := json.Unmarshal(data, &values); err == nil {
		*u = values
		return nil
	}
	var value string
	if err := json.Unmarshal(data, &value); err == nil {
		if strings.TrimSpace(value) == "" {
			*u = nil
		} else {
			*u = []string{value}
		}
		return nil
	}
	return fmt.Errorf("apimart provider: invalid url field")
}

type providerError struct {
	Code    json.RawMessage `json:"code,omitempty"`
	Message string          `json:"message,omitempty"`
	Type    string          `json:"type,omitempty"`
}

func (e providerError) codeString() string {
	if len(e.Code) == 0 {
		return ""
	}
	var s string
	if err := json.Unmarshal(e.Code, &s); err == nil {
		return s
	}
	var n int64
	if err := json.Unmarshal(e.Code, &n); err == nil {
		return fmt.Sprintf("%d", n)
	}
	return ""
}

func (e providerError) empty() bool {
	return len(e.Code) == 0 && strings.TrimSpace(e.Message) == "" && strings.TrimSpace(e.Type) == ""
}

type requestParams struct {
	ResolvedVideoRoute domain.VideoRouteSnapshot `json:"resolved_video_route,omitempty"`
}

func resolvedRouteSnapshot(raw json.RawMessage) (domain.VideoRouteSnapshot, bool, error) {
	if len(raw) == 0 {
		return domain.VideoRouteSnapshot{}, false, nil
	}
	var params requestParams
	if err := json.Unmarshal(raw, &params); err != nil {
		return domain.VideoRouteSnapshot{}, false, &Error{Class: domain.ProviderErrInvalidRequest, Message: "invalid APIMart params json"}
	}
	if !params.ResolvedVideoRoute.Valid() {
		return domain.VideoRouteSnapshot{}, false, nil
	}
	return params.ResolvedVideoRoute, true, nil
}

func imageProviderCostCredits(req domain.ProviderRequest) (int64, error) {
	// APIMart image floors in pricingcatalog are fractional APIMart credits.
	// CostEstimate carries whole provider credits for worker telemetry/safety,
	// so known public variants use a conservative one-credit ceiling.
	resolution := strings.ToUpper(effectiveImageResolution(req))
	switch strings.TrimSpace(req.ModelCode) {
	case ModelFlux2Pro, ModelMidjourneyV7, ModelGrokImage15, ModelGrokImage20:
		return defaultImageProviderCostCredits, nil
	case ModelGPTImage25Flare, ModelGPTImage25Sunburst:
		return gptImage25ProviderCostCredits(req)
	case ModelSeedream50Lite:
		return seedream50LiteProviderCostCredits(req), nil
	case ModelSeedream50Pro:
		return seedream50ProProviderCostCredits(req), nil
	case ModelQwenImage3:
		if resolution == "1K" || resolution == "2K" {
			return defaultImageProviderCostCredits, nil
		}
	case ModelGPTImage2:
		if resolution == "1K" || resolution == "2K" || resolution == "4K" {
			return defaultImageProviderCostCredits, nil
		}
	case ModelGemini3ProImage:
		if resolution == "1K" || resolution == "2K" || resolution == "4K" {
			return defaultImageProviderCostCredits, nil
		}
	}
	return 0, &Error{Class: domain.ProviderErrUnsupportedCapab, Message: "APIMart image provider cost is unavailable"}
}

func validateVideoShape(req domain.ProviderRequest, requirePrompt bool) error {
	if req.Operation != domain.OperationVideoGenerate || req.Modality != domain.ModalityVideo {
		return &Error{Class: domain.ProviderErrUnsupportedCapab, Message: string(req.Operation) + "/" + string(req.Modality)}
	}
	model := strings.TrimSpace(req.ModelCode)
	if !isSupportedVideoModel(model) {
		return &Error{Class: domain.ProviderErrUnsupportedCapab, Message: "unsupported APIMart video model"}
	}
	if requirePrompt {
		prompt := strings.TrimSpace(req.Prompt)
		if prompt == "" {
			return &Error{Class: domain.ProviderErrInvalidRequest, Message: "prompt is required"}
		}
		if len([]rune(prompt)) > 2000 {
			return &Error{Class: domain.ProviderErrInvalidRequest, Message: "prompt exceeds 2000 characters"}
		}
	}
	if req.DurationSec != 6 && req.DurationSec != 10 {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "duration must be 6 or 10 seconds"}
	}
	resolution := strings.ToLower(strings.TrimSpace(req.Resolution))
	if resolution != "768p" && resolution != "1080p" {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "resolution must be 768p or 1080p"}
	}
	if resolution == "1080p" && req.DurationSec != 6 {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "1080p supports only 6 seconds"}
	}
	if model == ModelHailuo23Fast && len(req.InputURLs) == 0 {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "first frame image is required for Hailuo fast"}
	}
	if len(req.InputURLs) > 1 {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "only one first frame image is supported"}
	}
	return nil
}

func validateImageShape(req domain.ProviderRequest, requirePrompt bool) error {
	if req.Operation != domain.OperationImageGenerate || req.Modality != domain.ModalityImage {
		return &Error{Class: domain.ProviderErrUnsupportedCapab, Message: string(req.Operation) + "/" + string(req.Modality)}
	}
	model := strings.TrimSpace(req.ModelCode)
	if !isSupportedImageModel(model) {
		return &Error{Class: domain.ProviderErrUnsupportedCapab, Message: "unsupported APIMart image model"}
	}
	if model == ModelFlux2Pro {
		return validateFlux2Pro(req, requirePrompt)
	}
	if model == ModelMidjourneyV7 {
		return validateMidjourneyV7(req, requirePrompt)
	}
	if isGrokImageModel(model) {
		return validateGrokImageRequest(req, requirePrompt)
	}
	if isGPTImage25Model(model) {
		return validateGPTImage25(req, requirePrompt)
	}
	if isSeedream50ImageModel(model) {
		return validateSeedream50Image(req, requirePrompt)
	}
	if model == ModelQwenImage3 {
		if err := validateQwenImageOptions(req); err != nil {
			return err
		}
	}
	if (model == ModelGemini3ProImage || model == ModelGPTImage2) && (req.OutputCount < 0 || req.OutputCount > 1) {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "image model supports one result per request"}
	}
	if requirePrompt {
		prompt := strings.TrimSpace(req.Prompt)
		if prompt == "" {
			return &Error{Class: domain.ProviderErrInvalidRequest, Message: "prompt is required"}
		}
		if len([]rune(prompt)) > 20000 {
			return &Error{Class: domain.ProviderErrInvalidRequest, Message: "prompt exceeds 20000 characters"}
		}
	}
	if size := strings.TrimSpace(req.Size); size != "" && !isSupportedImageSize(model, size) && !isSupportedImageResolution(size) {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported image size"}
	}
	if aspect := strings.TrimSpace(req.AspectRatio); aspect != "" && !isSupportedImageSize(model, aspect) {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported image aspect ratio"}
	}
	if resolution := strings.TrimSpace(req.Resolution); resolution != "" && !isSupportedImageResolution(resolution) {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported image resolution"}
	}
	maxRefs := maxImageReferenceImages(model)
	if len(req.InputURLs) > maxRefs {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "too many reference images"}
	}
	totalDataBytes := 0
	for _, value := range req.InputURLs {
		bytes, err := validateGenerationImageInput(value, maxImageDataURLBytes(model))
		if err != nil {
			return err
		}
		totalDataBytes += bytes
	}
	if maxTotal := maxImageDataURLTotalBytes(model); maxTotal > 0 && totalDataBytes > maxTotal {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: "reference images exceed APIMart generation total limit"}
	}
	return nil
}

func isSupportedVideoModel(model string) bool {
	switch strings.TrimSpace(model) {
	case ModelHailuo23Standard, ModelHailuo23Fast:
		return true
	default:
		return false
	}
}

func isSupportedImageModel(model string) bool {
	switch strings.TrimSpace(model) {
	case ModelFlux2Pro, ModelMidjourneyV7, ModelGemini3ProImage, ModelGPTImage2, ModelQwenImage3, ModelGrokImage15, ModelGrokImage20,
		ModelGPTImage25Flare, ModelGPTImage25Sunburst, ModelSeedream50Lite, ModelSeedream50Pro:
		return true
	default:
		return false
	}
}

func isSupportedImageSize(model, value string) bool {
	value = strings.ToLower(strings.TrimSpace(value))
	if model == ModelFlux2Pro {
		for _, ratio := range flux2AspectRatios {
			if ratio == value {
				return true
			}
		}
		return false
	}
	if value == "" {
		return false
	}
	if isGrokImageModel(model) {
		return isGrokImageSize(model, value)
	}
	if model == ModelQwenImage3 {
		return isQwenImageSize(value)
	}
	if model == ModelGPTImage2 && isImagePixelSize(value) {
		return true
	}
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "auto", "1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9":
		return true
	case "2:1", "1:2", "3:1", "1:3", "9:21":
		return model == ModelGPTImage2
	default:
		return false
	}
}

func isImagePixelSize(value string) bool {
	width, height, ok := strings.Cut(strings.ToLower(strings.TrimSpace(value)), "x")
	if !ok {
		return false
	}
	w, err := parsePositiveImageDimension(width)
	if err != nil {
		return false
	}
	h, err := parsePositiveImageDimension(height)
	if err != nil {
		return false
	}
	return w >= 256 && w <= 4096 && h >= 256 && h <= 4096
}

func parsePositiveImageDimension(value string) (int, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0, fmt.Errorf("empty dimension")
	}
	var out int
	for _, r := range value {
		if r < '0' || r > '9' {
			return 0, fmt.Errorf("invalid dimension")
		}
		out = out*10 + int(r-'0')
		if out > 4096 {
			return out, nil
		}
	}
	return out, nil
}

func isSupportedImageResolution(value string) bool {
	switch strings.ToUpper(strings.TrimSpace(value)) {
	case "1K", "2K", "4K":
		return true
	default:
		return false
	}
}

func effectiveImageSize(req domain.ProviderRequest) string {
	model := strings.TrimSpace(req.ModelCode)
	if isSupportedImageSize(model, req.AspectRatio) {
		return strings.ToLower(strings.TrimSpace(req.AspectRatio))
	}
	if isSupportedImageSize(model, req.Size) {
		return strings.ToLower(strings.TrimSpace(req.Size))
	}
	return "1:1"
}

func effectiveImageResolution(req domain.ProviderRequest) string {
	lowercase := strings.TrimSpace(req.ModelCode) == ModelGPTImage2
	if isSupportedImageResolution(req.Resolution) {
		return normalizeImageResolution(req.Resolution, lowercase)
	}
	if isSupportedImageResolution(req.Size) {
		return normalizeImageResolution(req.Size, lowercase)
	}
	if strings.TrimSpace(req.ModelCode) == ModelQwenImage3 && qwenImagePixelArea(effectiveImageSize(req)) > 2_250_000 {
		return "2K"
	}
	return normalizeImageResolution("1K", lowercase)
}

func normalizeImageResolution(value string, lowercase bool) string {
	value = strings.ToUpper(strings.TrimSpace(value))
	if lowercase {
		return strings.ToLower(value)
	}
	return value
}

func maxImageReferenceImages(model string) int {
	switch strings.TrimSpace(model) {
	case ModelQwenImage3:
		return 3
	case ModelGPTImage2:
		return maxGPTImage2ReferenceImages
	default:
		return maxGeminiReferenceImages
	}
}

func maxImageDataURLBytes(model string) int {
	switch strings.TrimSpace(model) {
	case ModelGPTImage2:
		return maxGPTImage2ImageBytes
	default:
		return maxGeminiGenerationImageBytes
	}
}

func maxImageDataURLTotalBytes(model string) int {
	switch strings.TrimSpace(model) {
	case ModelGPTImage2:
		return maxGPTImage2TotalImageBytes
	default:
		return 0
	}
}

func cleanInputURLs(values []string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func validateGenerationImageInput(value string, maxBytes int) (int, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0, nil
	}
	if isHTTPURL(value) {
		return 0, nil
	}
	if !strings.HasPrefix(strings.ToLower(value), "data:") {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported reference image"}
	}
	comma := strings.IndexByte(value, ',')
	if comma <= len("data:") {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "invalid reference image data url"}
	}
	meta := strings.ToLower(strings.TrimSpace(value[len("data:"):comma]))
	payload := strings.TrimSpace(value[comma+1:])
	parts := strings.Split(meta, ";")
	contentType := strings.TrimSpace(parts[0])
	if !isAllowedGenerationImageType(contentType) || !dataURLIsBase64(parts[1:]) {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported reference image data url"}
	}
	data, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "invalid reference image data"}
	}
	if len(data) == 0 {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "empty reference image"}
	}
	if maxBytes > 0 && len(data) > maxBytes {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "reference image exceeds APIMart generation limit"}
	}
	detected := strings.ToLower(http.DetectContentType(data))
	if detected != contentType {
		return 0, &Error{Class: domain.ProviderErrInvalidRequest, Message: "reference image content type mismatch"}
	}
	return len(data), nil
}

func isAllowedGenerationImageType(contentType string) bool {
	switch contentType {
	case "image/jpeg", "image/png", "image/webp":
		return true
	default:
		return false
	}
}

func firstInputURL(values []string) string {
	if len(values) == 0 {
		return ""
	}
	return strings.TrimSpace(values[0])
}

func (p *Provider) prepareFirstFrameImage(ctx context.Context, value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", nil
	}
	if isHTTPURL(value) {
		return value, nil
	}
	if !strings.HasPrefix(strings.ToLower(value), "data:") {
		return "", &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported first frame image reference"}
	}
	image, err := decodeImageDataURL(value)
	if err != nil {
		return "", err
	}
	return p.uploadImage(ctx, image)
}

type uploadImage struct {
	ContentType string
	Data        []byte
	Filename    string
}

type uploadImageResponse struct {
	URL         string        `json:"url"`
	Filename    string        `json:"filename,omitempty"`
	ContentType string        `json:"content_type,omitempty"`
	Bytes       int64         `json:"bytes,omitempty"`
	CreatedAt   int64         `json:"created_at,omitempty"`
	Error       providerError `json:"error,omitempty"`
}

func decodeImageDataURL(value string) (uploadImage, error) {
	comma := strings.IndexByte(value, ',')
	if comma <= len("data:") {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "invalid first frame image data url"}
	}
	meta := strings.ToLower(strings.TrimSpace(value[len("data:"):comma]))
	payload := strings.TrimSpace(value[comma+1:])
	parts := strings.Split(meta, ";")
	contentType := strings.TrimSpace(parts[0])
	if !isAllowedUploadImageType(contentType) || !dataURLIsBase64(parts[1:]) {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "unsupported first frame image data url"}
	}
	data, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "invalid first frame image data"}
	}
	if len(data) == 0 {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "empty first frame image"}
	}
	if len(data) > maxUploadImageBytes {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "first frame image exceeds APIMart upload limit"}
	}
	detected := strings.ToLower(http.DetectContentType(data))
	if detected != contentType {
		return uploadImage{}, &Error{Class: domain.ProviderErrInvalidRequest, Message: "first frame image content type mismatch"}
	}
	return uploadImage{
		ContentType: contentType,
		Data:        data,
		Filename:    "first-frame" + uploadImageExtension(contentType),
	}, nil
}

func dataURLIsBase64(parts []string) bool {
	for _, part := range parts {
		if strings.TrimSpace(part) == "base64" {
			return true
		}
	}
	return false
}

func isAllowedUploadImageType(contentType string) bool {
	switch contentType {
	case "image/jpeg", "image/png", "image/gif", "image/webp":
		return true
	default:
		return false
	}
}

func uploadImageExtension(contentType string) string {
	switch contentType {
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/gif":
		return ".gif"
	case "image/webp":
		return ".webp"
	default:
		return ".img"
	}
}

func isHTTPURL(value string) bool {
	parsed, err := url.Parse(value)
	if err != nil {
		return false
	}
	if parsed.Scheme != "https" && parsed.Scheme != "http" {
		return false
	}
	return strings.TrimSpace(parsed.Host) != ""
}

func (p *Provider) uploadImage(ctx context.Context, image uploadImage) (string, error) {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", `form-data; name="file"; filename="`+image.Filename+`"`)
	header.Set("Content-Type", image.ContentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		return "", &Error{Class: domain.ProviderErrInternal, Message: "create upload part: " + sanitizeMessage(err.Error())}
	}
	if _, err := part.Write(image.Data); err != nil {
		return "", &Error{Class: domain.ProviderErrInternal, Message: "write upload part: " + sanitizeMessage(err.Error())}
	}
	if err := writer.Close(); err != nil {
		return "", &Error{Class: domain.ProviderErrInternal, Message: "close upload body: " + sanitizeMessage(err.Error())}
	}

	req, err := p.request(ctx, http.MethodPost, "/uploads/images", &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	resp, err := p.http.Do(req)
	if err != nil {
		return "", &Error{Class: domain.ProviderErrTimeout, Message: sanitizeMessage(err.Error())}
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", decodeHTTPError(resp)
	}
	var decoded uploadImageResponse
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return "", &Error{Class: domain.ProviderErrInternal, Message: "decode upload response: " + sanitizeMessage(err.Error())}
	}
	if !decoded.Error.empty() {
		return "", apiEnvelopeError(resp.StatusCode, decoded.Error, decoded.Error.Message)
	}
	imageURL := strings.TrimSpace(decoded.URL)
	if !isHTTPURL(imageURL) {
		return "", &Error{Class: domain.ProviderErrInternal, Message: "apimart upload returned invalid image url"}
	}
	return imageURL, nil
}

func (p *Provider) postJSON(ctx context.Context, path string, in, out any, idempotencyKey string) error {
	body, err := json.Marshal(in)
	if err != nil {
		return &Error{Class: domain.ProviderErrInvalidRequest, Message: err.Error()}
	}
	req, err := p.request(ctx, http.MethodPost, path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}
	resp, err := p.http.Do(req)
	if err != nil {
		return &Error{Class: domain.ProviderErrTimeout, Message: sanitizeMessage(err.Error())}
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return decodeHTTPError(resp)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return &Error{Class: domain.ProviderErrInternal, Message: "decode response: " + sanitizeMessage(err.Error())}
	}
	return nil
}

func (p *Provider) getJSON(ctx context.Context, path string, out any) error {
	req, err := p.request(ctx, http.MethodGet, path, nil)
	if err != nil {
		return err
	}
	resp, err := p.http.Do(req)
	if err != nil {
		return &Error{Class: domain.ProviderErrTimeout, Message: sanitizeMessage(err.Error())}
	}
	defer func() {
		_ = resp.Body.Close()
	}()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return decodeHTTPError(resp)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return &Error{Class: domain.ProviderErrInternal, Message: "decode response: " + sanitizeMessage(err.Error())}
	}
	return nil
}

func (p *Provider) request(ctx context.Context, method, path string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, method, p.cfg.BaseURL+path, body)
	if err != nil {
		return nil, &Error{Class: domain.ProviderErrInternal, Message: sanitizeMessage(err.Error())}
	}
	req.Header.Set("Authorization", "Bearer "+p.cfg.APIKey)
	return req, nil
}

func decodeHTTPError(resp *http.Response) error {
	msg := fmt.Sprintf("apimart http %d", resp.StatusCode)
	var decoded struct {
		Code    json.RawMessage `json:"code,omitempty"`
		Message string          `json:"message,omitempty"`
		Type    string          `json:"type,omitempty"`
		Error   providerError   `json:"error,omitempty"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err == nil {
		if decoded.Error.Message != "" || decoded.Error.Type != "" || len(decoded.Error.Code) > 0 {
			class := classifyAPIMartError(resp.StatusCode, decoded.Error.codeString(), decoded.Error.Type, decoded.Error.Message)
			return &Error{
				Class:   class,
				Message: providerErrorMessage(class, msg),
			}
		}
		code := rawCodeString(decoded.Code)
		if decoded.Message != "" || decoded.Type != "" || code != "" {
			class := classifyAPIMartError(resp.StatusCode, code, decoded.Type, decoded.Message)
			return &Error{
				Class:   class,
				Message: providerErrorMessage(class, msg),
			}
		}
	}
	return &Error{Class: classifyAPIMartError(resp.StatusCode, "", "", ""), Message: msg}
}

func rawCodeString(raw json.RawMessage) string {
	return providerError{Code: raw}.codeString()
}

func apiEnvelopeError(code int, errValue providerError, message string) error {
	msg := message
	if msg == "" {
		msg = errValue.Message
	}
	if msg == "" {
		msg = fmt.Sprintf("apimart api code %d", code)
	}
	class := classifyAPIMartError(code, errValue.codeString(), errValue.Type, msg)
	return &Error{
		Class:   class,
		Message: providerErrorMessage(class, msg),
	}
}

func classifyAPIMartError(status int, code, typ, msg string) domain.ProviderErrorClass {
	if strings.EqualFold(strings.TrimSpace(code), "content_rejected") {
		return domain.ProviderErrContentRejected
	}
	lower := strings.ToLower(strings.Join([]string{code, typ, msg}, " "))
	switch {
	case isInsufficientBalanceError(lower):
		return domain.ProviderErrInsufficientBalance
	case strings.Contains(lower, "auth") || strings.Contains(lower, "unauthorized") || strings.Contains(lower, "forbidden") || strings.Contains(lower, "token") || strings.Contains(lower, "permission"):
		return domain.ProviderErrAuthFailed
	case strings.Contains(lower, "moderation") ||
		strings.Contains(lower, "policy") ||
		strings.Contains(lower, "safety") ||
		strings.Contains(lower, "nsfw") ||
		strings.Contains(lower, "copyright") ||
		strings.Contains(lower, "sensitive") ||
		strings.Contains(lower, "content rejected") ||
		strings.Contains(lower, "does not comply") ||
		strings.Contains(lower, "platform regulation") ||
		strings.Contains(lower, "prohibited") ||
		strings.Contains(lower, "violat") ||
		strings.Contains(lower, "filtered out") ||
		strings.Contains(lower, "blocked by"):
		return domain.ProviderErrContentRejected
	case isModelUnavailableError(lower):
		return domain.ProviderErrModelUnavailable
	case strings.Contains(lower, "rate") || strings.Contains(lower, "too many"):
		return domain.ProviderErrRateLimited
	case strings.Contains(lower, "timeout") || strings.Contains(lower, "timed out"):
		return domain.ProviderErrTimeout
	case strings.Contains(lower, "unavailable") || strings.Contains(lower, "overload") || strings.Contains(lower, "busy") || strings.Contains(lower, "capacity"):
		return domain.ProviderErrOverloaded
	case strings.Contains(lower, "validation") || strings.Contains(lower, "invalid") || strings.Contains(lower, "bad request"):
		return domain.ProviderErrInvalidRequest
	}
	switch status {
	case http.StatusTooManyRequests:
		return domain.ProviderErrRateLimited
	case http.StatusUnauthorized, http.StatusForbidden:
		return domain.ProviderErrAuthFailed
	case http.StatusPaymentRequired:
		return domain.ProviderErrInsufficientBalance
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		return domain.ProviderErrInvalidRequest
	case http.StatusRequestTimeout, http.StatusGatewayTimeout:
		return domain.ProviderErrTimeout
	}
	if status >= 500 {
		return domain.ProviderErrOverloaded
	}
	return domain.ProviderErrInternal
}

// A refund notice mentions quota without identifying the failure cause.
// Match actual funding failures, not bare balance/quota/insufficient words.
func isInsufficientBalanceError(lower string) bool {
	normalized := strings.NewReplacer("_", " ", "-", " ").Replace(lower)
	for _, phrase := range []string{
		"insufficient balance", "insufficient account balance", "insufficient provider balance",
		"insufficient funds", "insufficient credit", "insufficient quota", "payment required",
		"not enough balance", "not enough credit", "not enough quota", "not enough funds",
		"balance is insufficient", "balance too low", "quota exhausted", "quota exceeded",
		"quota has been exhausted", "quota has been exceeded",
	} {
		if strings.Contains(normalized, phrase) {
			return true
		}
	}
	return false
}

func isModelUnavailableError(lower string) bool {
	normalized := strings.NewReplacer("_", " ", "-", " ").Replace(lower)
	for _, phrase := range []string{
		"model not found",
		"unknown model",
		"model unknown",
		"unsupported model",
		"model unsupported",
		"model unavailable",
		"model not available",
		"model does not exist",
		"model doesn't exist",
		"model doesnt exist",
		"model not exist",
		"invalid model",
		"model invalid",
	} {
		if strings.Contains(normalized, phrase) {
			return true
		}
	}
	if !strings.Contains(normalized, "model") {
		return false
	}
	for _, phrase := range []string{
		"not found",
		"not available",
		"unavailable",
		"does not exist",
		"doesn't exist",
		"doesnt exist",
		"not exist",
	} {
		if strings.Contains(normalized, phrase) {
			return true
		}
	}
	return false
}

func mapTaskStatus(status string) domain.ProviderTaskStatus {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "submitted", "pending", "queued":
		return domain.ProviderTaskPending
	case "processing", "running", "in_progress":
		return domain.ProviderTaskProcessing
	case "completed", "complete", "succeeded", "success":
		return domain.ProviderTaskSucceeded
	case "failed", "error":
		return domain.ProviderTaskFailed
	case "cancelled", "canceled":
		return domain.ProviderTaskCancelled
	default:
		return domain.ProviderTaskProcessing
	}
}

func sanitizedTaskMetadata(data taskData) json.RawMessage {
	metadata := map[string]any{
		"id":             data.ID,
		"status":         data.Status,
		"progress":       data.Progress,
		"cost":           data.Cost,
		"credits_cost":   data.CreditsCost,
		"created":        data.Created,
		"completed":      data.Completed,
		"estimated_time": data.EstimatedTime,
		"actual_time":    data.ActualTime,
	}
	if perr := data.providerError(); !perr.empty() {
		class := classifyAPIMartError(0, perr.codeString(), perr.Type, perr.Message)
		metadata["error"] = map[string]any{
			"code":    perr.codeString(),
			"type":    perr.Type,
			"message": providerErrorMessage(class, "apimart task failed"),
		}
	}
	raw, err := json.Marshal(metadata)
	if err != nil {
		return nil
	}
	return raw
}

func providerErrorMessage(class domain.ProviderErrorClass, fallback string) string {
	switch class {
	case domain.ProviderErrAuthFailed:
		return "apimart authentication failed"
	case domain.ProviderErrInsufficientBalance:
		return "apimart balance is insufficient"
	case domain.ProviderErrRateLimited:
		return "apimart rate limit exceeded"
	case domain.ProviderErrInvalidRequest:
		return "apimart request validation failed"
	case domain.ProviderErrModelUnavailable:
		return "apimart model is unavailable"
	case domain.ProviderErrContentRejected:
		return "apimart content moderation rejected the request"
	case domain.ProviderErrOverloaded:
		return "apimart provider is unavailable"
	case domain.ProviderErrTimeout:
		return "apimart provider timed out"
	case domain.ProviderErrTaskNotFound:
		return "apimart task was not found"
	case domain.ProviderErrOutputDownloadFailed:
		return "apimart completed without a downloadable output"
	}
	if strings.TrimSpace(fallback) == "" {
		return "apimart provider error"
	}
	return sanitizeMessage(fallback)
}

func sanitizeMessage(message string) string {
	message = strings.TrimSpace(message)
	if message == "" {
		return ""
	}
	parts := strings.Fields(message)
	for i, part := range parts {
		lower := strings.ToLower(part)
		if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "data:") {
			parts[i] = "[redacted-url]"
		}
	}
	return strings.Join(parts, " ")
}

// Error is an APIMart failure carrying a normalized class.
type Error struct {
	Class   domain.ProviderErrorClass
	Message string
}

func (e *Error) Error() string {
	if e.Message == "" {
		return "apimart provider: " + string(e.Class)
	}
	return "apimart provider: " + string(e.Class) + ": " + e.Message
}

// ProviderErrorClass exposes the normalized class for worker classification.
func (e *Error) ProviderErrorClass() domain.ProviderErrorClass { return e.Class }
