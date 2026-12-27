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
	"slices"

	"vk-ai-aggregator/internal/domain"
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
	if err := includePresentationPreview(&catalog); err != nil {
		fail(err)
	}
	references, err := referencePrices(catalog)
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

// Project just the presentation candidate through the real DEV resolver. Keep
// unrelated pending candidates and the static admission audit unchanged.
func includePresentationPreview(list *productcatalog.WorkspaceModelList) error {
	const id = "nano_banana_3"
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		return err
	}
	defer func() { _ = providermodels.ConfigureDEVSmoke("development", false) }()
	prices, err := pricingcatalog.NewStaticCatalog()
	if err != nil {
		return err
	}
	if err = prices.AddSupplemental(providermodels.RuntimeRegistry().DEVSmokePrices()); err != nil {
		return err
	}
	catalog := productcatalog.New(productcatalog.Config{
		EnabledImageModels: map[string]bool{id: true}, ImageProviderReady: map[domain.ProviderName]bool{domain.ProviderAPIMart: true},
		PricingCatalog: prices,
	})
	images := catalog.ImageModels()
	if len(images) != 1 || images[0].ID != id || !images[0].Enabled {
		return fmt.Errorf("DEV image model unavailable for %s", id)
	}
	m := images[0]
	projection := productcatalog.WorkspaceCatalog(productcatalog.WorkspaceConfig{
		Pricing: prices,
		ImageModels: []imagegeneration.PublicModel{{
			ID: m.ID, Name: m.Name, Enabled: true, Ready: true,
			QualityOptions: m.QualityOptions, DefaultQuality: m.DefaultQuality,
			MaxOutputCount: m.MaxOutputCount, AllowedAspectRatios: m.AllowedAspectRatios,
		}},
	})
	find := func(item productcatalog.WorkspaceModel) bool { return item.ID == id }
	from, to := slices.IndexFunc(projection.Items, find), slices.IndexFunc(list.Items, find)
	if from < 0 || to < 0 || projection.Items[from].Verification != "dev-smoke" || list.Items[to].Verification != "pending-verification" {
		return fmt.Errorf("unexpected admission for %s", id)
	}
	list.Items[to] = projection.Items[from]
	return nil
}

func fail(err error) { fmt.Fprintln(os.Stderr, err); os.Exit(1) }
