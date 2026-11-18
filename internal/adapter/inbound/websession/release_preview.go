package websession

import (
	"net/http"

	"github.com/google/uuid"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/musicgeneration"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

const devReleasePreviewVerification = "dev-release-preview"

// These APIMart routes returned usable outputs in the DEV checks on
// 2026-11-13 and 2026-11-18. Release preview selects only routes that the
// runtime registry already allows in DEV.
var checkedDEVPreviewRoutes = map[string]string{
	"claude_haiku_4_5_20251001":     "claude-haiku-4-5-20251001",
	"claude_opus_4_5_20251101":      "claude-opus-4-5-20251101",
	"claude_opus_4_6":               "claude-opus-4-6",
	"claude_opus_5_5":               "claude-opus-5-5",
	"claude_sonnet_4_6":             "claude-sonnet-4-6",
	"deepseek_v4_flash":             "deepseek-v4-flash",
	"deepseek_v4_pro":               "deepseek-v4-pro",
	"flux_2_flex":                   "flux-2-flex",
	"flux_2_max":                    "flux-2-max",
	"flux_3_video":                  "flux-3-video",
	"gemini_3_1_pro_preview":        "gemini-3.1-pro-preview",
	"gemini_3_5_flash":              "gemini-3.5-flash",
	"gemini_3_flash_preview":        "gemini-3-flash-preview",
	"gemini_3_pro_preview":          "gemini-3-pro-preview",
	"gemini_3_pro_preview_thinking": "gemini-3-pro-preview-thinking",
	"gpt_5":                         "gpt-5",
	"gpt_5_1":                       "gpt-5.1",
	"gpt_5_2":                       "gpt-5.2",
	"gpt_5_3_codex":                 "gpt-5.3-codex",
	"gpt_5_4":                       "gpt-5.4",
	"gpt_5_mini":                    "gpt-5-mini",
	"gpt_6_luna":                    "gpt-6-luna",
	"gpt_6_sol":                     "gpt-6-sol",
	"grok_4_5":                      "grok-4.5",
	"grok_4_6":                      "grok-4.6",
	"grok_imagine_1_5_video":        "grok-imagine-1.5-video-ext",
	"grok_4_7":                      "grok-4.7",
	"kimi_k3":                       "kimi-k3",
	"nano_banana":                   "gemini-2.5-flash-image-preview",
	"pixverse_v6":                   "pixverse-v6",
	"qwen_3_7_flash":                "qwen3.7-flash",
	"qwen_3_8_max":                  "qwen3.8-max",
	"qwen_image_3_pro":              "qwen-image-3.0-pro",
	"seedream_5_0_flash":            "seedream-5-0-flash",
	"z_image_turbo":                 "z-image-turbo",
	"vidu_q3_turbo":                 "viduq3-turbo",
	"vidu_q3_pro":                   "viduq3-pro",
	"vidu_q3_mix":                   "viduq3-mix",
	"vidu_q3":                       "viduq3",
	"wan_3_0":                       "wan3.0-video",
	"wan_3_0_prime":                 "wan3.0-video-prime",
	"wan_2_7":                       "wan2.7",
	"seedance_2_0_mini":             "seedance-2.0-mini",
	"seedance_2_0":                  "seedance-2.0",
	"minimax_h3_max":                "MiniMax-H3-Max",
	"skyreels_v4_fast":              "skyreels-v4-fast",
	"skyreels_v4_std":               "skyreels-v4-std",
	"happyhorse_1_0":                "happyhorse-1.0",
	"happyhorse_1_1":                "happyhorse-1.1",
	"kling_2_6":                     "kling-v2-6",
	"kling_video_o1":                "kling-video-o1",
	"whisper_1":                     "whisper-1",
	"suno_v6":                       "suno-v6",
	"suno_v6_wild":                  "suno-v6-wild",
	"suno_v6_mini":                  "suno-v6-mini",
	"lyria_3_5":                     "flowmusic-lyria-3.5",
}

func devReleasePreviewModels(environment string) map[string]string {
	if environment != "development" {
		return nil
	}
	registry := providermodels.RuntimeRegistry()
	models := make(map[string]string, len(checkedDEVPreviewRoutes))
	for _, binding := range registry.Bindings() {
		if native, ok := checkedDEVPreviewRoutes[binding.PublicID]; ok &&
			binding.Provider == "apimart" && binding.ProviderModelID == native && registry.IsDEVSmokeModel(binding.PublicID) {
			models[binding.PublicID] = binding.Kind
		}
	}
	for _, candidate := range providermodels.MediaCandidates() {
		id := candidate.PublicID
		if native, ok := checkedDEVPreviewRoutes[id]; ok && candidate.Kind == "audio" &&
			candidate.Provider == "apimart" && candidate.ModelCode == native &&
			registry.IsDEVSmokeModel(id) && registry.MediaCandidateRunnable(id, devPreviewAudioOperation(id)) {
			models[id] = candidate.Kind
		}
	}
	return models
}

func devPreviewAudioOperation(id string) string {
	if id == "whisper_1" {
		return "transcribe"
	}
	return string(domain.MusicActionGenerate)
}

func devPreviewAudioModel(model productcatalog.WorkspaceModel) productcatalog.WorkspaceModel {
	for _, operation := range model.Operations {
		if operation.ID != devPreviewAudioOperation(model.ID) || !operation.Enabled {
			continue
		}
		if operation.Music != nil {
			music := *operation.Music
			music.SupportsMax = false
			music.MaxEstimateCredits = 0
			music.SupportsPersona = false
			music.SupportsCustomModel = false
			operation.Music = &music
			model.Capabilities = nil
		}
		model.Operations = []productcatalog.WorkspaceOperation{operation}
		return model
	}
	model.Operations = nil
	return model
}

func (h *Handler) requireReleaseMusicRequest(w http.ResponseWriter, r *http.Request, request musicgeneration.Request) bool {
	if !h.requireReleaseModel(w, r, request.ModelID, "audio") {
		return false
	}
	if h.releaseProfile(r) != "prod" || !h.isDEVReleasePreviewModel(request.ModelID, "audio") {
		return true
	}
	music := request.Music
	if string(music.Action) == devPreviewAudioOperation(request.ModelID) &&
		(music.MaxMode == nil || !*music.MaxMode) && request.PersonaJobID == uuid.Nil && request.CustomModelJobID == uuid.Nil {
		return true
	}
	w.Header().Set("Cache-Control", "no-store")
	writeError(w, http.StatusForbidden, "operation unavailable in this release")
	return false
}

func (h *Handler) isDEVReleasePreviewModel(id, kind string) bool {
	modelKind, ok := h.releasePreviewModels[id]
	return h.cfg.Environment == "development" && ok && modelKind == kind
}
