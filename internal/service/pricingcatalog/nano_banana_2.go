package pricingcatalog

import "vk-ai-aggregator/internal/domain"

// $0.20 per million tokens, with a 32,768-input-token ceiling.
const apimartModerationAllowanceUSDMicros = 6554

func ImageGenerationKey(modelID, quality, providerModelID string) ProductKey {
	key := ProductKey{Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ImageModelID: modelID, Quality: quality}
	// Keep APIMart's resolution-based tariff separate from the existing PoYo tier.
	if modelID == domain.NanoBanana2ModelID && providerModelID == domain.NanoBanana2APIMartModelID {
		key.Quality, key.Resolution = "", quality
	}
	return key.Normalize()
}

func IsNanoBanana2APIMartKey(key ProductKey) bool {
	return key.Operation == domain.OperationImageGenerate && key.Modality == domain.ModalityImage &&
		key.ImageModelID == domain.NanoBanana2ModelID && key.Quality == "" && key.Resolution != ""
}

// NanoBanana2APIMartQuote uses the APIMart Ext resolution tariff, checked
// 2026-12-27. Include the documented token-window ceiling for the separate
// provider moderation call ($0.20 per million tokens, up to 32768 input tokens).
func NanoBanana2APIMartQuote(resolution string) (PricingSnapshot, error) {
	frame := map[string]int64{ImageQuality1K: 12_000, ImageQuality2K: 14_000, ImageQuality4K: 18_000}[resolution]
	if frame == 0 {
		return PricingSnapshot{}, ErrPriceNotFound
	}
	key := ImageGenerationKey(domain.NanoBanana2ModelID, resolution, domain.NanoBanana2APIMartModelID)
	return candidateUSDQuote(key, frame+apimartModerationAllowanceUSDMicros)
}

func quoteNanoBanana2APIMart(s PricingSnapshot, references int) (PricingSnapshot, error) {
	base, err := NanoBanana2APIMartQuote(s.Key.Resolution)
	if err != nil || !s.Valid() || s.ImageOutputCount != 1 || s.Floor != base.Floor || s.UnitConversion != base.UnitConversion || s.Multiplier != base.Multiplier {
		return PricingSnapshot{}, ErrPriceNotFound
	}
	if references < 0 || references > domain.NanoBanana2MaxReferenceImages {
		return PricingSnapshot{}, ErrInvalidSnapshot
	}
	s.ImageReferenceCount = references
	return s, nil
}
