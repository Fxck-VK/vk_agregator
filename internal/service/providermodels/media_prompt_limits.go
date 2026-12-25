package providermodels

import (
	"strings"
	"unicode/utf8"

	"vk-ai-aggregator/internal/domain"
)

// MediaPromptLimits describes the documented request bounds of the attached
// provider. Zero means no additional model-specific product bound.
func MediaPromptLimits(id string) (minimum, maximum int) {
	switch id {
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
