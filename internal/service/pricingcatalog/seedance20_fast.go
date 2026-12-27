package pricingcatalog

import "vk-ai-aggregator/internal/domain"

const seedance20FastAPIMartTariff = "apimart_seedance_2_0_fast"

// VideoGenerationKey keeps provider-specific tariffs separate for routes
// that have different providers in the base and DEV registries.
func VideoGenerationKey(alias domain.VideoRouteAlias, quality, resolution string, duration int, modelCode string) ProductKey {
	if alias == domain.VideoRouteSeedance20Fast && modelCode == domain.Seedance20FastAPIMartModelID && quality == "" {
		quality = seedance20FastAPIMartTariff
	}
	return ProductKey{Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, VideoRouteAlias: alias, Quality: quality, Resolution: resolution, DurationSec: duration}.Normalize()
}

func seedance20FastAPIMartQuote(mode, resolution string, seconds int) (PricingSnapshot, error) {
	if mode != "" || resolution != VideoResolution720p || (seconds != 5 && seconds != 10) {
		return PricingSnapshot{}, ErrPriceNotFound
	}
	// APIMart Gold 720p, checked 2026-12-27. Include the ceiling for the
	// separate prompt moderation call.
	const generationUSDPerSecondMicros = 85_600
	key := VideoGenerationKey(domain.VideoRouteSeedance20Fast, mode, resolution, seconds, domain.Seedance20FastAPIMartModelID)
	return candidateUSDQuote(key, generationUSDPerSecondMicros*int64(seconds)+apimartModerationAllowanceUSDMicros)
}
