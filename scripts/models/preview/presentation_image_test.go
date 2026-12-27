package main

import (
	"testing"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestPreviewUsesOnlyTheExpectedDEVModels(t *testing.T) {
	list, err := productcatalog.WorkspacePreviewCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = prepareReferencePreview(&list); err != nil {
		t.Fatal(err)
	}
	if providermodels.RuntimeRegistry().IsDEVSmokeModel(domain.NanoBanana2ModelID) ||
		providermodels.RuntimeRegistry().IsDEVSmokeModel(domain.NanoBanana3ModelID) ||
		providermodels.RuntimeRegistry().IsDEVSmokeModel(string(domain.VideoRouteSeedance20Fast)) {
		t.Fatal("preview leaked into runtime")
	}
	n := 0
	for _, item := range list.Items {
		if item.Verification != "dev-smoke" {
			continue
		}
		n++
		if len(item.Operations) != 1 || !item.Operations[0].Enabled {
			t.Fatal("unexpected preview operation")
		}
		if item.ID == string(domain.VideoRouteSeedance20Fast) {
			operation := item.Operations[0]
			if operation.Video == nil || operation.Inputs.Images.Enabled || len(operation.Video.Variants) != 6 ||
				operation.Video.PriceByOption["720p:5"] != 265 || operation.Video.PriceByOption["720p:10"] != 520 {
				t.Fatal("unexpected Seedance preview controls or price")
			}
			continue
		}
		if item.ID != domain.NanoBanana2ModelID && item.ID != domain.NanoBanana3ModelID {
			t.Fatalf("unexpected DEV preview model %s", item.ID)
		}
		image := item.Operations[0].Image
		if image == nil || image.MaxOutputCount != 1 || !image.SupportsReferenceImage || image.MaxReferenceImages != 14 {
			t.Fatalf("unexpected DEV image controls for %s", item.ID)
		}
		if item.ID == domain.NanoBanana3ModelID && (len(image.QualityOptions) != 1 || image.DefaultQuality != "1K" || image.PriceByVariant["1K:16:9"] != 20) {
			t.Fatal("unexpected presentation image quote")
		}
	}
	if n != 3 {
		t.Fatalf("got %d preview candidates", n)
	}
}
