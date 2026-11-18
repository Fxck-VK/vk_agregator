package websession

import "vk-ai-aggregator/internal/service/providermodels"

const devReleasePreviewVerification = "dev-release-preview"

// These APIMart routes returned a usable result in the 2026-11-18 DEV
// adapter smoke on revision 4a81b024. This list selects already runnable DEV
// models for the release preview. It cannot add a provider registry binding.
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
	"grok_4_7":                      "grok-4.7",
	"kimi_k3":                       "kimi-k3",
	"nano_banana":                   "gemini-2.5-flash-image-preview",
	"pixverse_v6":                   "pixverse-v6",
	"qwen_3_7_flash":                "qwen3.7-flash",
	"qwen_3_8_max":                  "qwen3.8-max",
	"qwen_image_3_pro":              "qwen-image-3.0-pro",
	"seedream_5_0_flash":            "seedream-5-0-flash",
	"z_image_turbo":                 "z-image-turbo",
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
	return models
}

func (h *Handler) isDEVReleasePreviewModel(id, kind string) bool {
	modelKind, ok := h.releasePreviewModels[id]
	return h.cfg.Environment == "development" && ok && modelKind == kind
}
