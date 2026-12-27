package providermodels

import (
	"strings"
	"unicode/utf8"

	"vk-ai-aggregator/internal/domain"
)

// MediaPromptLimits exposes request bounds enforced by our provider adapters.
// Zero means no additional model-specific product bound.
func MediaPromptLimits(id string) (minimum, maximum int) {
	switch id {
	case domain.NanoBanana2ModelID:
		if RuntimeRegistry().IsDEVSmokeModel(id) {
			return 1, 4000
		}
		return 0, 0
	case domain.NanoBanana3ModelID:
		// Product limit shared with the adapter, distinct from native token billing.
		return 1, 4000
	case PublicImageSeedream45:
		return 1, 3000
	case string(domain.VideoRouteRunwayGen45):
		return 1, 1800
	case string(domain.VideoRouteSeedance20Fast):
		return 3, 2000
	case "happywan":
		return 1, 20000
	default:
		return 0, 0
	}
}

func MediaPromptValid(id, prompt string) bool {
	minimum, maximum := MediaPromptLimits(id)
	if minimum == 0 && maximum == 0 {
		return true
	}
	count := utf8.RuneCountInString(strings.TrimSpace(prompt))
	return utf8.ValidString(prompt) && count >= minimum && (maximum == 0 || count <= maximum)
}
