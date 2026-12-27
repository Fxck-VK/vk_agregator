// Command preview generates the local-only UI catalog from the backend builder.
// It does not read credentials or make network requests.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/platform/config"
	"vk-ai-aggregator/internal/service/imagegeneration"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func main() {
	check := flag.Bool("check", false, "check the generated fixture without writing")
	flag.Parse()
	path := "web/platform/src/features/session/model-catalog.preview.json"
	if flag.NArg() > 0 {
		path = flag.Arg(0)
	}
	catalog, err := productcatalog.WorkspacePreviewCatalog()
	if err != nil {
		fail(err)
	}
	references, err := prepareReferencePreview(&catalog)
	if err != nil {
		fail(err)
	}
	presentations, err := pricingcatalog.PresentationPreviewQuote()
	if err != nil {
		fail(err)
	}
	dir := filepath.Dir(path)
	for output, value := range map[string]any{
		path: catalog,
		filepath.Join(dir, "model-reference-prices.preview.json"): references,
		filepath.Join(dir, "presentation-prices.preview.json"):    presentations,
	} {
		data, err := json.MarshalIndent(value, "", "  ")
		if err != nil {
			fail(err)
		}
		data = append(data, '\n')
		if *check {
			current, err := os.ReadFile(output)
			if err != nil {
				fail(err)
			}
			if !bytes.Equal(bytes.ReplaceAll(current, []byte("\r\n"), []byte("\n")), data) {
				fail(fmt.Errorf("preview %s is stale; run go run ./scripts/models/preview", output))
			}
		} else if err := os.WriteFile(output, data, 0644); err != nil {
			fail(err)
		}
	}
	fmt.Printf("catalog preview: %d models\n", len(catalog.Items))
}

func prepareReferencePreview(catalog *productcatalog.WorkspaceModelList) (map[string]map[string]int64, error) {
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		return nil, err
	}
	defer func() { _ = providermodels.ConfigureDEVSmoke("development", false) }()
	prices, err := pricingcatalog.NewStaticCatalog()
	if err != nil {
		return nil, err
	}
	if err := prices.AddSupplemental(providermodels.RuntimeRegistry().DEVSmokePrices()); err != nil {
		return nil, err
	}
	if err := includeNanoBananaPreviews(catalog, prices); err != nil {
		return nil, err
	}
	if err := includeSeedanceFastPreview(catalog, prices); err != nil {
		return nil, err
	}
	return referencePrices(*catalog, prices)
}

func includeSeedanceFastPreview(catalog *productcatalog.WorkspaceModelList, prices *pricingcatalog.Catalog) error {
	runtime, err := productcatalog.FromConfig(config.Config{
		Env: "development", FeatureDEVModelSmokeEnabled: true, FeatureVideoRouterEnabled: true,
		APIMartProviderEnabled: true, APIMartAPIKey: "local-preview", APIMartBaseURL: "https://api.apimart.ai/v1",
	}, prices)
	if err != nil {
		return err
	}
	for _, route := range runtime.VideoRoutes() {
		if route.Alias != string(domain.VideoRouteSeedance20Fast) {
			continue
		}
		preview := productcatalog.WorkspaceCatalog(productcatalog.WorkspaceConfig{Pricing: prices, VideoRoutes: []productcatalog.VideoRoute{route}})
		for i, entry := range catalog.Items {
			if entry.ID == route.Alias && len(preview.Items) == 1 {
				catalog.Items[i] = preview.Items[0]
				return nil
			}
		}
	}
	return fmt.Errorf("Seedance 2.0 Fast preview is unavailable")
}

// Show the DEV-only reference path in the simulator without exposing other smoke models.
func includeNanoBananaPreviews(catalog *productcatalog.WorkspaceModelList, prices *pricingcatalog.Catalog) error {
	runtime, err := productcatalog.FromConfig(config.Config{
		Env: "development", FeatureDEVModelSmokeEnabled: true,
		APIMartProviderEnabled: true, APIMartAPIKey: "local-preview",
		APIMartBaseURL: "https://api.apimart.ai/v1",
	}, prices)
	if err != nil {
		return err
	}
	replaced := map[string]bool{}
	for _, model := range runtime.ImageModels() {
		if (model.ID != domain.NanoBanana2ModelID && model.ID != domain.NanoBanana3ModelID) || !model.Enabled {
			continue
		}
		preview := productcatalog.WorkspaceCatalog(productcatalog.WorkspaceConfig{
			ImageReferenceUploads: true, Pricing: prices, ImageModels: []imagegeneration.PublicModel{{
				ID: model.ID, Name: model.Name, Enabled: true, Ready: true,
				QualityOptions: model.QualityOptions, DefaultQuality: model.DefaultQuality,
				SupportsReferenceImage: model.SupportsReferenceImage, MaxReferenceImages: model.MaxReferenceImages,
				MaxOutputCount: model.MaxOutputCount, AllowedAspectRatios: model.AllowedAspectRatios,
			}},
		})
		for i, entry := range catalog.Items {
			if entry.ID == model.ID && len(preview.Items) == 1 {
				catalog.Items[i] = preview.Items[0]
				replaced[model.ID] = true
				break
			}
		}
	}
	if !replaced[domain.NanoBanana2ModelID] || !replaced[domain.NanoBanana3ModelID] {
		return fmt.Errorf("Nano Banana reference preview is unavailable")
	}
	return nil
}

func fail(err error) { fmt.Fprintln(os.Stderr, err); os.Exit(1) }
