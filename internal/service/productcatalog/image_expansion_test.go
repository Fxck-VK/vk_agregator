package productcatalog

import (
	"context"
	"strings"
	"testing"

	"vk-ai-aggregator/internal/adapter/provider/apimart"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/platform/config"
	"vk-ai-aggregator/internal/service/imagegeneration"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestImageExpansionCatalogPricingAndAdapterAgree(t *testing.T) {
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
	cfg := config.Config{Env: "development", FeatureDEVModelSmokeEnabled: true, APIMartProviderEnabled: true, APIMartAPIKey: "fixture", APIMartBaseURL: "https://api.apimart.ai/v1"}
	runtime, err := FromConfig(cfg, prices)
	if err != nil {
		t.Fatal(err)
	}
	var images []imagegeneration.PublicModel
	for _, m := range runtime.ImageModels() {
		images = append(images, imagegeneration.PublicModel{ID: m.ID, Name: m.Name, Enabled: m.Enabled, Ready: m.Enabled, QualityOptions: m.QualityOptions, DefaultQuality: m.DefaultQuality, MaxOutputCount: m.MaxOutputCount, AllowedAspectRatios: m.AllowedAspectRatios, SupportsReferenceImage: m.SupportsReferenceImage, MaxReferenceImages: m.MaxReferenceImages})
	}
	workspace := WorkspaceConfig{ImageModels: images, Pricing: prices, IncludePendingMedia: true, ImageReferenceUploads: true}
	list := WorkspaceCatalog(workspace)
	resolver := imagegeneration.NewResolver(images, prices)
	provider := apimart.New(apimart.Config{})
	for _, id := range []string{domain.NanoBanana2ModelID, domain.NanoBanana3ModelID, "seedream_5_0_flash", "z_image_turbo", "flux_2_max", "flux_2_flex", "qwen_image_3_pro"} {
		nanoBanana := id == domain.NanoBanana2ModelID || id == domain.NanoBanana3ModelID
		m := pendingByID(t, list, id)
		if m.Verification != "dev-smoke" || !m.Operations[0].Enabled || m.Operations[0].Image == nil {
			t.Fatalf("%s missing active image controls", id)
		}
		if nanoBanana {
			in := m.Operations[0].Inputs
			maxBytes, maxTotal := int64(20_000_000), int64(64_000_000)
			if id == domain.NanoBanana2ModelID {
				maxBytes, maxTotal = 10_000_000, 140_000_000
			}
			if !in.Images.Enabled || in.Images.Required || in.Images.MaxCount != 14 || in.Images.MaxBytes != maxBytes || in.MaxTotalBytes != maxTotal || len(in.Images.Formats) != 3 || m.Capabilities.Application.Image.Images.Support != providermodels.Supported {
				t.Fatalf("incorrect %s input: %+v", id, in)
			}
			workspace.ImageReferenceUploads = false
			noStorage := pendingByID(t, WorkspaceCatalog(workspace), id)
			if noStorage.Operations[0].Inputs.Images.Enabled || noStorage.Capabilities.Application.Image.Images.Support != providermodels.Unsupported {
				t.Fatal("references advertised without upload storage")
			}
		} else if m.Capabilities.Application.Image.Images.Support != providermodels.Unsupported {
			t.Fatal("unverified input enabled")
		}
		candidate, _ := providermodels.MediaCandidateByID(id)
		contract := providermodels.DraftMediaContract(candidate)
		controls := m.Operations[0].Image
		if id == domain.NanoBanana3ModelID {
			for _, ratio := range controls.AllowedAspectRatios {
				if controls.PriceByVariant["1K:"+ratio] != 20 {
					t.Fatalf("unexpected Nano Banana 3 price at %s", ratio)
				}
			}
			if controls.MinPromptChars != 1 || controls.MaxPromptChars != 4000 || controls.MaxOutputCount != 1 {
				t.Fatal("incorrect Nano Banana 3 prompt or output limits")
			}
			for _, length := range []int{1, 4000, 4001} {
				req := imagegeneration.Request{ModelID: id, Prompt: strings.Repeat("я", length), Quality: "1K", AspectRatio: "16:9", OutputCount: 1}
				_, err := resolver.Resolve(req)
				_, wireErr := provider.Estimate(context.Background(), domain.ProviderRequest{
					Provider: domain.ProviderAPIMart, ModelCode: apimart.ModelNanoBanana3,
					Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage,
					Prompt: req.Prompt, Resolution: req.Quality, AspectRatio: req.AspectRatio, OutputCount: 1,
				})
				if (err == nil) != (length <= 4000) || (wireErr == nil) != (err == nil) {
					t.Errorf("prompt boundary mismatch at %d characters", length)
				}
			}
		}
		if len(contract.Operations[0].Image.Variants) != len(controls.QualityOptions)*len(controls.AllowedAspectRatios) {
			t.Fatal("draft does not cover advertised variants")
		}
		for _, quality := range controls.QualityOptions {
			for _, ratio := range controls.AllowedAspectRatios {
				req := imagegeneration.Request{Prompt: "Synthetic scene", ModelID: id, Quality: quality, AspectRatio: ratio, OutputCount: 1}
				resolved, err := resolver.Resolve(req)
				if err != nil {
					t.Fatalf("%s %s %s: %v", id, quality, ratio, err)
				}
				if resolved.PricingSnapshot.InternalCredits != controls.PriceByVariant[quality+":"+ratio] {
					t.Fatal("catalog and reservation prices differ")
				}
				w := resolved.Worker
				if id == domain.NanoBanana2ModelID && (w.Provider != domain.ProviderAPIMart || w.ModelCode != domain.NanoBanana2APIMartModelID || !pricingcatalog.IsNanoBanana2APIMartKey(resolved.PricingSnapshot.Key)) {
					t.Fatal("Nano Banana 2 still uses the previous provider or tariff")
				}
				if err := imagegeneration.ValidatePricedRequest(resolved.PricingSnapshot, req, w.Provider, w.ModelCode, w.Resolution); err != nil {
					t.Fatal(err)
				}
				if _, err := provider.Estimate(context.Background(), domain.ProviderRequest{Provider: w.Provider, Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, ModelCode: w.ModelCode, Prompt: req.Prompt, Resolution: w.Resolution, Size: w.Size, AspectRatio: w.AspectRatio, OutputCount: w.OutputCount}); err != nil {
					t.Fatalf("catalog option rejected by adapter: %v", err)
				}
				if imagegeneration.ValidatePricedRequest(resolved.PricingSnapshot, req, w.Provider, w.ModelCode, "unpaid-quality") == nil {
					t.Fatal("persisted quality tampering accepted")
				}
				req.OutputCount = 2
				if _, err := resolver.Resolve(req); err == nil {
					t.Fatal("batch accepted")
				}
				req.OutputCount = 1
				req.ReferenceCount = 1
				if nanoBanana {
					req.ReferenceCount = 14
					withReferences, err := resolver.Resolve(req)
					if err != nil {
						t.Fatal(err)
					}
					quote := withReferences.PricingSnapshot
					if quote.ImageReferenceCount != 14 ||
						(id == domain.NanoBanana2ModelID && quote.InternalCredits != resolved.PricingSnapshot.InternalCredits) ||
						(id == domain.NanoBanana3ModelID && quote.InternalCredits <= resolved.PricingSnapshot.InternalCredits) {
						t.Fatal("reference quote does not match provider pricing")
					}
					req.ReferenceCount++
				}
				if _, err := resolver.Resolve(req); err == nil {
					t.Fatal("unsupported reference count accepted")
				}
			}
		}
	}
}
