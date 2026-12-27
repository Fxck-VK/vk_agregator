package providermodels

import "vk-ai-aggregator/internal/domain"

const defaultExpectedMaxVideoBytes int64 = 256 << 20

// MediaContractRuntime carries worker runtime policy that must not be frozen in
// the static model registry.
type MediaContractRuntime struct {
	ExpectedMaxVideoBytes int64
	RequireVideoProbe     bool
	VideoTranscodeAllowed bool
}

// ProviderMediaContracts builds worker media contracts from registry video
// routes plus runtime media policy. It performs no provider calls.
func (r Registry) ProviderMediaContracts(runtime MediaContractRuntime) []domain.ProviderMediaContract {
	maxBytes := runtime.ExpectedMaxVideoBytes
	if maxBytes <= 0 {
		maxBytes = defaultExpectedMaxVideoBytes
	}
	routes := r.VideoRoutes()
	if route, ok := r.VideoRoute(domain.VideoRouteSeedance20Fast); ok && route.Provider == domain.ProviderAPIMart {
		// In-flight jobs carry a PoYo snapshot and still need their output policy.
		routes = append(routes, videoRoute(seedance20FastSpec(), FeatureVideoSeedance20Fast, poyoReadiness(), nil, nil, false))
	}
	contracts := make([]domain.ProviderMediaContract, 0, len(routes))
	for _, route := range routes {
		durations := append([]int(nil), route.Spec.AllowedDurationsSec...)
		if route.Spec.AutomaticDuration {
			// The request duration selects a fixed tariff; Omni chooses the output length.
			durations = []int{3, 4, 5, 6, 7, 8, 9, 10}
		}
		contracts = append(contracts, domain.ProviderMediaContract{
			Provider:                     route.Provider,
			Model:                        route.ProviderModelID,
			ModelClass:                   route.ModelClass,
			Modality:                     route.MediaContract.Modality,
			AllowedDurationsSec:          durations,
			AllowedAspectRatios:          append([]string(nil), route.Spec.AllowedAspectRatios...),
			AllowedResolutions:           append([]string(nil), route.Spec.AllowedResolutions...),
			ExpectedContainer:            route.MediaContract.ExpectedContainer,
			ExpectedCodec:                route.MediaContract.ExpectedCodec,
			ExpectedMaxBytes:             maxBytes,
			DeliveryReadyOutput:          route.MediaContract.DeliveryReadyOutput,
			RequiresProbe:                runtime.RequireVideoProbe,
			TranscodeAllowed:             runtime.VideoTranscodeAllowed,
			SupportsProviderIdempotency:  false,
			ProviderIdempotencyGuarantee: domain.ProviderIdempotencyNone,
			MaxProviderAttempts:          1,
			MaxFallbackAttempts:          0,
			MaxProviderCostCredits:       route.Spec.MaxProviderCostCredits,
		})
		if route.Provider == domain.ProviderAPIMart {
			switch route.ProviderModelID {
			case "viduq3", "viduq3-pro", "viduq3-turbo", "wan3.0-video-prime", "seedance-2.0",
				"seedance-2.0-mini", "wan3.0-video", "grok-imagine-1.5-video-ext", "flux-3-video",
				"skyreels-v4-fast", "skyreels-v4-std":
				// Authorized smoke, 2026-11-13: verified decoded raster dimensions
				// for 16:9. See docs/VIDEO_GENERATION.md#output-aspect-rounding.
				contracts[len(contracts)-1].OutputMayRoundAspect = true
			case "MiniMax-H3-Max":
				// 832x480 exceeds the general 2.5% bound. Admit this observed
				// raster only, keeping the bound unchanged for every model.
				contracts[len(contracts)-1].OutputAspectExceptions = []domain.ProviderOutputAspectException{{Width: 832, Height: 480, AspectRatio: "16:9"}}

			}
		}
		if route.Spec.RequiresReferenceVideo {
			contracts[len(contracts)-1].AllowedOutputResolutions = []string{"4k"}
			contracts[len(contracts)-1].AllowedAspectRatios = nil
		}
		if IsTurboH3VideoRoute(route.Provider, route.ProviderModelID) {
			// First-frame generation inherits the image's aspect ratio. The adapter
			// validates input ratios; the output may be portrait or a non-T2V ratio.
			contracts[len(contracts)-1].OutputMayInheritImageAspect = true
			contracts[len(contracts)-1].AllowedOutputResolutions = []string{"2k"}
		}
	}
	return contracts
}
