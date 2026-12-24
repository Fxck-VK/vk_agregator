package videorouter_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/platform/config"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
	"vk-ai-aggregator/internal/service/videorouter"
)

func TestCatalogRejectsUnknownRoute(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params:    rawJSON(t, map[string]any{"video_route_alias": "video_unknown"}),
	})
	if !errors.Is(err, videorouter.ErrUnknownRoute) {
		t.Fatalf("expected ErrUnknownRoute, got %v", err)
	}
}

func TestCatalogRejectsDisabledRoute(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params:    rawJSON(t, map[string]any{"video_route_alias": string(domain.VideoRouteHailuo23Standard)}),
	})
	if !errors.Is(err, videorouter.ErrRouteDisabled) {
		t.Fatalf("expected ErrRouteDisabled, got %v", err)
	}
}

func TestCatalogRejectsUnsupportedDuration(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteHailuo23Standard: true,
	})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"video_route_alias": string(domain.VideoRouteHailuo23Standard),
			"duration_sec":      5,
			"resolution":        "768p",
		}),
	})
	if !errors.Is(err, videorouter.ErrUnsupportedDuration) {
		t.Fatalf("expected ErrUnsupportedDuration, got %v", err)
	}
}

func TestCatalogRejectsMissingProviderKey(t *testing.T) {
	catalog, err := videorouter.NewCatalog(videorouter.Config{
		RouterEnabled: true,
		Providers: map[domain.ProviderName]videorouter.ProviderConfig{
			domain.ProviderAPIMart: {
				Enabled:           true,
				RequireAPIKey:     true,
				APIKeyConfigured:  false,
				RequireBaseURL:    true,
				BaseURLConfigured: true,
			},
		},
		EnabledRoutes: map[domain.VideoRouteAlias]bool{
			domain.VideoRouteHailuo23Standard: true,
		},
	})
	if err != nil {
		t.Fatalf("new catalog: %v", err)
	}

	err = catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params:    rawJSON(t, map[string]any{"video_route_alias": string(domain.VideoRouteHailuo23Standard)}),
	})
	if !errors.Is(err, videorouter.ErrProviderUnconfigured) {
		t.Fatalf("expected ErrProviderUnconfigured, got %v", err)
	}
}

func TestCatalogRejectsProviderModelIDFromClientParams(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params:    rawJSON(t, map[string]any{"model_code": "MiniMax-Hailuo-2.3-Fast"}),
	})
	if !errors.Is(err, videorouter.ErrProviderModelIDNotAllowed) {
		t.Fatalf("expected ErrProviderModelIDNotAllowed, got %v", err)
	}
}

func TestCatalogResolvesHappyWanPublicAliasFromWebChat(t *testing.T) {
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = providermodels.ConfigureDEVSmoke("development", false) })
	prices, err := pricingcatalog.NewStaticCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if err := prices.AddSupplemental(providermodels.RuntimeRegistry().DEVSmokePrices()); err != nil {
		t.Fatal(err)
	}
	catalog, err := productcatalog.VideoRouteCatalogFromConfig(config.Config{
		Env: "development", FeatureDEVModelSmokeEnabled: true, FeatureVideoRouterEnabled: true,
		APIMartProviderEnabled: true, APIMartAPIKey: "test-key", APIMartBaseURL: "https://api.example.test",
	}, prices)
	if err != nil {
		t.Fatal(err)
	}
	request := videorouter.Request{
		Source: "web", Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"model_id": "happywan", "video_route_alias": "happywan", "prompt": "A villa at dusk",
			"resolution": "1080p", "duration_sec": 6, "aspect_ratio": "21:9",
		}),
	}
	resolved, err := catalog.Resolve(context.Background(), request)
	if err != nil || !resolved.Resolved || resolved.InternalCostCredits != 620 || resolved.Snapshot.ProviderModelID != "happywan" {
		t.Fatalf("HappyWan public route did not resolve: %+v, %v", resolved, err)
	}
	for _, params := range []map[string]any{
		{"model_id": "happywan"},
		{"model_id": "happywan", "video_route_alias": "video_mock_text_to_video"},
		{"model_id": "happywan", "video_route_alias": "happywan", "model_code": "happywan"},
	} {
		request.Params = rawJSON(t, params)
		if err := catalog.Validate(context.Background(), request); !errors.Is(err, videorouter.ErrProviderModelIDNotAllowed) {
			t.Fatalf("expected provider-native selection to be rejected, got %v for %+v", err, params)
		}
	}
}

func TestCatalogRejectsProviderNativeInputURLFromClientParams(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params:    rawJSON(t, map[string]any{"first_frame_image": "https://example.test/image.png"}),
	})
	if !errors.Is(err, videorouter.ErrProviderModelIDNotAllowed) {
		t.Fatalf("expected ErrProviderModelIDNotAllowed, got %v", err)
	}
}

func TestCatalogAllowsLegacyServerSelectedModelWithoutNewRoute(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"model_id":   "kling",
			"provider":   "deepinfra",
			"model_code": "PrunaAI/p-video",
		}),
	})
	if err != nil {
		t.Fatalf("legacy model params should pass, got %v", err)
	}
}

func TestCatalogResolveReturnsRouteEstimateAndSanitizedSnapshot(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteKlingO3Standard: true,
	})

	resolution, err := catalog.Resolve(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"prompt":            "clean prompt",
			"video_route_alias": string(domain.VideoRouteKlingO3Standard),
			"duration_sec":      10,
			"resolution":        "720p",
			"aspect_ratio":      "16:9",
		}),
	})
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !resolution.Resolved {
		t.Fatal("route should be resolved")
	}
	if resolution.InternalCostCredits != 300 {
		t.Fatalf("internal cost = %d, want 300", resolution.InternalCostCredits)
	}
	if resolution.Snapshot.Provider != domain.ProviderPoYo || resolution.Snapshot.ProviderModelID != "kling-o3/standard" {
		t.Fatalf("unexpected snapshot: %+v", resolution.Snapshot)
	}
	var params map[string]json.RawMessage
	if err := json.Unmarshal(resolution.Params, &params); err != nil {
		t.Fatalf("unmarshal resolved params: %v", err)
	}
	if _, ok := params["price"]; ok {
		t.Fatal("resolved params must not carry client price")
	}
	var snapshot domain.VideoRouteSnapshot
	if err := json.Unmarshal(params["resolved_video_route"], &snapshot); err != nil {
		t.Fatalf("unmarshal snapshot: %v", err)
	}
	if !snapshot.Valid() || snapshot.InternalCostCredits != 300 || snapshot.ProviderCostCredits != 100 {
		t.Fatalf("bad resolved snapshot: %+v", snapshot)
	}
}

func TestCatalogResolveHailuoRejectsUnverifiedDurationPrice(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteHailuo23Standard: true,
	})

	_, err := catalog.Resolve(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"prompt":            "clean prompt",
			"video_route_alias": string(domain.VideoRouteHailuo23Standard),
			"duration_sec":      6,
			"resolution":        "768p",
		}),
	})
	if !errors.Is(err, videorouter.ErrRouteCostUnavailable) {
		t.Fatalf("unverified duration price accepted: %v", err)
	}
}

func TestCatalogResolveMockRouteUsesMockProvider(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteMockTextToVideo: true,
	})

	resolution, err := catalog.Resolve(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"prompt":            "clean prompt",
			"video_route_alias": string(domain.VideoRouteMockTextToVideo),
			"duration_sec":      5,
			"resolution":        "720p",
			"aspect_ratio":      "16:9",
		}),
	})
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !resolution.Resolved || resolution.InternalCostCredits != 50 {
		t.Fatalf("unexpected mock route resolution: %+v", resolution)
	}
	if resolution.Snapshot.Provider != domain.ProviderMock || resolution.Snapshot.ProviderModelID != "mock-video" {
		t.Fatalf("unexpected mock route snapshot: %+v", resolution.Snapshot)
	}
}

func TestCatalogResolveRunwaySupportsOfficialPortraitAspect(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteRunwayGen4Turbo: true,
	})

	resolution, err := catalog.Resolve(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"prompt":            "clean prompt",
			"video_route_alias": string(domain.VideoRouteRunwayGen4Turbo),
			"duration_sec":      5,
			"resolution":        "720p",
			"aspect_ratio":      "3:4",
			"reference_artifact_ids": []string{
				"11111111-1111-1111-8111-111111111111",
			},
		}),
	})
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if resolution.Snapshot.Provider != domain.ProviderRunway || resolution.Snapshot.ProviderModelID != "gen4_turbo" {
		t.Fatalf("unexpected Runway snapshot: %+v", resolution.Snapshot)
	}
	if resolution.Snapshot.AspectRatio != "3:4" {
		t.Fatalf("aspect ratio = %q, want 3:4", resolution.Snapshot.AspectRatio)
	}
	if resolution.InternalCostCredits != 150 {
		t.Fatalf("internal cost = %d, want 150", resolution.InternalCostCredits)
	}
}

func TestCatalogResolveRejectsClientPriceFields(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteKlingO3Standard: true,
	})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"video_route_alias": string(domain.VideoRouteKlingO3Standard),
			"duration_sec":      10,
			"price":             1,
		}),
	})
	if !errors.Is(err, videorouter.ErrProviderModelIDNotAllowed) {
		t.Fatalf("expected ErrProviderModelIDNotAllowed, got %v", err)
	}
}

func TestCatalogPublicRoutesHidePrivateProviderDetails(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteHailuo23Standard: true,
		domain.VideoRouteRunwayGen45:      true,
	})

	routes := catalog.PublicRoutes()
	if len(routes) != 2 {
		t.Fatalf("public routes = %d, want costed enabled routes only: %+v", len(routes), routes)
	}
	for _, route := range routes {
		raw, err := json.Marshal(route)
		if err != nil {
			t.Fatalf("marshal public route: %v", err)
		}
		for _, private := range []string{"provider", "model", "MiniMax", "runway-gen-4.5", "cost", "price"} {
			if strings.Contains(string(raw), private) {
				t.Fatalf("public route leaked private detail %q: %s", private, raw)
			}
		}
	}

	hailuo := publicRouteByAlias(routes, domain.VideoRouteHailuo23Standard)
	if hailuo == nil || hailuo.MaxReferenceImages != 1 || hailuo.DefaultDurationSec != 6 {
		t.Fatalf("missing Hailuo route constraints: %+v", hailuo)
	}
	runway45 := publicRouteByAlias(routes, domain.VideoRouteRunwayGen45)
	if runway45 == nil ||
		runway45.RequiresStartImage ||
		!runway45.SupportsReferenceImage ||
		runway45.MaxReferenceImages != 1 ||
		runway45.DefaultDurationSec != 5 {
		t.Fatalf("missing PoYo Runway Gen-4.5 route constraints: %+v", runway45)
	}
}

func TestCatalogRejectsTooManyImageReferences(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteHailuo23Standard: true,
	})

	err := catalog.Validate(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"video_route_alias": string(domain.VideoRouteHailuo23Standard),
			"duration_sec":      6,
			"resolution":        "768p",
			"reference_artifact_ids": []string{
				"11111111-1111-1111-8111-111111111111",
				"22222222-2222-2222-8222-222222222222",
			},
		}),
	})
	if !errors.Is(err, videorouter.ErrTooManyReferenceImages) {
		t.Fatalf("expected ErrTooManyReferenceImages, got %v", err)
	}
}

func TestCatalogResolvePoyoRunwayGen45UsesBoundedCostAndOptionalImage(t *testing.T) {
	catalog := newConfiguredCatalog(t, map[domain.VideoRouteAlias]bool{
		domain.VideoRouteRunwayGen45: true,
	})

	resolution, err := catalog.Resolve(context.Background(), videorouter.Request{
		Operation: domain.OperationVideoGenerate,
		Modality:  domain.ModalityVideo,
		Params: rawJSON(t, map[string]any{
			"video_route_alias": string(domain.VideoRouteRunwayGen45),
			"duration_sec":      5,
			"resolution":        "720p",
			"aspect_ratio":      "21:9",
		}),
	})
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !resolution.Resolved || resolution.InternalCostCredits != 225 {
		t.Fatalf("unexpected PoYo Runway Gen-4.5 route resolution: %+v", resolution)
	}
	if resolution.Snapshot.Provider != domain.ProviderPoYo ||
		resolution.Snapshot.ProviderModelID != "runway-gen-4.5" ||
		resolution.Snapshot.ProviderCostCredits != 75 ||
		resolution.Snapshot.MaxProviderCostCredits != 150 ||
		resolution.Snapshot.MaxInternalCostCredits != 450 {
		t.Fatalf("unexpected PoYo Runway Gen-4.5 snapshot: %+v", resolution.Snapshot)
	}
	if resolution.Snapshot.AspectRatio != "21:9" {
		t.Fatalf("aspect ratio = %q, want 21:9", resolution.Snapshot.AspectRatio)
	}
}

func publicRouteByAlias(routes []videorouter.PublicRoute, alias domain.VideoRouteAlias) *videorouter.PublicRoute {
	for i := range routes {
		if routes[i].Alias == alias {
			return &routes[i]
		}
	}
	return nil
}

func newConfiguredCatalog(t *testing.T, enabledRoutes map[domain.VideoRouteAlias]bool) *videorouter.Catalog {
	t.Helper()
	catalog, err := videorouter.NewCatalog(videorouter.Config{
		RouterEnabled: true,
		Providers: map[domain.ProviderName]videorouter.ProviderConfig{
			domain.ProviderAPIMart: {
				Enabled:           true,
				RequireAPIKey:     true,
				APIKeyConfigured:  true,
				RequireBaseURL:    true,
				BaseURLConfigured: true,
			},
			domain.ProviderPoYo: {
				Enabled:           true,
				RequireAPIKey:     true,
				APIKeyConfigured:  true,
				RequireBaseURL:    true,
				BaseURLConfigured: true,
			},
			domain.ProviderRunway: {
				Enabled:           true,
				RequireAPIKey:     true,
				APIKeyConfigured:  true,
				RequireBaseURL:    true,
				BaseURLConfigured: true,
			},
			domain.ProviderMock: {
				Enabled: true,
			},
		},
		EnabledRoutes: enabledRoutes,
	})
	if err != nil {
		t.Fatalf("new catalog: %v", err)
	}
	return catalog
}

func rawJSON(t *testing.T, value any) json.RawMessage {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	return raw
}
